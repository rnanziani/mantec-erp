import { Request, Response } from 'express';
import fs from 'fs';
import { pool } from '../db.js';
import {
  FOTO_MAX_BYTES,
  borrarFotoBaja,
  guardarFotoBaja,
  rutaAbsolutaFoto,
  tipoImagen,
} from '../utils/fotoLlanta.js';

function idNumero(valor: string): number | null {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? n : null;
}

async function danoDelActa(idActa: number, idDano: number) {
  const r = await pool.query<{
    codigo_74: string;
    foto_archivo_81: string | null;
    foto_mini_81: string | null;
  }>(
    `SELECT dn.codigo_74, f.foto_archivo_81, f.foto_mini_81
     FROM tbl_80_d_baja_neumatico d
     JOIN tbl_74_tipo_dano_neumatico dn ON dn.iddano_neumatico_74 = d.iddano_neumatico_80
     LEFT JOIN tbl_81_foto_baja_dano f
       ON f.idtrazabilidad_81 = d.idtrazabilidad_80
      AND f.iddano_neumatico_81 = d.iddano_neumatico_80
     WHERE d.idtrazabilidad_80 = $1 AND d.iddano_neumatico_80 = $2
     LIMIT 1`,
    [idActa, idDano]
  );
  return r.rows[0] || null;
}

export const subirFotoBaja = async (req: Request, res: Response): Promise<void> => {
  try {
    const idActa = idNumero(req.params.id);
    const idDano = idNumero(req.params.idDano);
    if (!idActa || !idDano) {
      res.status(400).json({ success: false, error: 'Acta o daño inválido' });
      return;
    }
    const file = req.file;
    if (!file?.buffer?.length) {
      res.status(400).json({ success: false, error: 'Adjunte la foto del daño' });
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
    const dano = await danoDelActa(idActa, idDano);
    if (!dano) {
      res.status(404).json({ success: false, error: 'Ese daño no está en la baja de esta acta' });
      return;
    }
    const guardada = await guardarFotoBaja(idActa, dano.codigo_74, file.buffer);
    await pool.query(
      `INSERT INTO tbl_81_foto_baja_dano
        (idtrazabilidad_81, iddano_neumatico_81, foto_archivo_81, foto_mini_81, foto_bytes_81, foto_tipo_81, foto_en_81)
       VALUES ($1, $2, $3, $4, $5, 'image/jpeg', CURRENT_TIMESTAMP)
       ON CONFLICT (idtrazabilidad_81, iddano_neumatico_81) DO UPDATE
       SET foto_archivo_81 = EXCLUDED.foto_archivo_81,
           foto_mini_81 = EXCLUDED.foto_mini_81,
           foto_bytes_81 = EXCLUDED.foto_bytes_81,
           foto_tipo_81 = EXCLUDED.foto_tipo_81,
           foto_en_81 = CURRENT_TIMESTAMP,
           actualizado_en = CURRENT_TIMESTAMP`,
      [idActa, idDano, guardada.relativa, guardada.relativaMini, guardada.bytes]
    );
    res.json({
      success: true,
      data: { iddano_neumatico_81: idDano, foto_bytes_81: guardada.bytes },
      message: 'Foto del daño guardada',
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Error desconocido';
    const falta = /tbl_81_foto_baja_dano|idposicion_80/i.test(msg);
    res.status(falta ? 500 : 400).json({
      success: false,
      error: falta
        ? 'Falta la posición o la foto de la baja. En DBeaver ejecute database/alter_tbl_80_baja_posicion_foto.sql con Alt+X.'
        : msg,
    });
  }
};

async function servir(req: Request, res: Response, mini: boolean): Promise<void> {
  const idActa = idNumero(req.params.id);
  const idDano = idNumero(req.params.idDano);
  if (!idActa || !idDano) {
    res.status(400).json({ success: false, error: 'Acta o daño inválido' });
    return;
  }
  const dano = await danoDelActa(idActa, idDano);
  const relativa = mini ? dano?.foto_mini_81 : dano?.foto_archivo_81;
  const absoluta = rutaAbsolutaFoto(relativa);
  if (!absoluta || !fs.existsSync(absoluta)) {
    res.status(404).json({ success: false, error: 'Este daño no tiene foto guardada' });
    return;
  }
  res.setHeader('Content-Type', 'image/jpeg');
  res.setHeader('Cache-Control', 'private, max-age=60');
  fs.createReadStream(absoluta).pipe(res);
}

export const servirFotoBaja = async (req: Request, res: Response): Promise<void> => {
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

export const servirMiniBaja = async (req: Request, res: Response): Promise<void> => {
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

export async function limpiarFotosBaja(
  idActa: number,
  bajas: Array<{ iddano_neumatico_80: number }>
): Promise<void> {
  const siguen = new Set(bajas.map((b) => Number(b.iddano_neumatico_80)));
  const prev = await pool.query<{ iddano_neumatico_81: number; codigo_74: string }>(
    `SELECT f.iddano_neumatico_81, dn.codigo_74
     FROM tbl_81_foto_baja_dano f
     JOIN tbl_74_tipo_dano_neumatico dn ON dn.iddano_neumatico_74 = f.iddano_neumatico_81
     WHERE f.idtrazabilidad_81 = $1`,
    [idActa]
  );
  for (const fila of prev.rows) {
    if (siguen.has(Number(fila.iddano_neumatico_81))) continue;
    await pool.query(
      `DELETE FROM tbl_81_foto_baja_dano WHERE idtrazabilidad_81 = $1 AND iddano_neumatico_81 = $2`,
      [idActa, fila.iddano_neumatico_81]
    );
    await borrarFotoBaja(idActa, fila.codigo_74);
  }
};
