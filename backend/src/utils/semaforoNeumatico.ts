import { pool } from '../db.js';

export type SemaforoResultado = {
  color: string;
  estado: string;
  lim_min: number;
  lim_max: number;
} | null;

type RangoSemaforo = {
  color: string;
  estado: string;
  lim_min: number;
  lim_max: number;
};

const PROFUNDIDAD_REFERENCIA_MM = 16;
const PRESION_REFERENCIA_PSI = 120;

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function rangoPorColor(rangos: RangoSemaforo[], color: string): RangoSemaforo | undefined {
  return rangos.find((r) => r.color.trim().toLowerCase() === color);
}

/**
 * Clasifica mm con el estándar del neumático.
 * Los límites de tbl_100 valen para el neumático de referencia (máximo del verde, hoy 16 mm).
 * El piso de retiro no baja del máximo rojo del catálogo.
 */
export function clasificarProfundidadMm(
  mm: number,
  estandarMm: number,
  rangos: RangoSemaforo[]
): SemaforoResultado {
  if (!Number.isFinite(mm) || !Number.isFinite(estandarMm) || estandarMm <= 0) return null;

  const verde = rangoPorColor(rangos, 'verde');
  const amarillo = rangoPorColor(rangos, 'amarillo');
  const rojo = rangoPorColor(rangos, 'rojo');
  if (!verde || !amarillo || !rojo) return null;

  const referencia = verde.lim_max > 0 ? verde.lim_max : PROFUNDIDAD_REFERENCIA_MM;
  const factor = estandarMm / referencia;
  const maloMax = Math.max(rojo.lim_max, round1(rojo.lim_max * factor));
  const buenoMin = round1(verde.lim_min * factor);
  const buenoMax = round1(verde.lim_max * factor);

  if (mm <= maloMax) {
    return { color: rojo.color, estado: rojo.estado, lim_min: rojo.lim_min, lim_max: maloMax };
  }
  if (mm < buenoMin) {
    return {
      color: amarillo.color,
      estado: amarillo.estado,
      lim_min: round1(maloMax + 0.1),
      lim_max: round1(buenoMin - 0.1),
    };
  }
  if (mm <= buenoMax) {
    return { color: verde.color, estado: verde.estado, lim_min: buenoMin, lim_max: buenoMax };
  }
  return null;
}

/**
 * Clasifica PSI desplazando la ventana de tbl_101 según la presión óptima del neumático.
 * La referencia es el máximo del verde (hoy 120 PSI).
 */
export function clasificarPresionPsi(
  psi: number,
  optimaPsi: number,
  rangos: RangoSemaforo[]
): SemaforoResultado {
  if (!Number.isFinite(psi) || !Number.isFinite(optimaPsi) || optimaPsi <= 0) return null;

  const verde = rangoPorColor(rangos, 'verde');
  const referencia = verde && verde.lim_max > 0 ? verde.lim_max : PRESION_REFERENCIA_PSI;
  const delta = optimaPsi - referencia;

  const ordenados = [...rangos].sort((a, b) => b.lim_min - a.lim_min);
  for (const rango of ordenados) {
    const limMin = round1(rango.lim_min + delta);
    const limMax = round1(rango.lim_max + delta);
    if (psi >= limMin && psi <= limMax) {
      return { color: rango.color, estado: rango.estado, lim_min: limMin, lim_max: limMax };
    }
  }
  return null;
}

async function rangosProfundidad(): Promise<RangoSemaforo[]> {
  const result = await pool.query<{
    color_100: string;
    estado_100: string;
    lim_min_100: string | number;
    lim_max_100: string | number;
  }>(
    `SELECT color_100, estado_100, lim_min_100, lim_max_100
     FROM tbl_100_profundidad_neumaticos
     ORDER BY lim_min_100 DESC`
  );
  return result.rows.map((r) => ({
    color: r.color_100,
    estado: r.estado_100,
    lim_min: Number(r.lim_min_100),
    lim_max: Number(r.lim_max_100),
  }));
}

async function rangosPresion(): Promise<RangoSemaforo[]> {
  const result = await pool.query<{
    color_101: string;
    estado_101: string;
    lim_min_101: string | number;
    lim_max_101: string | number;
  }>(
    `SELECT color_101, estado_101, lim_min_101, lim_max_101
     FROM tbl_101_presion_neumaticos
     ORDER BY lim_min_101 DESC`
  );
  return result.rows.map((r) => ({
    color: r.color_101,
    estado: r.estado_101,
    lim_min: Number(r.lim_min_101),
    lim_max: Number(r.lim_max_101),
  }));
}

/** Clasifica mm contra tbl_100, escalado al estándar del neumático. */
export async function evaluarProfundidadMm(
  mm: number,
  estandarMm: number
): Promise<SemaforoResultado> {
  if (!Number.isFinite(mm)) return null;
  return clasificarProfundidadMm(mm, estandarMm, await rangosProfundidad());
}

/** Clasifica PSI contra tbl_101, desplazado a la presión óptima del neumático. */
export async function evaluarPresionPsi(
  psi: number,
  optimaPsi: number
): Promise<SemaforoResultado> {
  if (!Number.isFinite(psi)) return null;
  return clasificarPresionPsi(psi, optimaPsi, await rangosPresion());
}

export async function estandarProfundidadNeumatico(idNeumatico: number): Promise<number | null> {
  const result = await pool.query<{ profundidad_nueva_31: string | number }>(
    `SELECT profundidad_nueva_31 FROM tbl_31_neumatico WHERE id_neumatico_31 = $1`,
    [idNeumatico]
  );
  const n = Number(result.rows[0]?.profundidad_nueva_31);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export async function presionOptimaNeumatico(idNeumatico: number): Promise<number | null> {
  const result = await pool.query<{ presion_optima_31: string | number }>(
    `SELECT presion_optima_31 FROM tbl_31_neumatico WHERE id_neumatico_31 = $1`,
    [idNeumatico]
  );
  const n = Number(result.rows[0]?.presion_optima_31);
  return Number.isFinite(n) && n > 0 ? n : null;
}
