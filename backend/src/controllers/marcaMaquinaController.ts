import { Request, Response } from 'express';
import { pool } from '../db.js';
import {
  CreateMarcaMaquinaDTO,
  MarcaMaquina,
  UpdateMarcaMaquinaDTO,
} from '../types.js';

const TABLA = 'tbl_109_marca_maquina';

function descripcionLimpia(value: unknown): string | null {
  if (value == null) return null;
  const t = String(value).trim().toUpperCase();
  return t || null;
}

export const getAllMarcasMaquina = async (_req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query<MarcaMaquina>(
      `SELECT idmarca_maquina_109, descripcion_109, activo_109, creado_en, actualizado_en
       FROM ${TABLA}
       ORDER BY descripcion_109 ASC`
    );
    res.json({ success: true, data: result.rows, count: result.rowCount ?? undefined });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Error al obtener las marcas de máquina',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

export const getMarcaMaquinaById = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const result = await pool.query<MarcaMaquina>(
      `SELECT idmarca_maquina_109, descripcion_109, activo_109, creado_en, actualizado_en
       FROM ${TABLA} WHERE idmarca_maquina_109 = $1`,
      [id]
    );
    if (result.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Marca no encontrada' });
      return;
    }
    res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Error al obtener la marca',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

export const createMarcaMaquina = async (req: Request, res: Response): Promise<void> => {
  try {
    const body: CreateMarcaMaquinaDTO = req.body;
    const descripcion = descripcionLimpia(body.descripcion_109);
    if (!descripcion) {
      res.status(400).json({ success: false, error: 'La descripción es requerida' });
      return;
    }
    if (descripcion.length > 40) {
      res.status(400).json({ success: false, error: 'La descripción admite hasta 40 caracteres' });
      return;
    }
    const dup = await pool.query(
      `SELECT 1 FROM ${TABLA} WHERE UPPER(TRIM(BOTH FROM descripcion_109)) = $1`,
      [descripcion]
    );
    if ((dup.rowCount ?? 0) > 0) {
      res.status(400).json({ success: false, error: 'Esa marca ya existe' });
      return;
    }
    const result = await pool.query<MarcaMaquina>(
      `INSERT INTO ${TABLA} (descripcion_109, activo_109)
       VALUES ($1, $2) RETURNING *`,
      [descripcion, body.activo_109 !== undefined ? body.activo_109 : true]
    );
    res.status(201).json({
      success: true,
      data: result.rows[0],
      message: 'Marca creada',
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Error al crear la marca',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

export const updateMarcaMaquina = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const body: UpdateMarcaMaquinaDTO = req.body;
    const exists = await pool.query(
      `SELECT 1 FROM ${TABLA} WHERE idmarca_maquina_109 = $1`,
      [id]
    );
    if (exists.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Marca no encontrada' });
      return;
    }
    const updates: string[] = [];
    const values: unknown[] = [];
    let i = 1;
    if (body.descripcion_109 !== undefined) {
      const descripcion = descripcionLimpia(body.descripcion_109);
      if (!descripcion) {
        res.status(400).json({ success: false, error: 'La descripción es requerida' });
        return;
      }
      if (descripcion.length > 40) {
        res.status(400).json({ success: false, error: 'La descripción admite hasta 40 caracteres' });
        return;
      }
      const dup = await pool.query(
        `SELECT 1 FROM ${TABLA}
         WHERE UPPER(TRIM(BOTH FROM descripcion_109)) = $1
           AND idmarca_maquina_109 <> $2`,
        [descripcion, id]
      );
      if ((dup.rowCount ?? 0) > 0) {
        res.status(400).json({ success: false, error: 'Esa marca ya existe' });
        return;
      }
      updates.push(`descripcion_109 = $${i++}`);
      values.push(descripcion);
    }
    if (body.activo_109 !== undefined) {
      updates.push(`activo_109 = $${i++}`);
      values.push(body.activo_109);
    }
    if (!updates.length) {
      res.status(400).json({ success: false, error: 'No hay campos para actualizar' });
      return;
    }
    updates.push('actualizado_en = CURRENT_TIMESTAMP');
    values.push(id);
    const result = await pool.query<MarcaMaquina>(
      `UPDATE ${TABLA} SET ${updates.join(', ')} WHERE idmarca_maquina_109 = $${i} RETURNING *`,
      values
    );
    res.json({ success: true, data: result.rows[0], message: 'Marca actualizada' });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Error al actualizar la marca',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

export const deleteMarcaMaquina = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const enUso = await pool.query(
      `SELECT 1 FROM tbl_57_repuesto_danado WHERE idmarca_57 = $1 LIMIT 1`,
      [id]
    );
    if ((enUso.rowCount ?? 0) > 0) {
      res.status(400).json({
        success: false,
        error: 'La marca está en un repuesto. Márquela inactiva en lugar de borrarla.',
      });
      return;
    }
    const result = await pool.query(
      `DELETE FROM ${TABLA} WHERE idmarca_maquina_109 = $1 RETURNING idmarca_maquina_109`,
      [id]
    );
    if (result.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Marca no encontrada' });
      return;
    }
    res.json({ success: true, message: 'Marca eliminada' });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Error al eliminar la marca',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};
