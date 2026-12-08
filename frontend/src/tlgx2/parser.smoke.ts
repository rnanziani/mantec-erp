/**
 * Smoke manual: npm run tlgx2:smoke (desde frontend)
 */
import { ParserTLGX2, hexABytes } from './parser';
import { filtrarLectura } from './filtros';

const tramas = [
  // Campo 2026-12-06 camioneta
  '50 33 30 2E 31 37 0A', // P30.17
  // Campo 2026-12-07 bus — 8 ruedas (muestra)
  '50 31 31 33 2E 38 30 0A', // P113.80
  '50 39 34 2E 33 39 0A', // P94.39
  // Misma válvula ~120 PSI
  '50 31 31 38 2E 36 30 0A', // P118.60
  '50 31 31 38 2E 38 30 0A', // P118.80
  // Surcos flota
  '54 31 30 2E 37 32 0A', // T10.72
  '54 37 2E 36 32 0A', // T7.62
  '54 37 2E 30 33 0A', // T7.03
  // Ruido / vacíos
  '0D 0A', // medida corta → sin lectura
  '54 32 36 36 31 39 0A', // T26619 → rechazado por rango
  '54 35 2E 2E 36 0A', // T5..6 → no parsea
];

const parser = new ParserTLGX2();
let ok = 0;
let fail = 0;

for (const t of tramas) {
  const lecturas = parser.push(hexABytes(t));
  if (lecturas.length === 0) {
    console.log(t, '→ (vacío / no parsea) OK');
    ok += 1;
    continue;
  }
  for (const l of lecturas) {
    const f = filtrarLectura(l);
    console.log(l.raw, f);
    if (l.raw === 'T26619') {
      if (!f.ok && f.motivo === 'rango_profundidad') ok += 1;
      else {
        fail += 1;
        console.error('FAIL: T26619 debía rechazarse');
      }
    } else if (f.ok) ok += 1;
    else {
      fail += 1;
      console.error('FAIL inesperado', l.raw, f);
    }
  }
}

const p2 = new ParserTLGX2();
console.log('partida1', p2.push(new Uint8Array([0x54, 0x31, 0x37])));
console.log('partida2', p2.push(new Uint8Array([0x2e, 0x38, 0x39, 0x0a])));

console.log(`smoke: ok=${ok} fail=${fail}`);
if (fail > 0) {
  throw new Error(`smoke falló: ${fail} casos`);
}
