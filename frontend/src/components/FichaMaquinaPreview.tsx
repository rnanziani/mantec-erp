import React, { useEffect, useRef, useState } from 'react';
import { apiFetch, apiUrl, openAuthenticatedBlob } from '../lib/apiClient';
import { showError } from '../utils/swal';
import './FichaDocumento.css';

interface MaquinaFicha {
  numinterno_11: string;
  ppu_11: string;
  estado_11: boolean;
  descripcion_11: string;
  fabricante_11?: string | null;
  modelo_11?: string | null;
  nrochasis_11?: string | null;
  nromotor_11?: string | null;
  tipo_11?: string | null;
  carroceria_11?: string | null;
  anofabricacion_11?: number | null;
  nombre_empresa?: string | null;
  generacion_nombre?: string | null;
  tipo_embrague_nombre?: string | null;
}

interface ExpedienteFicha {
  idexpediente_86: number;
  folio_86: string | null;
  estado_86: string;
  fecha_recepcion_86: string;
  valor_reparacion_86: string | number | null;
  repuesto_codigo: string | null;
  repuesto_nombre: string | null;
  rol: 'RETIRO' | 'INSTALACION' | 'AMBOS';
}

interface ResumenFicha {
  total: number;
  retiros: number;
  instalaciones: number;
  enProceso: number;
  valorTotal: number;
}

const ESTADO_LABEL: Record<string, string> = {
  MAQUINA_A_BODEGA: 'Máquina → Bodega',
  BODEGA_A_PROVEEDOR: 'Bodega → Proveedor',
  PROVEEDOR_A_BODEGA: 'Proveedor → Bodega',
  BODEGA_A_MAQUINA: 'Bodega → Máquina',
};
const ROL_LABEL: Record<ExpedienteFicha['rol'], string> = {
  RETIRO: 'Retiro',
  INSTALACION: 'Instalación',
  AMBOS: 'Retiro e instalación',
};

