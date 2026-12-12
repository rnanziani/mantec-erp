import { Request, Response } from 'express';
import { pool } from '../db.js';

const TABLA = 'tbl_74_tipo_dano_neumatico';
const SELECT = `iddano_neumatico_74, codigo_74, descripcion_74, orden_74, activo_74, creado_en, actualizado_en`;

function ordenValido(valor: unknown): number | null {
  const n = Number(valor);
  if (!Number.isInteger(n) || n < 1) return null;
  return n;
}

function errorOrden(error: unknown): string | null {
  const msg = error instanceof Error ? error.message : '';
  if (/orden_74/i.test(msg) && /does not exist|no existe/i.test(msg)) {
    return 'Falta el orden del daño. En DBeaver ejecute database/alter_tbl_74_orden_dano.sql con Alt+X.';
  }
  if (/uk_tbl_74_orden/i.test(msg)) return 'Ese orden ya está usado por otro daño. El número no se puede repetir.';
  return null;
}

export const getAllTiposDanoNeumatico = async (req: Request, res: Response): Promise<void> => {
  try {
    const activoOnly = req.query.activo === 'true';
    const sql = activoOnly
      ? `SELECT ${SELECT} FROM ${TABLA} WHERE activo_74 = true ORDER BY orden_74 ASC, codigo_74 ASC`
      : `SELECT ${SELECT} FROM ${TABLA} ORDER BY orden_74 ASC, codigo_74 ASC`;
    const result = await pool.query(sql);
    res.json({ success: true, data: result.rows, count: result.rowCount });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: errorOrden(error) || 'Error al obtener tipos de daño de neumático',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

export const getTipoDanoNeumaticoById = async (req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query(`SELECT ${SELECT} FROM ${TABLA} WHERE iddano_neumatico_74 = $1`, [req.params.id]);
    if (result.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Tipo de daño no encontrado' });
      return;
    }
    res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Error al obtener el tipo de daño',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

export const createTipoDanoNeumatico = async (req: Request, res: Response): Promise<void> => {
  try {
    const codigo = String(req.body.codigo_74 || '').trim().toUpperCase();
    const descripcion = String(req.body.descripcion_74 || '').trim();
    const activo = req.body.activo_74 !== false;
    const orden = ordenValido(req.body.orden_74);
    if (!codigo || !descripcion) {
      res.status(400).json({ success: false, error: 'Código y descripción son requeridos' });
      return;
    }
    if (orden == null) {
      res.status(400).json({ success: false, error: 'El orden debe ser un entero mayor o igual a 1. El 1 es el daño mayor.' });
      return;
    }
    const dup = await pool.query(`SELECT iddano_neumatico_74 FROM ${TABLA} WHERE UPPER(codigo_74) = $1`, [codigo]);
    if (dup.rowCount) {
      res.status(400).json({ success: false, error: 'Ya existe un tipo de daño con ese código' });
      return;
    }
    const result = await pool.query(
      `INSERT INTO ${TABLA} (codigo_74, descripcion_74, orden_74, activo_74) VALUES ($1, $2, $3, $4) RETURNING ${SELECT}`,
      [codigo, descripcion, orden, activo]
    );
    res.status(201).json({ success: true, data: result.rows[0], message: 'Tipo de daño creado' });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: errorOrden(error) || 'Error al crear el tipo de daño',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

export const updateTipoDanoNeumatico = async (req: Request, res: Response): Promise<void> => {
  try {
    const codigo = String(req.body.codigo_74 || '').trim().toUpperCase();
    const descripcion = String(req.body.descripcion_74 || '').trim();
    const activo = req.body.activo_74 !== false;
    const orden = ordenValido(req.body.orden_74);
    if (!codigo || !descripcion) {
      res.status(400).json({ success: false, error: 'Código y descripción son requeridos' });
      return;
    }
    if (orden == null) {
      res.status(400).json({ success: false, error: 'El orden debe ser un entero mayor o igual a 1. El 1 es el daño mayor.' });
      return;
    }
    const dup = await pool.query(
      `SELECT iddano_neumatico_74 FROM ${TABLA} WHERE UPPER(codigo_74) = $1 AND iddano_neumatico_74 <> $2`,
      [codigo, req.params.id]
    );
    if (dup.rowCount) {
      res.status(400).json({ success: false, error: 'Ya existe otro tipo de daño con ese código' });
      return;
    }
    const result = await pool.query(
      `UPDATE ${TABLA}
       SET codigo_74 = $1, descripcion_74 = $2, orden_74 = $3, activo_74 = $4, actualizado_en = CURRENT_TIMESTAMP
       WHERE iddano_neumatico_74 = $5 RETURNING ${SELECT}`,
      [codigo, descripcion, orden, activo, req.params.id]
    );
    if (result.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Tipo de daño no encontrado' });
      return;
    }
    res.json({ success: true, data: result.rows[0], message: 'Tipo de daño actualizado' });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: errorOrden(error) || 'Error al actualizar el tipo de daño',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

export const deleteTipoDanoNeumatico = async (req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query(
      `DELETE FROM ${TABLA} WHERE iddano_neumatico_74 = $1 RETURNING iddano_neumatico_74`,
      [req.params.id]
    );
    if (result.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Tipo de daño no encontrado' });
      return;
    }
    res.json({ success: true, message: 'Tipo de daño eliminado' });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Error desconocido';
    const used = /foreign key|violates/i.test(msg);
    res.status(used ? 400 : 500).json({
      success: false,
      error: used ? 'No se puede eliminar: el tipo de daño está en uso' : 'Error al eliminar',
      message: msg,
    });
  }
};
