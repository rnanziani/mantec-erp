import { Capacitor, registerPlugin } from '@capacitor/core';
import type {
  TlgDataHandler,
  TlgDeviceInfo,
  TlgEstadoHandler,
  TlgTransport,
  TlgTransportEstado,
} from './transport';

/**
 * Capacitor plugin BluetoothSpp (Android Classic SPP).
 * Nativo: packages/capacitor-bluetooth-spp
 */
export interface BluetoothSppPlugin {
  isAvailable(): Promise<{ available: boolean }>;
  listBonded(): Promise<{ devices: Array<{ id: string; name: string; address: string }> }>;
  connect(options: { address: string }): Promise<void>;
  disconnect(): Promise<void>;
  requestPermissions(): Promise<{ btConnect?: string; btScan?: string }>;
  addListener(
    event: 'data' | 'connectionLost',
    cb: (ev: { data?: string; base64?: string }) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

const BluetoothSpp = registerPlugin<BluetoothSppPlugin>('BluetoothSpp');

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Transporte Classic SPP vía Capacitor (tablet Android). */
export function createCapacitorSppTransport(): TlgTransport {
  const dataHandlers = new Set<TlgDataHandler>();
  const estadoHandlers = new Set<TlgEstadoHandler>();
  let estado: TlgTransportEstado = 'idle';
  let removeData: (() => Promise<void>) | null = null;
  let removeLost: (() => Promise<void>) | null = null;

  const setEstado = (s: TlgTransportEstado, detail?: string) => {
    estado = s;
    estadoHandlers.forEach((h) => h(s, detail));
  };

  return {
    kind: 'spp',
    isNativeAvailable() {
      return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
    },
    async listPaired() {
      try {
        await BluetoothSpp.requestPermissions();
      } catch {
        /* sin permiso: devolver vacío */
      }
      try {
        const { devices } = await BluetoothSpp.listBonded();
        return (devices || []).map(
          (d): TlgDeviceInfo => ({
            id: d.address || d.id,
            name: d.name || d.address,
            address: d.address,
          })
        );
      } catch {
        return [];
      }
    },
    async connect(deviceIdOrName) {
      try {
        await BluetoothSpp.requestPermissions();
      } catch {
        /* Android < 12 / denegado: connect fallará con mensaje claro */
      }

      const avail = await BluetoothSpp.isAvailable();
      if (!avail.available) {
        setEstado('error', 'Bluetooth no disponible en el dispositivo');
        throw new Error('Bluetooth no disponible');
      }

      setEstado('scanning', 'Buscando dispositivos emparejados…');
      const { devices } = await BluetoothSpp.listBonded();
      const needle = (deviceIdOrName || 'Trans-Logik').toLowerCase();
      const byAddress = devices.find(
        (d) => d.address === deviceIdOrName || d.id === deviceIdOrName
      );
      const byName = devices.filter((d) =>
        (d.name || '').toLowerCase().includes(needle.includes('trans') ? 'trans-logik' : needle)
      );
      const match =
        byAddress ||
        byName.find((d) => (d.name || '').toLowerCase().includes('trans-logik')) ||
        (needle.includes('trans') ? byName[0] : undefined);

      if (!match) {
        setEstado(
          'error',
          'No hay Trans-Logik emparejado. Empareje Trans-Logik B20G016 en Ajustes Bluetooth.'
        );
        throw new Error(
          'Sin Trans-Logik emparejado. Vaya a Ajustes → Bluetooth y empareje el medidor (PIN 1234).'
        );
      }

      setEstado('connecting', `Conectando a ${match.name}…`);
      await BluetoothSpp.connect({ address: match.address });

      if (removeData) await removeData();
      if (removeLost) await removeLost();

      const hData = await BluetoothSpp.addListener('data', (ev) => {
        let bytes: Uint8Array;
        if (ev.base64) bytes = base64ToBytes(ev.base64);
        else if (ev.data) bytes = new TextEncoder().encode(ev.data);
        else return;
        dataHandlers.forEach((fn) => fn(bytes));
      });
      removeData = () => hData.remove();

      const hLost = await BluetoothSpp.addListener('connectionLost', () => {
        setEstado('error', 'Conexión Bluetooth perdida');
      });
      removeLost = () => hLost.remove();

      setEstado('connected', match.name);
    },
    async disconnect() {
      try {
        if (removeData) await removeData();
        if (removeLost) await removeLost();
        removeData = null;
        removeLost = null;
        await BluetoothSpp.disconnect();
      } finally {
        setEstado('idle');
      }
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
  };
}
