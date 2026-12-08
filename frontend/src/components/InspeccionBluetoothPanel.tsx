import React, { useEffect, useState } from 'react';
import type { TlgDeviceInfo, TlgTransportEstado } from '../tlgx2';
import { showError } from '../utils/swal';

type Props = {
  origen: 'bluetooth' | 'manual';
  estado: TlgTransportEstado;
  estadoDetalle: string;
  deviceName: string | null;
  ultimaRaw: string;
  ultimaRechazada?: { raw: string; motivo: string } | null;
  transportKind: 'demo' | 'spp';
  dispositivos: TlgDeviceInfo[];
  cubiertaLista: boolean;
  surcosLlenos: number;
  cantidadSurcos: number;
  presionActual: string;
  onConectar: (deviceIdOrName?: string) => Promise<void>;
  onDesconectar: () => Promise<void>;
  onRefrescarDispositivos: () => Promise<TlgDeviceInfo[]>;
  onInyectar: (payload: string) => void;
  onReiniciarSurcos: () => void;
  onDesecharUltimoSurco: () => void;
  onLimpiarPresion: () => void;
};

function etiquetaEstado(estado: TlgTransportEstado): string {
  if (estado === 'connected') return 'Conectado';
  if (estado === 'connecting') return 'Conectando…';
  if (estado === 'scanning') return 'Buscando…';
  if (estado === 'error') return 'Error';
  return 'Sin conexión';
}

