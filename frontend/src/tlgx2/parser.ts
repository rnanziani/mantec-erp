export type Canal = 'T' | 'P' | 'D' | string;

export interface Lectura {
  canal: Canal;
  valor: number;
  timestamp: number;
  raw: string;
}

/** Acumula bytes fragmentados y extrae líneas completas (protocolo TLGX2). */
export class ParserTLGX2 {
  private buffer = '';

  /** Llamar con cada chunk recibido del Bluetooth / inyección. */
  push(chunk: Uint8Array | string): Lectura[] {
    const texto =
      typeof chunk === 'string' ? chunk : new TextDecoder('ascii').decode(chunk);

    this.buffer += texto;
    const lecturas: Lectura[] = [];

    let idx: number;
    while ((idx = this.buffer.indexOf('\n')) !== -1) {
      const linea = this.buffer.slice(0, idx).replace(/\r$/, '').trim();
      this.buffer = this.buffer.slice(idx + 1);

      const lectura = this.parseLinea(linea);
      if (lectura) lecturas.push(lectura);
    }

    // Protección contra basura sin delimitador
    if (this.buffer.length > 256) this.buffer = '';

    return lecturas;
  }

  private parseLinea(linea: string): Lectura | null {
    // Formato confirmado: <letra><decimal>  ej: T17.89 / P35.54
    const m = /^([A-Z])(-?\d+(?:\.\d+)?)$/.exec(linea);
    if (!m) return null;

    const valor = parseFloat(m[2]);
    if (!Number.isFinite(valor)) return null;

    return {
      canal: m[1],
      valor,
      timestamp: Date.now(),
      raw: linea,
    };
  }

  reset(): void {
    this.buffer = '';
  }
}

/** Hex tipo Terminal (`54 31 37 2E 38 39 0A`) → bytes. */
export function hexABytes(h: string): Uint8Array {
  const parts = h
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean);
  return new Uint8Array(parts.map((b) => parseInt(b, 16)));
}
