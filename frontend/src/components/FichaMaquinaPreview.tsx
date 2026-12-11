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

const txt = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim() || '—';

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
  const [descargando, setDescargando] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const res = await apiFetch(apiUrl(`/maquinas/ficha/${idMaquina}`));
        const data = await res.json();
        if (!data.success || !data.data) throw new Error(data.error || 'No se pudo cargar la máquina');
        if (vivo) setMaq(data.data.maquina);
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
            </article>
          )}
        </div>
      </div>
    </div>
  );
};

export default FichaMaquinaPreview;