const txt = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim() || '—';
const fecha = (v?: string | null) => {
  const iso = v ? String(v).slice(0, 10) : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}` : '—';
};
const money = (v: unknown) => {
  if (v == null || v === '') return '—';
  const n = Number(v);
  return Number.isFinite(n)
    ? n.toLocaleString('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 })
    : '—';
};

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
  idMaquina: number;
  onClose: () => void;
}

const FichaMaquinaPreview: React.FC<Props> = ({ idMaquina, onClose }) => {
  const [maq, setMaq] = useState<MaquinaFicha | null>(null);
  const [expedientes, setExpedientes] = useState<ExpedienteFicha[]>([]);
  const [resumen, setResumen] = useState<ResumenFicha | null>(null);
  const [descargando, setDescargando] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const res = await apiFetch(apiUrl(`/maquinas/ficha/${idMaquina}`));
        const data = await res.json();
        if (!data.success || !data.data) throw new Error(data.error || 'No se pudo cargar la máquina');
        if (vivo) {
          setMaq(data.data.maquina);
          setExpedientes(data.data.expedientes || []);
          setResumen(data.data.resumen || null);
        }
      } catch (err) {
        await showError('Error', err instanceof Error ? err.message : 'Error de conexión');
        onClose();
      }
    })();
    return () => { vivo = false; };
  }, [idMaquina, onClose]);

  useEffect(() => {
    closeRef.current?.focus();
  }, [maq]);

  const descargarPdf = async () => {
    setDescargando(true);
    try {
      await openAuthenticatedBlob(`/maquinas/ficha/${idMaquina}/pdf`);
    } catch (err) {
      await showError('Error', err instanceof Error ? err.message : 'No se pudo generar el PDF');
    } finally {
      setDescargando(false);
    }
  };

  return (
    <div
      className="ficha-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ficha-maquina-title"
      onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}
    >
      <div className="ficha-panel">
        <div className="ficha-toolbar">
          <h3 id="ficha-maquina-title">Vista previa — Ficha de máquina</h3>
          <div className="ficha-toolbar-actions">
            <button type="button" className="btn-primary" onClick={descargarPdf} disabled={!maq || descargando}>
              {descargando ? 'Generando…' : '📄 Descargar PDF'}
            </button>
            <button type="button" className="btn-secondary" onClick={onClose} ref={closeRef}>
              ✕ Cerrar
            </button>
          </div>
        </div>

        <div className="ficha-scroll">
          {!maq ? (
            <p className="ficha-loading">Cargando máquina…</p>
          ) : (
            <article className="ficha-sheet">
              <header className="ficha-head">
                <div>
                  <span className="ficha-label">Número interno</span>
                  <strong className="ficha-folio">{txt(maq.numinterno_11)}</strong>
                  <span className="ficha-label">PPU {txt(maq.ppu_11)}</span>
                </div>
                <div className="ficha-head-right">
                  <span className="ficha-label">Estado</span>
                  <strong className={maq.estado_11 ? 'ficha-estado' : 'ficha-estado ficha-estado-inactivo'}>
                    {maq.estado_11 ? 'Activa' : 'Inactiva'}
                  </strong>
                  <span className="ficha-label">{txt(maq.nombre_empresa)}</span>
                </div>
              </header>

              <section>
                <h4 className="ficha-section">1. Identificación</h4>
                <Campos
                  pares={[
                    ['Número interno', txt(maq.numinterno_11)],
                    ['PPU (patente)', txt(maq.ppu_11)],
                    ['Descripción', txt(maq.descripcion_11)],
                    ['Empresa', txt(maq.nombre_empresa)],
                    ['Estado', maq.estado_11 ? 'Activa' : 'Inactiva'],
                  ]}
                />
              </section>

              <section>
                <h4 className="ficha-section">2. Ficha técnica</h4>
                <Campos
                  pares={[
                    ['Fabricante', txt(maq.fabricante_11)],
                    ['Modelo', txt(maq.modelo_11)],
                    ['Año fabricación', txt(maq.anofabricacion_11)],
                    ['N° chasis', txt(maq.nrochasis_11)],
                    ['N° motor', txt(maq.nromotor_11)],
                    ['Tipo (interior)', txt(maq.tipo_11)],
                    ['Carrocería', txt(maq.carroceria_11)],
                    ['Generación', txt(maq.generacion_nombre)],
                    ['Tipo de embrague', txt(maq.tipo_embrague_nombre)],
                  ]}
                />
              </section>

              <section>
                <h4 className="ficha-section">3. Historial de repuestos</h4>
                {expedientes.length === 0 || !resumen ? (
                  <p className="ficha-empty">Sin expedientes de repuesto registrados para esta máquina.</p>
                ) : (
                  <>
                    <div className="ficha-stats">
                      <div><strong>{resumen.total}</strong><span>Expedientes</span></div>
                      <div><strong>{resumen.retiros}</strong><span>Retiros</span></div>
                      <div><strong>{resumen.instalaciones}</strong><span>Instalaciones</span></div>
                      <div><strong>{resumen.enProceso}</strong><span>En proceso</span></div>
                      <div><strong>{money(resumen.valorTotal)}</strong><span>Valor total</span></div>
                    </div>
                    <div className="ficha-table-wrap">
                      <table className="ficha-table">
                        <thead>
                          <tr>
                            <th scope="col">Folio</th>
                            <th scope="col">Repuesto</th>
                            <th scope="col">Movimiento</th>
                            <th scope="col">Estado</th>
                            <th scope="col">Recepción</th>
                            <th scope="col">Valor</th>
                          </tr>
                        </thead>
                        <tbody>
                          {expedientes.map((x) => (
                            <tr key={x.idexpediente_86}>
                              <td>{txt(x.folio_86)}</td>
                              <td>{txt([x.repuesto_codigo, x.repuesto_nombre].filter(Boolean).join(' — '))}</td>
                              <td>{ROL_LABEL[x.rol]}</td>
                              <td>{ESTADO_LABEL[x.estado_86] || x.estado_86}</td>
                              <td>{fecha(x.fecha_recepcion_86)}</td>
                              <td className="ficha-num">{money(x.valor_reparacion_86)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </section>
            </article>
          )}
        </div>
      </div>
    </div>
  );
};

export default FichaMaquinaPreview;
