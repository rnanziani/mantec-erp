import type { TlgDataHandler, TlgEstadoHandler, TlgTransport, TlgTransportEstado } from './transport';
import { encoderAscii } from './transport';
import { hexABytes } from './parser';

/**
 * Transporte web: no hay radio. Sirve para validar parser + UX
 * pegando tramas hex o ASCII (`T17.89\\n`).
 */
export function createDemoTransport(): TlgTransport {
  const dataHandlers = new Set<TlgDataHandler>();
  const estadoHandlers = new Set<TlgEstadoHandler>();
  let estado: TlgTransportEstado = 'idle';

  const setEstado = (s: TlgTransportEstado, detail?: string) => {
    estado = s;
    estadoHandlers.forEach((h) => h(s, detail));
  };

  return {
    kind: 'demo',
    isNativeAvailable: () => false,
    async connect() {
      setEstado('connected', 'Modo demo (inyección manual)');
    },
    async disconnect() {
      setEstado('idle');
    },
    onData(handler) {
      dataHandlers.add(handler);
      return () => dataHandlers.delete(handler);
    },
    onEstado(handler) {
      estadoHandlers.add(handler);
      handler(estado);
      return () => estadoHandlers.delete(handler);
    },
    inject(payload) {
      if (estado !== 'connected') setEstado('connected', 'Modo demo');
      let bytes: Uint8Array;
      if (typeof payload === 'string') {
        const trimmed = payload.trim();
        if (/^[0-9A-Fa-f]{2}([\s,]+[0-9A-Fa-f]{2})+$/.test(trimmed)) {
          bytes = hexABytes(trimmed);
        } else {
          const withNl = trimmed.endsWith('\n') ? trimmed : `${trimmed}\n`;
          bytes = encoderAscii(withNl);
        }
      } else {
        bytes = payload;
      }
      dataHandlers.forEach((h) => h(bytes));
    },
  };
}
