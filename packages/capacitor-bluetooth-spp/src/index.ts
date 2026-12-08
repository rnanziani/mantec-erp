import { registerPlugin } from '@capacitor/core';
import type { BluetoothSppPlugin } from './definitions';

const BluetoothSpp = registerPlugin<BluetoothSppPlugin>('BluetoothSpp', {
  web: () => import('./web').then((m) => new m.BluetoothSppWeb()),
});

export * from './definitions';
export { BluetoothSpp };
