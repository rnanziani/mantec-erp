export interface BluetoothSppDevice {
  id: string;
  name: string;
  address: string;
}

export interface BluetoothSppPlugin {
  isAvailable(): Promise<{ available: boolean }>;
  listBonded(): Promise<{ devices: BluetoothSppDevice[] }>;
  connect(options: { address: string }): Promise<void>;
  disconnect(): Promise<void>;
  /** Android 12+: pide BLUETOOTH_CONNECT / SCAN en tiempo de ejecución. */
  requestPermissions(): Promise<{ btConnect?: string; btScan?: string }>;
  addListener(
    eventName: 'data' | 'connectionLost',
    listenerFunc: (event: { data?: string; base64?: string }) => void
  ): Promise<{ remove: () => Promise<void> }>;
}
