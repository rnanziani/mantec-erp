import { Request, Response } from 'express';
import { pool } from '../db.js';
import { ApiResponse } from '../types.js';

interface PresionNeumatico {
  id_presion_101: number;
  color_101: string;
  lim_max_101: string | number;
  lim_min_101: string | number;
  estado_101: string;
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

/** Listar rangos de presión (PSI) — solo Bueno / Malo */
export const getAllPresionNeumatico = async (_req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query<PresionNeumatico>(
      `SELECT id_presion_101, color_101, lim_max_101, lim_min_101, estado_101
       FROM tbl_101_presion_neumaticos
       ORDER BY id_presion_101 ASC`
    );
    const response: ApiResponse<PresionNeumatico[]> = {
      success: true,
      data: result.rows,
      count: result.rowCount ?? undefined,
    };
    res.json(response);
  } catch (error) {
    console.error('Error al listar presión neumático:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener los rangos de presión',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

export const getPresionNeumaticoById = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const result = await pool.query<PresionNeumatico>(
      `SELECT id_presion_101, color_101, lim_max_101, lim_min_101, estado_101
       FROM tbl_101_presion_neumaticos
       WHERE id_presion_101 = $1`,
      [id]
    );
    if (result.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Rango de presión no encontrado' });
      return;
    }
    res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    console.error('Error al obtener presión neumático:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener el rango de presión',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

/**
 * Actualizar solo lim_min / lim_max (catálogo fijo: sin alta ni baja).
 */
export const updatePresionNeumatico = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { lim_min_101, lim_max_101 } = req.body;

    if (lim_min_101 === undefined || lim_max_101 === undefined) {
      res.status(400).json({
        success: false,
        error: 'Campos requeridos: lim_min_101 y lim_max_101',
      });
      return;
    }

    const limites = parseLimites(lim_min_101, lim_max_101);
    if (!limites.ok) {
      res.status(400).json({ success: false, error: limites.error });
      return;
    }

    const result = await pool.query<PresionNeumatico>(
      `UPDATE tbl_101_presion_neumaticos
       SET lim_min_101 = $1, lim_max_101 = $2
       WHERE id_presion_101 = $3
       RETURNING id_presion_101, color_101, lim_max_101, lim_min_101, estado_101`,
      [limites.limMin, limites.limMax, id]
    );

    if (result.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Rango de presión no encontrado' });
      return;
    }

    res.json({
      success: true,
      data: result.rows[0],
      message: 'Rango de presión actualizado',
    });
  } catch (error) {
    console.error('Error al actualizar presión neumático:', error);
    res.status(500).json({
      success: false,
      error: 'Error al actualizar el rango de presión',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};
