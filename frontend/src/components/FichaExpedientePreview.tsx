import React, { useEffect, useRef, useState } from 'react';
import { apiFetch, apiUrl, openAuthenticatedBlob } from '../lib/apiClient';
import { showError } from '../utils/swal';
import './FichaDocumento.css';

interface FichaExpediente {
  folio_86?: string;
  folio_tarjeta_86?: string | null;
  estado_86: string;
  origen_alta_86?: string;
  cantidad_86?: number;
  observacion_86?: string | null;
  fecha_recepcion_86: string;
  hora_86: string;
  fecha_entrega_proveedor_86?: string | null;
  fecha_vuelta_86?: string | null;
  valor_reparacion_86?: number | string | null;
  fecha_instalacion_86?: string | null;
  motivo_86?: string | null;
  observacion_instalacion_86?: string | null;
  maquina_numinterno?: string;
  maquina_ppu?: string;
  maquina_descripcion?: string;
  tecnico_nombre?: string;
  responsable_nombre?: string;
  repuesto_codigo?: string;
  repuesto_nombre?: string;
  proveedor_nombre?: string | null;
  dias_en_proveedor?: number | null;
  tecnico_instalacion_nombre?: string | null;
  maquina_instalacion_numinterno?: string | null;
  maquina_instalacion_ppu?: string | null;
}

interface HistorialFicha {
  idhistorial_87: number;
  estado_anterior_87?: string | null;
  estado_nuevo_87: string;
  creado_en: string;
}

const ESTADO_LABEL: Record<string, string> = {
  MAQUINA_A_BODEGA: 'Máquina → Bodega',
  BODEGA_A_PROVEEDOR: 'Bodega → Proveedor',
  PROVEEDOR_A_BODEGA: 'Proveedor → Bodega',
  BODEGA_A_MAQUINA: 'Bodega → Máquina',
};
const ORDEN = ['MAQUINA_A_BODEGA', 'BODEGA_A_PROVEEDOR', 'PROVEEDOR_A_BODEGA', 'BODEGA_A_MAQUINA'];

