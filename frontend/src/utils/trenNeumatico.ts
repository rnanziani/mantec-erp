/** Eje direccional: una cubierta por lado, máximo 2. */
export const CAPACIDAD_TREN_DELANTERO = 2;

/**
 * Tren delantero por código de tbl_73:
 * - Plano bus: L1 / R1
 * - Acta / catálogo operativo: P1 / P2
 * - Catálogo viejo: 1E / 1D, DEL*
 * - También número de croquis 1 o 2 (numero_73)
 */
export function esTrenDelantero(codigo: string | null | undefined, numero?: number | null): boolean {
  if (numero != null && Number(numero) >= 1 && Number(numero) <= 2) return true;

  const c = String(codigo || '').trim().toUpperCase();
  if (!c) return false;
  const compact = c.replace(/[\s\-_/]/g, '');

  if (compact === '1E' || compact === '1D') return true;
  if (compact === 'P1' || compact === 'P2') return true;
  if (/^L1($|IZQ|DER|I$|D$)/.test(compact)) return true;
  if (/^R1($|IZQ|DER|I$|D$)/.test(compact)) return true;
  if (/^P1($|IZQ|DER|I$|D$)/.test(compact)) return true;
  if (/^P2($|IZQ|DER|I$|D$)/.test(compact)) return true;
  return compact.startsWith('DEL');
}
