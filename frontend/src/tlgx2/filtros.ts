import type { Lectura } from './parser';
import { interpretarCanal } from './canales';

/**
 * Rangos de operación; fuera = ruido / trama corrupta (ej. T26619, T5..6).
 * Presión hasta 200 PSI para buses (~120) con margen.
 */
export const RANGO_PROFUNDIDAD_MM = { min: 0, max: 50 } as const;
export const RANGO_PRESION_PSI = { min: 0, max: 200 } as const;

export type MotivoRechazo = 'canal' | 'rango_profundidad' | 'rango_presion';

export type LecturaFiltrada =
  | { ok: true; lectura: Lectura; tipo: 'profundidad_mm' | 'presion_psi' }
  | { ok: false; lectura: Lectura; motivo: MotivoRechazo };

export function filtrarLectura(lectura: Lectura): LecturaFiltrada {
  const tipo = interpretarCanal(lectura);
  if (tipo === 'desconocido') {
    return { ok: false, lectura, motivo: 'canal' };
  }
  if (tipo === 'profundidad_mm') {
    if (lectura.valor < RANGO_PROFUNDIDAD_MM.min || lectura.valor > RANGO_PROFUNDIDAD_MM.max) {
      return { ok: false, lectura, motivo: 'rango_profundidad' };
    }
    return { ok: true, lectura, tipo };
  }
  if (lectura.valor < RANGO_PRESION_PSI.min || lectura.valor > RANGO_PRESION_PSI.max) {
    return { ok: false, lectura, motivo: 'rango_presion' };
  }
  return { ok: true, lectura, tipo };
}
