# Capacitor + Bluetooth Classic SPP (Trans-Logik)

El medidor usa **Classic SPP**, no BLE. Chrome web no puede abrirlo; hace falta la **app Android** (Capacitor).

## Flujo

1. Emparejar `Trans-Logik B20G016` en Ajustes Bluetooth del teléfono/tablet (PIN típ. `1234`).
2. Abrir Mantec ERP (app Capacitor Android). En nativo el origen ya viene en **Bluetooth**.
3. Inspección → elegir el Trans-Logik en la lista → **Conectar dispositivo** (pide permiso BT).
4. Elegir cubierta P1/P2 → medir: `T` → próximo surco; `P` → PSI.
5. Revisar promedio/semáforo → **Guardar** profundidad y/o presión (no hay autoguardado).
6. Al cambiar de posición se reinician surcos/PSI de esa cubierta.

## Build local

El APK usa la API de Render (`VITE_API_URL` en `.env.production` → `https://mantec-erp.onrender.com`).
En el teléfono, `localhost` no apunta a tu PC.

```bash
cd frontend
npm install
npm run cap:sync             # build + sync android (API Render)
npx cap open android
```

Plugin nativo: [packages/capacitor-bluetooth-spp](../packages/capacitor-bluetooth-spp).

Registrar en `android/app/src/main/java/.../MainActivity.java`:

```java
registerPlugin(BluetoothSppPlugin.class);
```

Y en `settings.gradle` / `app/build.gradle` incluir el módulo del plugin (ver README del package).

## Protocolo

Ver [tlgx2-protocolo-campo.md](./tlgx2-protocolo-campo.md).
