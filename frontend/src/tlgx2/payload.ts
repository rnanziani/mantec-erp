import type { Lectura } from './parser';

export type PayloadBluetoothTlg = {
  deviceName: string | null;
  transport: 'demo' | 'spp';
  raw: string[];
  lecturas: Array<{ canal: string; valor: number; timestamp: number; raw: string }>;
};

export function buildPayloadBluetooth(opts: {
  deviceName: string | null;
  transport: 'demo' | 'spp';
  lecturas: Lectura[];
}): PayloadBluetoothTlg {
  return {
    deviceName: opts.deviceName,
    transport: opts.transport,
    raw: opts.lecturas.map((l) => l.raw),
    lecturas: opts.lecturas.map((l) => ({
      canal: String(l.canal),
      valor: l.valor,
      timestamp: l.timestamp,
      raw: l.raw,
    })),
  };
}
