# @mantec/capacitor-bluetooth-spp

Plugin Capacitor Android para **Bluetooth Classic SPP** (Trans-Logik TLGX2).

## Uso desde el ERP

El frontend ya usa `createCapacitorSppTransport()` cuando corre dentro de Capacitor Android. En web cae a modo demo.

## Integrar en el proyecto Android

```bash
cd frontend
npm install ../packages/capacitor-bluetooth-spp
npm install @capacitor/core @capacitor/cli @capacitor/android
npm run build
npx cap add android
npx cap sync android
```

Permisos BLUETOOTH_CONNECT / SCAN ya van en el manifest del plugin.
