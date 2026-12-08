export { ParserTLGX2, hexABytes } from './parser';
export type { Canal, Lectura } from './parser';
export { interpretarCanal, DEVICE_NAME_HINT } from './canales';
export type { TipoMedicionTlg } from './canales';
export {
  filtrarLectura,
  RANGO_PROFUNDIDAD_MM,
  RANGO_PRESION_PSI,
} from './filtros';
export type { LecturaFiltrada, MotivoRechazo } from './filtros';
export type {
  TlgTransport,
  TlgTransportEstado,
  TlgDeviceInfo,
  TlgDataHandler,
  TlgEstadoHandler,
} from './transport';
export { createDemoTransport } from './transportDemo';
export { createCapacitorSppTransport } from './transportCapacitorSpp';
export { createTlgTransport } from './createTransport';
export type { PayloadBluetoothTlg } from './payload';
export { buildPayloadBluetooth } from './payload';
export { useTlgx2Session } from './useTlgx2Session';
export type { TlgUiEvent } from './useTlgx2Session';
