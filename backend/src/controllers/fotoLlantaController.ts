import { Request, Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import { pool } from '../db.js';
import {
  FOTO_MAX_BYTES,
  borrarFotoPosicion,
  guardarFotoLlanta,
  rutaAbsolutaFoto,
  tipoImagen,
} from '../utils/fotoLlanta.js';

export const uploadFotoLlanta = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: FOTO_MAX_BYTES, files: 1 },
});

function idNumero(valor: string): number | null {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? n : null;
}

async function lineaLlanta(idActa: number, idPosicion: number) {
  const r = await pool.query<{
    iddetalle_79: number;
    iddano_llanta_79: number | null;
    codigo_73: string;
    foto_archivo_79: string | null;
    foto_mini_79: string | null;
  }>(
    `SELECT d.iddetalle_79, d.iddano_llanta_79, p.codigo_73, d.foto_archivo_79, d.foto_mini_79
     FROM tbl_79_d_llanta_trazabilidad d
     JOIN tbl_73_posicion_neumatico p ON p.idposicion_73 = d.idposicion_79
     WHERE d.idtrazabilidad_79 = $1 AND d.idposicion_79 = $2
     LIMIT 1`,
    [idActa, idPosicion]
  );
  return r.rows[0] || null;
}

export const subirFotoLlanta = async (req: Request, res: Response): Promise<void> => {
  try {
    const idActa = idNumero(req.params.id);
    const idPosicion = idNumero(req.params.idPosicion);
    if (!idActa || !idPosicion) {
      res.status(400).json({ success: false, error: 'Acta o posición inválida' });
      return;
    }
    const file = req.file;
    if (!file?.buffer?.length) {
      res.status(400).json({ success: false, error: 'Adjunte la foto de la llanta dañada' });
      return;
    }
    if (file.buffer.length > FOTO_MAX_BYTES) {
      res.status(400).json({ success: false, error: 'La foto supera 600 KB. Redúzcala antes de subirla.' });
      return;
    }
    if (!tipoImagen(file.buffer)) {
      res.status(400).json({ success: false, error: 'La foto debe ser JPEG o PNG' });
      return;
    }
    const linea = await lineaLlanta(idActa, idPosicion);
    if (!linea) {
      res.status(404).json({ success: false, error: 'No hay una línea de llanta en esa posición' });
      return;
    }
    if (!linea.iddano_llanta_79) {
      res.status(400).json({ success: false, error: 'La foto solo corresponde a una llanta con daño' });
      return;
    }
    const guardada = await guardarFotoLlanta(idActa, linea.codigo_73, file.buffer);
    await pool.query(
      `UPDATE tbl_79_d_llanta_trazabilidad
       SET foto_archivo_79 = $1,
           foto_mini_79 = $2,
           foto_bytes_79 = $3,
           foto_tipo_79 = 'image/jpeg',
           foto_en_79 = CURRENT_TIMESTAMP,
           actualizado_en = CURRENT_TIMESTAMP
       WHERE iddetalle_79 = $4`,
      [guardada.relativa, guardada.relativaMini, guardada.bytes, linea.iddetalle_79]
    );
    res.json({
      success: true,
      data: { idposicion_79: idPosicion, foto_bytes_79: guardada.bytes },
      message: 'Foto de la llanta guardada',
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Error desconocido';
    const faltaColumna = /foto_archivo_79|foto_mini_79/i.test(msg);
    res.status(faltaColumna ? 500 : 400).json({
      success: false,
      error: faltaColumna
        ? 'Falta la ficha de la foto. En DBeaver ejecute database/alter_tbl_79_foto_llanta.sql con Alt+X.'
        : msg,
    });
  }
};

async function servir(req: Request, res: Response, mini: boolean): Promise<void> {
  const idActa = idNumero(req.params.id);
  const idPosicion = idNumero(req.params.idPosicion);
  if (!idActa || !idPosicion) {
    res.status(400).json({ success: false, error: 'Acta o posición inválida' });
    return;
  }
  const linea = await lineaLlanta(idActa, idPosicion);
  const relativa = mini ? linea?.foto_mini_79 : linea?.foto_archivo_79;
  const absoluta = rutaAbsolutaFoto(relativa);
  if (!absoluta || !fs.existsSync(absoluta)) {
    res.status(404).json({ success: false, error: 'Esta línea no tiene foto guardada' });
    return;
  }
  res.setHeader('Content-Type', 'image/jpeg');
  res.setHeader('Cache-Control', 'private, max-age=60');
  fs.createReadStream(absoluta).pipe(res);
}

export const servirFotoLlanta = async (req: Request, res: Response): Promise<void> => {
  try {
    await servir(req, res, false);
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'No se pudo leer la foto',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

export const servirMiniLlanta = async (req: Request, res: Response): Promise<void> => {
  try {
    await servir(req, res, true);
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'No se pudo leer la miniatura',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

export async function limpiarFotosSinDano(
  idActa: number,
  lineas: Array<{ idposicion_79?: number | null; iddano_llanta_79?: number | null }>
): Promise<void> {
  const prev = await pool.query<{ codigo_73: string; idposicion_79: number }>(
    `SELECT p.codigo_73, d.idposicion_79
     FROM tbl_79_d_llanta_trazabilidad d
     JOIN tbl_73_posicion_neumatico p ON p.idposicion_73 = d.idposicion_79
     WHERE d.idtrazabilidad_79 = $1`,
    [idActa]
  );
  const siguen = new Set(
    lineas.filter((l) => l.iddano_llanta_79).map((l) => Number(l.idposicion_79))
  );
  for (const fila of prev.rows) {
    if (!siguen.has(Number(fila.idposicion_79))) {
      await borrarFotoPosicion(idActa, fila.codigo_73);
    }
  }
}
