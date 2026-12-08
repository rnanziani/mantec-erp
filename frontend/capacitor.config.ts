/**
 * Empaqueta el build de Vite (`dist`) como app Android.
 * Tras `npm run build`: `npx cap sync android`
 */
const config = {
  appId: 'cl.mantec.erp',
  appName: 'Mantec ERP',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    BluetoothSpp: {
      // UUID SPP estándar
      sppUuid: '00001101-0000-1000-8000-00805F9B34FB',
    },
  },
} as const;

export default config;
