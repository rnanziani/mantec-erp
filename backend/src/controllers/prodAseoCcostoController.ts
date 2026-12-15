import { Request, Response } from 'express';
import { pool } from '../db.js';
import { ApiResponse } from '../types.js';

export type ProdAseoCcosto = {
  id_prod_aseo_ccosto_23: number;
  descripcion_23: string;
  estado_23: boolean;
  idempresa_23: number;
  nombreempresa_15?: string;
};

/**
 * GET /api/prod-aseo-ccosto
 * Catálogo tbl_23 para combo de asignación (solo activos por defecto).
 * Query: ?todos=1 para incluir inactivos.
 */
export const getAllProdAseoCcosto = async (req: Request, res: Response): Promise<void> => {
  try {
    const todos = String(req.query.todos || '') === '1';
    const result = await pool.query<ProdAseoCcosto>(
      `SELECT c.id_prod_aseo_ccosto_23, c.descripcion_23, c.estado_23, c.idempresa_23,
              e.nombreempresa_15
         FROM tbl_23_prod_aseo_ccosto c
         LEFT JOIN tbl_15_empresas e ON e.idempresa_15 = c.idempresa_23
        WHERE ($1::boolean OR c.estado_23 = true)
        ORDER BY c.descripcion_23 ASC`,
      [todos]
    );

    const response: ApiResponse<ProdAseoCcosto[]> = {
      success: true,
      data: result.rows,
    };
    res.json(response);
  } catch (error) {
    console.error('Error al listar prod aseo ccosto:', error);
    const response: ApiResponse<null> = {
      success: false,
      error: 'Error al obtener centros de costo de aseo',
      message: error instanceof Error ? error.message : 'Error desconocido',
    };
    res.status(500).json(response);
  }
};

function nombreLimpio(value: unknown): string {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
}

export const createProdAseoCcosto = async (req: Request, res: Response): Promise<void> => {
  try {
    const descripcion = nombreLimpio(req.body?.descripcion_23);
    const idempresa = Number(req.body?.idempresa_23);
    const estado = req.body?.estado_23 !== false;
    if (!descripcion) {
      res.status(400).json({ success: false, error: 'El nombre del centro de aseo es requerido' });
      return;
    }
    if (!Number.isInteger(idempresa) || idempresa < 1) {
      res.status(400).json({ success: false, error: 'Seleccione la empresa' });
      return;
    }
    const result = await pool.query<ProdAseoCcosto>(
      `INSERT INTO tbl_23_prod_aseo_ccosto (descripcion_23, estado_23, idempresa_23)
       VALUES ($1, $2, $3)
       RETURNING id_prod_aseo_ccosto_23, descripcion_23, estado_23, idempresa_23`,
      [descripcion, estado, idempresa]
    );
    res.status(201).json({ success: true, data: result.rows[0] });
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === '23505') {
      res.status(400).json({ success: false, error: 'Esa empresa ya tiene un centro de aseo con ese nombre' });
      return;
    }
    if (code === '23503') {
      res.status(400).json({ success: false, error: 'La empresa seleccionada no existe' });
      return;
    }
    console.error('Error al crear centro de aseo:', error);
    res.status(500).json({ success: false, error: 'Error al crear el centro de aseo' });
  }
};

export const updateProdAseoCcosto = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = Number(req.params.id);
    const descripcion = nombreLimpio(req.body?.descripcion_23);
    const idempresa = Number(req.body?.idempresa_23);
    const estado = req.body?.estado_23 !== false;
    if (!Number.isInteger(id) || id < 1) {
      res.status(400).json({ success: false, error: 'Centro de aseo no válido' });
      return;
    }
    if (!descripcion) {
      res.status(400).json({ success: false, error: 'El nombre del centro de aseo es requerido' });
      return;
    }
    if (!Number.isInteger(idempresa) || idempresa < 1) {
      res.status(400).json({ success: false, error: 'Seleccione la empresa' });
      return;
    }
    const result = await pool.query<ProdAseoCcosto>(
      `UPDATE tbl_23_prod_aseo_ccosto
          SET descripcion_23 = $2, estado_23 = $3, idempresa_23 = $4
        WHERE id_prod_aseo_ccosto_23 = $1
        RETURNING id_prod_aseo_ccosto_23, descripcion_23, estado_23, idempresa_23`,
      [id, descripcion, estado, idempresa]
    );
    if (result.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Centro de aseo no encontrado' });
      return;
    }
    res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === '23505') {
      res.status(400).json({ success: false, error: 'Esa empresa ya tiene un centro de aseo con ese nombre' });
      return;
    }
    if (code === '23503') {
      res.status(400).json({ success: false, error: 'La empresa seleccionada no existe' });
      return;
    }
    console.error('Error al actualizar centro de aseo:', error);
    res.status(500).json({ success: false, error: 'Error al actualizar el centro de aseo' });
  }
};

export const deleteProdAseoCcosto = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
      res.status(400).json({ success: false, error: 'Centro de aseo no válido' });
      return;
    }
    const usadas = await pool.query<{ n: string }>(
      `SELECT COUNT(*)::int AS n
         FROM tbl_104_prod_aseo_ccosto_main
        WHERE id_prod_aseo_ccosto_104 = $1`,
      [id]
    );
    if (Number(usadas.rows[0]?.n || 0) > 0) {
      res.status(400).json({
        success: false,
        error: 'Este centro ya tiene asignaciones de aseo. Déjelo inactivo en lugar de eliminarlo.',
      });
      return;
    }
    const result = await pool.query(
      `DELETE FROM tbl_23_prod_aseo_ccosto WHERE id_prod_aseo_ccosto_23 = $1 RETURNING id_prod_aseo_ccosto_23`,
      [id]
    );
    if (result.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Centro de aseo no encontrado' });
      return;
    }
    res.json({ success: true, message: 'Centro de aseo eliminado' });
  } catch (error) {
    console.error('Error al eliminar centro de aseo:', error);
    res.status(500).json({ success: false, error: 'Error al eliminar el centro de aseo' });
  }
};