const InspeccionBluetoothPanel: React.FC<Props> = ({
  origen,
  estado,
  estadoDetalle,
  deviceName,
  ultimaRaw,
  ultimaRechazada,
  transportKind,
  dispositivos,
  cubiertaLista,
  surcosLlenos,
  cantidadSurcos,
  presionActual,
  onConectar,
  onDesconectar,
  onRefrescarDispositivos,
  onInyectar,
  onReiniciarSurcos,
  onDesecharUltimoSurco,
  onLimpiarPresion,
}) => {
  const [tramaDemo, setTramaDemo] = useState('T7.62');
  const [busy, setBusy] = useState(false);
  const [addressSel, setAddressSel] = useState('');
  const conectado = estado === 'connected';

  useEffect(() => {
    if (origen !== 'bluetooth' || transportKind !== 'spp') return;
    void onRefrescarDispositivos().then((list) => {
      const prefer =
        list.find((d) => (d.name || '').toLowerCase().includes('trans-logik')) || list[0];
      if (prefer) setAddressSel(prefer.address || prefer.id);
    });
  }, [origen, transportKind, onRefrescarDispositivos]);

  if (origen !== 'bluetooth') return null;

  const proximoSurco =
    surcosLlenos < cantidadSurcos ? surcosLlenos + 1 : null;
  const guia =
    !conectado
      ? '1) Empareje Trans-Logik en Ajustes Bluetooth → 2) Conectar aquí'
      : !cubiertaLista
        ? 'Conectado: elija P1/P2 en la grilla antes de medir'
        : proximoSurco != null
          ? `Listo: mida surco ${proximoSurco}/${cantidadSurcos} (T) o presión (P)`
          : presionActual
            ? `Surcos completos · PSI ${presionActual} — revise y Guarde`
            : 'Surcos completos — mida presión (P) o Guarde profundidad';

  return (
    <div className="inspeccion-bt-panel" aria-label="Dispositivo Trans-Logik">
      <div className="inspeccion-bt-header">
        <h3>Dispositivo TLGX2</h3>
        <span className={`inspeccion-bt-estado ${estado}`} role="status">
          {etiquetaEstado(estado)}
          {deviceName ? ` · ${deviceName}` : ''}
          {estadoDetalle && estado !== 'connected' ? ` — ${estadoDetalle}` : ''}
        </span>
      </div>

      <p className="inspeccion-bt-guia" role="status" aria-live="polite">
        {guia}
      </p>

      <p className="inspeccion-nota" style={{ marginBottom: 10 }}>
        {transportKind === 'spp'
          ? 'App Android: Classic SPP. Cada T llena el próximo surco; cada P actualiza PSI. No se guarda solo.'
          : 'Modo demo (navegador): inyecte tramas de Terminal para probar surcos/PSI sin radio.'}
      </p>

      {transportKind === 'spp' && !conectado ? (
        <div className="inspeccion-bt-device">
          <label htmlFor="insp-bt-device">Dispositivo emparejado</label>
          <div className="inspeccion-bt-device-row">
            <select
              id="insp-bt-device"
              className="form-input"
              value={addressSel}
              onChange={(e) => setAddressSel(e.target.value)}
              aria-label="Dispositivo Bluetooth emparejado"
            >
              {dispositivos.length === 0 ? (
                <option value="">Sin dispositivos — empareje en Ajustes</option>
              ) : (
                dispositivos.map((d) => (
                  <option key={d.id} value={d.address || d.id}>
                    {d.name || d.address || d.id}
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void onRefrescarDispositivos()
                  .then((list) => {
                    const prefer =
                      list.find((d) => (d.name || '').toLowerCase().includes('trans-logik')) ||
                      list[0];
                    if (prefer) setAddressSel(prefer.address || prefer.id);
                  })
                  .finally(() => setBusy(false));
              }}
            >
              Actualizar
            </button>
          </div>
        </div>
      ) : null}

      <div className="inspeccion-bt-acciones">
        {!conectado ? (
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || (transportKind === 'spp' && !addressSel)}
            onClick={() => {
              setBusy(true);
              void onConectar(transportKind === 'spp' ? addressSel || undefined : undefined)
                .catch((e) => {
                  console.error(e);
                  void showError(
                    'Bluetooth',
                    e instanceof Error ? e.message : 'No se pudo conectar al dispositivo'
                  );
                })
                .finally(() => setBusy(false));
            }}
          >
            {busy ? 'Conectando…' : 'Conectar dispositivo'}
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void onDesconectar().finally(() => setBusy(false));
            }}
          >
            Desconectar
          </button>
        )}
        <button type="button" className="btn btn-secondary" onClick={onReiniciarSurcos}>
          Reiniciar surcos
        </button>
        <button type="button" className="btn btn-secondary" onClick={onDesecharUltimoSurco}>
          Desechar último surco
        </button>
        <button type="button" className="btn btn-secondary" onClick={onLimpiarPresion}>
          Limpiar PSI
        </button>
      </div>

      <div className="inspeccion-bt-progreso" aria-live="polite">
        <span>
          Surcos: <strong>{surcosLlenos}/{cantidadSurcos}</strong>
        </span>
        <span>
          PSI: <strong>{presionActual || '—'}</strong>
        </span>
        {ultimaRaw ? (
          <span>
            Última: <code>{ultimaRaw}</code>
          </span>
        ) : null}
      </div>

      {transportKind === 'demo' && (
        <div className="inspeccion-bt-demo">
          <label htmlFor="insp-bt-inyectar">Inyectar trama (ej. T7.62 o hex de Terminal)</label>
          <div className="inspeccion-bt-demo-row">
            <input
              id="insp-bt-inyectar"
              className="form-input"
              value={tramaDemo}
              onChange={(e) => setTramaDemo(e.target.value)}
              placeholder="T7.62 o P118.60"
              aria-label="Trama demo Bluetooth"
            />
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onInyectar(tramaDemo)}
              disabled={!tramaDemo.trim()}
            >
              Inyectar
            </button>
          </div>
          <div className="inspeccion-bt-demo-atajos">
            <button type="button" className="btn btn-secondary" onClick={() => onInyectar('T7.62')}>
              Demo T 7.62
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => onInyectar('T7.03')}>
              Demo T 7.03
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => onInyectar('P118.60')}>
              Demo P bus
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => onInyectar('P30.17')}>
              Demo P liviano
            </button>
          </div>
        </div>
      )}

      {ultimaRechazada ? (
        <p className="inspeccion-bt-raw inspeccion-bt-rechazada" role="status">
          Ignorada ({ultimaRechazada.motivo}): <code>{ultimaRechazada.raw}</code>
          {ultimaRechazada.motivo === 'canal'
            ? ' — canal no mapeado (¿temp/carga?). Anótelo para el protocolo.'
            : ''}
        </p>
      ) : null}
    </div>
  );
};

export default InspeccionBluetoothPanel;
