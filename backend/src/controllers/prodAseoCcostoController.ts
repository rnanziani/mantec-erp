import { Request, Response } from 'express';
import { pool } from '../db.js';
import { ApiResponse } from '../types.js';

export type ProdAseoCcosto = {
  id_prod_aseo_ccosto_23: number;
  descripcion_23: string;
  estado_23: boolean;
  idempresa_23: number;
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
      `SELECT id_prod_aseo_ccosto_23, descripcion_23, estado_23, idempresa_23
         FROM tbl_23_prod_aseo_ccosto
        WHERE ($1::boolean OR estado_23 = true)
        ORDER BY descripcion_23 ASC`,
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
