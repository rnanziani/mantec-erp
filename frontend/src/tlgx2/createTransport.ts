import { Capacitor } from '@capacitor/core';
import type { TlgTransport } from './transport';
import { createDemoTransport } from './transportDemo';
import { createCapacitorSppTransport } from './transportCapacitorSpp';

/**
 * En app Capacitor Android → SPP nativo.
 * En Chrome/PC → demo (inyección de tramas).
 */
export function createTlgTransport(): TlgTransport {
  try {
    if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
      return createCapacitorSppTransport();
    }
  } catch {
    /* web */
  }
  return createDemoTransport();
}
