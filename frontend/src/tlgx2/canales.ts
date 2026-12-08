import type { Lectura } from './parser';

export type TipoMedicionTlg = 'profundidad_mm' | 'presion_psi' | 'desconocido';

/**
 * Mapa de canales ASCII (hex 54=T, 50=P) confirmado en campo:
 * - T = profundidad mm
 * - P = presión PSI (camioneta ~32 → P30.17; buses ~120 pendientes)
 * Otros prefijos (temp/carga/…) aún no observados en tramas.
 */
export function interpretarCanal(lectura: Lectura): TipoMedicionTlg {
  const c = String(lectura.canal || '').toUpperCase();
  if (c === 'T') return 'profundidad_mm';
  if (c === 'P') return 'presion_psi';
  return 'desconocido';
}

export const DEVICE_NAME_HINT = 'Trans-Logik';
