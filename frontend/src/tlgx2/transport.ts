/** Abstracción de transporte: demo (web) o Classic SPP (Capacitor/Android). */

export type TlgTransportEstado = 'idle' | 'scanning' | 'connecting' | 'connected' | 'error';

export type TlgDataHandler = (chunk: Uint8Array) => void;
export type TlgEstadoHandler = (estado: TlgTransportEstado, detail?: string) => void;

export interface TlgDeviceInfo {
  id: string;
  name: string;
  address?: string;
}

export interface TlgTransport {
  readonly kind: 'demo' | 'spp';
  /** true si el runtime puede abrir Classic SPP nativo */
  isNativeAvailable(): boolean;
  listPaired?(): Promise<TlgDeviceInfo[]>;
  connect(deviceIdOrName?: string): Promise<void>;
  disconnect(): Promise<void>;
  onData(handler: TlgDataHandler): () => void;
  onEstado(handler: TlgEstadoHandler): () => void;
  /** Solo demo: inyectar texto o hex de Terminal */
  inject?(payload: string | Uint8Array): void;
}

export function encoderAscii(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}