const txt = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim() || '—';
const fecha = (v?: string | null) => {
  const iso = v ? String(v).slice(0, 10) : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}` : '—';
};
const fechaHora = (v: string) => {
  const d = new Date(v);
  return Number.isNaN(d.getTime())
    ? v
    : d.toLocaleString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};
const money = (n: number | null) =>
  n == null || !Number.isFinite(n)
    ? '—'
    : n.toLocaleString('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });

const Campos: React.FC<{ pares: Array<[string, string]> }> = ({ pares }) => (
  <dl className="ficha-fields">
    {pares.map(([k, v]) => (
      <div key={k} className="ficha-field">
        <dt>{k}</dt>
        <dd>{v}</dd>
      </div>
    ))}
  </dl>
);

interface Props {
  idExpediente: number;
  onClose: () => void;
}

const FichaExpedientePreview: React.FC<Props> = ({ idExpediente, onClose }) => {
  const [exp, setExp] = useState<FichaExpediente | null>(null);
  const [hist, setHist] = useState<HistorialFicha[]>([]);
  const [descargando, setDescargando] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const res = await apiFetch(apiUrl(`/expedientes-repuesto/${idExpediente}`));
        const data = await res.json();
        if (!data.success || !data.data) throw new Error(data.error || 'No se pudo cargar el expediente');
        if (vivo) {
          setExp(data.data.expediente);
          setHist(data.data.historial || []);
        }
      } catch (err) {
        await showError('Error', err instanceof Error ? err.message : 'Error de conexión');
        onClose();
      }
    })();
    return () => { vivo = false; };
  }, [idExpediente, onClose]);

  useEffect(() => {
    closeRef.current?.focus();
  }, [exp]);

  const descargarPdf = async () => {
    setDescargando(true);
    try {
      await openAuthenticatedBlob(`/expedientes-repuesto/${idExpediente}/pdf`);
    } catch (err) {
      await showError('Error', err instanceof Error ? err.message : 'No se pudo generar el PDF');
    } finally {
      setDescargando(false);
    }
  };

  const cantidad = exp && Number(exp.cantidad_86) > 0 ? Number(exp.cantidad_86) : 1;
  const total = exp?.valor_reparacion_86 == null ? null : Number(exp.valor_reparacion_86);
  const unitario = total == null ? null : total / cantidad;
  const idx = exp ? ORDEN.indexOf(exp.estado_86) : -1;
  const esStock = exp?.origen_alta_86 === 'STOCK_PREVIO';

  return (
    <div
      className="ficha-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ficha-title"
      onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}
    >
      <div className="ficha-panel">
        <div className="ficha-toolbar">
          <h3 id="ficha-title">Vista previa — Ficha de expediente</h3>
          <div className="ficha-toolbar-actions">
            <button type="button" className="btn-primary" onClick={descargarPdf} disabled={!exp || descargando}>
              {descargando ? 'Generando…' : '📄 Descargar PDF'}
            </button>
            <button type="button" className="btn-secondary" onClick={onClose} ref={closeRef}>
              ✕ Cerrar
            </button>
          </div>
        </div>

        <div className="ficha-scroll">
          {!exp ? (
            <p className="ficha-loading">Cargando expediente…</p>
          ) : (
            <article className="ficha-sheet">
              <header className="ficha-head">
                <div>
                  <span className="ficha-label">Folio</span>
                  <strong className="ficha-folio">{txt(exp.folio_86)}</strong>
                </div>
                <div className="ficha-head-right">
                  <span className="ficha-label">Estado actual</span>
                  <strong className="ficha-estado">{ESTADO_LABEL[exp.estado_86] || exp.estado_86}</strong>
                  <span className="ficha-label">
                    {esStock ? 'Origen: stock previo al sistema' : 'Origen: ciclo de daño'}
                  </span>
                </div>
              </header>

              <section>
                <h4 className="ficha-section">1. Recepción del daño</h4>
                <Campos
                  pares={[
                    ['Folio tarjeta', txt(exp.folio_tarjeta_86)],
                    ['Máquina', txt([exp.maquina_numinterno, exp.maquina_ppu && `(${exp.maquina_ppu})`, exp.maquina_descripcion].filter(Boolean).join(' '))],
                    ['Técnico que entrega', txt(exp.tecnico_nombre)],
                    ['Responsable bodega', txt(exp.responsable_nombre)],
                    ['Tipo de repuesto', txt([exp.repuesto_codigo, exp.repuesto_nombre].filter(Boolean).join(' — '))],
                    ['Cantidad', String(cantidad)],
                    ['Fecha / hora recepción', `${fecha(exp.fecha_recepcion_86)}  ${String(exp.hora_86 || '').slice(0, 5)}`],
                    ['Observación', txt(exp.observacion_86)],
                  ]}
                />
              </section>

              {(idx >= 1 || esStock) && (
                <section>
                  <h4 className="ficha-section">2. Reparación</h4>
                  <Campos
                    pares={[
                      ['Proveedor / taller', txt(exp.proveedor_nombre)],
                      ['Fecha entrega', fecha(exp.fecha_entrega_proveedor_86)],
                      ['Fecha de vuelta', fecha(exp.fecha_vuelta_86)],
                      ['Días en proveedor', exp.dias_en_proveedor == null ? '—' : String(exp.dias_en_proveedor)],
                      ['Valor unitario', money(unitario)],
                      ['Total expediente', money(total)],
                    ]}
                  />
                </section>
              )}

              {(idx >= 3 || exp.fecha_instalacion_86) && (
                <section>
                  <h4 className="ficha-section">3. Instalación</h4>
                  <Campos
                    pares={[
                      ['Fecha instalación', fecha(exp.fecha_instalacion_86)],
                      ['Técnico instalación', txt(exp.tecnico_instalacion_nombre)],
                      ['Máquina instalación', txt([exp.maquina_instalacion_numinterno, exp.maquina_instalacion_ppu && `(${exp.maquina_instalacion_ppu})`].filter(Boolean).join(' '))],
                      ['Motivo', txt(exp.motivo_86)],
                      ['Observación instalación', txt(exp.observacion_instalacion_86)],
                    ]}
                  />
                </section>
              )}

              {hist.length > 0 && (
                <section>
                  <h4 className="ficha-section">Historia del viaje</h4>
                  <div className="ficha-table-wrap">
                    <table className="ficha-table">
                      <thead>
                        <tr>
                          <th scope="col">Fecha y hora</th>
                          <th scope="col">Desde</th>
                          <th scope="col">Hacia</th>
                        </tr>
                      </thead>
                      <tbody>
                        {hist.map((h) => (
                          <tr key={h.idhistorial_87}>
                            <td>{fechaHora(h.creado_en)}</td>
                            <td>{h.estado_anterior_87 ? ESTADO_LABEL[h.estado_anterior_87] || h.estado_anterior_87 : '—'}</td>
                            <td>{ESTADO_LABEL[h.estado_nuevo_87] || h.estado_nuevo_87}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              <div className="ficha-signatures">
                <div><span />Responsable bodega</div>
                <div><span />Técnico</div>
              </div>
            </article>
          )}
        </div>
      </div>
    </div>
  );
};

export default FichaExpedientePreview;
