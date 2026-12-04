import { Request, Response } from 'express';
import { pool } from '../db.js';
import { ApiResponse } from '../types.js';

interface ProfundidadNeumatico {
  id_profundidad_100: number;
  color_100: string;
  lim_max_100: string | number;
  lim_min_100: string | number;
  estado_100: string;
}

function parseLimites(
  limMin: unknown,
  limMax: unknown
): { ok: true; limMin: number; limMax: number } | { ok: false; error: string } {
  const min = Number(limMin);
  const max = Number(limMax);
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    return { ok: false, error: 'Los límites deben ser numéricos' };
  }
  if (min < 0) {
    return { ok: false, error: 'El límite mínimo no puede ser negativo' };
  }
  if (max < min) {
    return { ok: false, error: 'El límite máximo debe ser mayor o igual al mínimo' };
  }
  return { ok: true, limMin: min, limMax: max };
}

/** Listar rangos de profundidad (mm) */
export const getAllProfundidadNeumatico = async (_req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query<ProfundidadNeumatico>(
      `SELECT id_profundidad_100, color_100, lim_max_100, lim_min_100, estado_100
       FROM tbl_100_profundidad_neumaticos
       ORDER BY id_profundidad_100 ASC`
    );
    const response: ApiResponse<ProfundidadNeumatico[]> = {
      success: true,
      data: result.rows,
      count: result.rowCount ?? undefined,
    };
    res.json(response);
  } catch (error) {
    console.error('Error al listar profundidad neumático:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener los rangos de profundidad',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

/** Obtener un rango por ID */
export const getProfundidadNeumaticoById = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const result = await pool.query<ProfundidadNeumatico>(
      `SELECT id_profundidad_100, color_100, lim_max_100, lim_min_100, estado_100
       FROM tbl_100_profundidad_neumaticos
       WHERE id_profundidad_100 = $1`,
      [id]
    );
    if (result.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Rango de profundidad no encontrado' });
      return;
    }
    res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    console.error('Error al obtener profundidad neumático:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener el rango de profundidad',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

/**
 * Actualizar solo lim_min / lim_max (catálogo fijo: sin alta ni baja).
 * color y estado no se modifican desde la API.
 */
export const updateProfundidadNeumatico = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { lim_min_100, lim_max_100 } = req.body;

    if (lim_min_100 === undefined || lim_max_100 === undefined) {
      res.status(400).json({
        success: false,
        error: 'Campos requeridos: lim_min_100 y lim_max_100',
      });
      return;
    }

    const limites = parseLimites(lim_min_100, lim_max_100);
    if (!limites.ok) {
      res.status(400).json({ success: false, error: limites.error });
      return;
    }

    const result = await pool.query<ProfundidadNeumatico>(
      `UPDATE tbl_100_profundidad_neumaticos
       SET lim_min_100 = $1, lim_max_100 = $2
       WHERE id_profundidad_100 = $3
       RETURNING id_profundidad_100, color_100, lim_max_100, lim_min_100, estado_100`,
      [limites.limMin, limites.limMax, id]
    );

    if (result.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Rango de profundidad no encontrado' });
      return;
    }

    res.json({
      success: true,
      data: result.rows[0],
      message: 'Rango de profundidad actualizado',
    });
  } catch (error) {
    console.error('Error al actualizar profundidad neumático:', error);
    res.status(500).json({
      success: false,
      error: 'Error al actualizar el rango de profundidad',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};
