import { pool } from '../db.js';

export type SemaforoResultado = {
  color: string;
  estado: string;
  lim_min: number;
  lim_max: number;
} | null;

/** Clasifica mm contra tbl_100 (rangos inclusive). */
export async function evaluarProfundidadMm(mm: number): Promise<SemaforoResultado> {
  if (!Number.isFinite(mm)) return null;
  const result = await pool.query<{
    color_100: string;
    estado_100: string;
    lim_min_100: string | number;
    lim_max_100: string | number;
  }>(
    `SELECT color_100, estado_100, lim_min_100, lim_max_100
     FROM tbl_100_profundidad_neumaticos
     WHERE $1::numeric >= lim_min_100 AND $1::numeric <= lim_max_100
     ORDER BY lim_min_100 DESC
     LIMIT 1`,
    [mm]
  );
  if (result.rowCount === 0) return null;
  const r = result.rows[0];
  return {
    color: r.color_100,
    estado: r.estado_100,
    lim_min: Number(r.lim_min_100),
    lim_max: Number(r.lim_max_100),
  };
}

/** Clasifica PSI contra tbl_101 (solo Bueno/Malo). */
export async function evaluarPresionPsi(psi: number): Promise<SemaforoResultado> {
  if (!Number.isFinite(psi)) return null;
  const result = await pool.query<{
    color_101: string;
    estado_101: string;
    lim_min_101: string | number;
    lim_max_101: string | number;
  }>(
    `SELECT color_101, estado_101, lim_min_101, lim_max_101
     FROM tbl_101_presion_neumaticos
     WHERE $1::numeric >= lim_min_101 AND $1::numeric <= lim_max_101
     ORDER BY lim_min_101 DESC
     LIMIT 1`,
    [psi]
  );
  if (result.rowCount === 0) return null;
  const r = result.rows[0];
  return {
    color: r.color_101,
    estado: r.estado_101,
    lim_min: Number(r.lim_min_101),
    lim_max: Number(r.lim_max_101),
  };
}
