import { useCallback, useEffect, useRef, useState } from 'react';
import { ParserTLGX2 } from './parser';
import type { Lectura } from './parser';
import { filtrarLectura } from './filtros';
import { createTlgTransport } from './createTransport';
import type { TlgDeviceInfo, TlgTransport, TlgTransportEstado } from './transport';
import { DEVICE_NAME_HINT } from './canales';

export type TlgUiEvent =
  | { tipo: 'profundidad_mm'; valor: number; lectura: Lectura }
  | { tipo: 'presion_psi'; valor: number; lectura: Lectura }
  | { tipo: 'rechazada'; lectura: Lectura; motivo: string };

/**
 * Sesión TLGX2: conecta transporte, parsea, filtra y notifica lecturas válidas.
 */
export function useTlgx2Session(onLectura: (ev: TlgUiEvent) => void) {
  const transportRef = useRef<TlgTransport | null>(null);
  const parserRef = useRef(new ParserTLGX2());
  const onLecturaRef = useRef(onLectura);
  onLecturaRef.current = onLectura;

  const [estado, setEstado] = useState<TlgTransportEstado>('idle');
  const [estadoDetalle, setEstadoDetalle] = useState('');
  const [deviceName, setDeviceName] = useState<string | null>(null);
  const [ultimaRaw, setUltimaRaw] = useState('');
  const [ultimaRechazada, setUltimaRechazada] = useState<{ raw: string; motivo: string } | null>(null);
  const [lecturasSesion, setLecturasSesion] = useState<Lectura[]>([]);
  const [transportKind, setTransportKind] = useState<'demo' | 'spp'>('demo');
  const [dispositivos, setDispositivos] = useState<TlgDeviceInfo[]>([]);

  useEffect(() => {
    const t = createTlgTransport();
    transportRef.current = t;
    setTransportKind(t.kind);

    const offData = t.onData((chunk) => {
      const lecturas = parserRef.current.push(chunk);
      for (const lectura of lecturas) {
        setUltimaRaw(lectura.raw);
        const filtrada = filtrarLectura(lectura);
        if (!filtrada.ok) {
          setUltimaRechazada({ raw: lectura.raw, motivo: filtrada.motivo });
          onLecturaRef.current({
            tipo: 'rechazada',
            lectura,
            motivo: filtrada.motivo,
          });
          continue;
        }
        setUltimaRechazada(null);
        setLecturasSesion((prev) => [...prev, lectura].slice(-80));
        if (filtrada.tipo === 'profundidad_mm') {
          onLecturaRef.current({
            tipo: 'profundidad_mm',
            valor: lectura.valor,
            lectura,
          });
        } else {
          onLecturaRef.current({
            tipo: 'presion_psi',
            valor: lectura.valor,
            lectura,
          });
        }
      }
    });

    const offEstado = t.onEstado((s, detail) => {
      setEstado(s);
      setEstadoDetalle(detail || '');
      if (s === 'connected' && detail) setDeviceName(detail);
      if (s === 'idle') setDeviceName(null);
    });

    return () => {
      offData();
      offEstado();
      void Promise.resolve(t.disconnect()).catch(() => {
        /* ignore al desmontar */
      });
    };
  }, []);

  const refrescarDispositivos = useCallback(async () => {
    const t = transportRef.current;
    if (!t?.listPaired) {
      setDispositivos([]);
      return [];
    }
    try {
      const list = await t.listPaired();
      setDispositivos(list);
      return list;
    } catch {
      setDispositivos([]);
      return [];
    }
  }, []);

  const conectar = useCallback(async (deviceIdOrName?: string) => {
    parserRef.current.reset();
    setLecturasSesion([]);
    setUltimaRechazada(null);
    await transportRef.current?.connect(deviceIdOrName || DEVICE_NAME_HINT);
  }, []);

  const desconectar = useCallback(async () => {
    await transportRef.current?.disconnect();
    parserRef.current.reset();
  }, []);

  const inyectar = useCallback((payload: string) => {
    const t = transportRef.current;
    if (!t?.inject) return;
    if (estado !== 'connected') void t.connect();
    t.inject(payload);
  }, [estado]);

  const resetSesionLecturas = useCallback(() => {
    setLecturasSesion([]);
    parserRef.current.reset();
  }, []);

  return {
    estado,
    estadoDetalle,
    deviceName,
    ultimaRaw,
    ultimaRechazada,
    lecturasSesion,
    transportKind,
    dispositivos,
    isNative: transportKind === 'spp',
    conectar,
    desconectar,
    inyectar,
    resetSesionLecturas,
    refrescarDispositivos,
  };
}
