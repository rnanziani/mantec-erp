import { WebPlugin } from '@capacitor/core';
import type { BluetoothSppPlugin } from './definitions';

/** En web no hay Classic SPP; el frontend usa transporte demo. */
export class BluetoothSppWeb extends WebPlugin implements BluetoothSppPlugin {
  async isAvailable(): Promise<{ available: boolean }> {
    return { available: false };
  }

  async listBonded(): Promise<{ devices: [] }> {
    return { devices: [] };
  }

  async connect(): Promise<void> {
    throw this.unimplemented('Bluetooth Classic SPP solo en Android Capacitor');
  }

  async disconnect(): Promise<void> {
    /* no-op */
  }

  async requestPermissions(): Promise<{ btConnect?: string; btScan?: string }> {
    return { btConnect: 'denied', btScan: 'denied' };
  }
}
