import React, { useEffect, useMemo, useState } from 'react';
import './BodegaView.css';
import './ReportesNeumaticoView.css';
import SearchableSelect from './shared/SearchableSelect';
import { exportToExcel } from '../utils/exportUtils';
import { showError, showSuccess } from '../utils/swal';
import { apiFetch, openAuthenticatedBlob } from '../lib/apiClient';

type Tab = 'listado' | 'resumen' | 'garantia' | 'duplicados';

interface DupFilaInst {
  idexpediente_86: number;
  folio_86: string;
  origen_alta_86?: string;
  valor_reparacion_86?: number | null;
  cantidad_86?: number;
  observacion_86?: string | null;
}

interface DupGrupoInst {
  fecha_instalacion_86?: string;
  maquina_numinterno?: string;
  maquina_ppu?: string;
  repuesto_codigo?: string;
  repuesto_nombre?: string;
  n: number;
  filas: DupFilaInst[];
}

interface DupGrupoAbierto {
  maquina_numinterno?: string;
  maquina_ppu?: string;
  repuesto_codigo?: string;
  repuesto_nombre?: string;
  n: number;
  filas: Array<{
    idexpediente_86: number;
    folio_86: string;
    estado_86: string;
    origen_alta_86?: string;
    fecha_recepcion_86?: string;
  }>;
}

interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  umbralDias?: number;
  count?: number;
}

interface PorEstado {
  estado_86: string;
  n: number;
}

interface EnProveedor {
  folio_86?: string;
  maquina_numinterno?: string;
  repuesto_codigo?: string;
  repuesto_nombre?: string;
  cantidad_86?: number;
  proveedor_nombre?: string;
  fecha_entrega_proveedor_86?: string | null;
  dias_en_proveedor?: number | null;
}

interface Garantia {
  folio_86?: string;
  fecha_recepcion_86?: string;
  cantidad_86?: number;
  maquina_numinterno?: string;
  repuesto_nombre?: string;
  folio_anterior?: string | null;
  fecha_instalacion_anterior?: string | null;
  dias_vida?: number | null;
}

interface ExpedienteListado {
  folio_86?: string;
  folio_tarjeta_86?: string | null;
  estado_86?: string;
  idmaquina_86?: number;
  idrepuestodanado_86?: number;
  maquina_numinterno?: string;
  maquina_ppu?: string;
  repuesto_codigo?: string;
  repuesto_nombre?: string;
  cantidad_86?: number;
  responsable_nombre?: string;
  proveedor_nombre?: string | null;
  valor_reparacion_86?: number | null;
  fecha_recepcion_86?: string;
}

type FiltrosListado = {
  fechaDesde: string;
  fechaHasta: string;
  idMaquina: string;
  idRepuesto: string;
  estado: string;
};

const ESTADOS: Record<string, string> = {
  MAQUINA_A_BODEGA: 'Máquina → Bodega',
  BODEGA_A_PROVEEDOR: 'Bodega → Proveedor',
  PROVEEDOR_A_BODEGA: 'Proveedor → Bodega (disponible)',
  BODEGA_A_MAQUINA: 'Bodega → Máquina',
};

const fechaCorta = (v?: string | null) => (v ? String(v).slice(0, 10) : '—');

function primerDiaMes(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

function hoyIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const moneyCl = (v?: number | null) => {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  return `$${Math.round(Number(v)).toLocaleString('es-CL')}`;
};

const ReportesExpedienteRepuestoView: React.FC = () => {
  const [tab, setTab] = useState<Tab>('listado');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [porEstado, setPorEstado] = useState<PorEstado[]>([]);
  const [enProveedor, setEnProveedor] = useState<EnProveedor[]>([]);
  const [garantias, setGarantias] = useState<Garantia[]>([]);
  const [listado, setListado] = useState<ExpedienteListado[]>([]);
  const [dupInst, setDupInst] = useState<DupGrupoInst[]>([]);
  const [dupAbiertos, setDupAbiertos] = useState<DupGrupoAbierto[]>([]);
  const [umbral, setUmbral] = useState(180);
  const [umbralAplicado, setUmbralAplicado] = useState(180);

  const [fechaDesde, setFechaDesde] = useState(primerDiaMes);
  const [fechaHasta, setFechaHasta] = useState(hoyIso);
  const [idMaquina, setIdMaquina] = useState('');
  const [idRepuesto, setIdRepuesto] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('');
  const [maquinas, setMaquinas] = useState<Array<{
    idmaquina_11: number;
    numinterno_11?: string | number;
    ppu_11?: string;
    descripcion_11?: string;
  }>>([]);
  const [repuestos, setRepuestos] = useState<Array<{
    idrepuestodanado_57: number;
    codigo_57?: string;
    nombre_57?: string;
    activo_57?: boolean;
  }>>([]);

  const filtrosActuales = (): FiltrosListado => ({
    fechaDesde,
    fechaHasta,
    idMaquina,
    idRepuesto,
    estado: filtroEstado,
  });

  const maquinaOptions = useMemo(
    () =>
      maquinas.map((m) => ({
        value: String(m.idmaquina_11),
        label: `${m.numinterno_11 || m.idmaquina_11} ${m.ppu_11 || ''} ${m.descripcion_11 ? `(${m.descripcion_11})` : ''}`.trim(),
      })),
    [maquinas]
  );

  const repuestoOptions = useMemo(
    () =>
      repuestos
        .filter((r) => r.activo_57 !== false)
        .map((r) => ({
          value: String(r.idrepuestodanado_57),
          label: `${r.codigo_57 || ''} — ${r.nombre_57 || ''}`.replace(/^ — /, ''),
        }))
        .sort((a, b) => a.label.localeCompare(b.label, 'es')),
    [repuestos]
  );

  useEffect(() => {
    void (async () => {
      try {
        const [resMaq, resRep] = await Promise.all([
          apiFetch('/maquinas'),
          apiFetch('/repuestos-danados'),
        ]);
        const dataMaq = await resMaq.json();
        const dataRep = await resRep.json();
        setMaquinas(Array.isArray(dataMaq?.data) ? dataMaq.data : Array.isArray(dataMaq) ? dataMaq : []);
        setRepuestos(Array.isArray(dataRep?.data) ? dataRep.data : Array.isArray(dataRep) ? dataRep : []);
      } catch {
        setMaquinas([]);
        setRepuestos([]);
      }
    })();
  }, []);

  const buildListadoParams = (f: FiltrosListado) => {
    const params = new URLSearchParams();
    params.set('fecha_desde', f.fechaDesde);
    params.set('fecha_hasta', f.fechaHasta);
    if (f.idMaquina) params.set('idmaquina', f.idMaquina);
    if (f.idRepuesto) params.set('idrepuesto', f.idRepuesto);
    // estado_86: nombre alineado a la columna (evita ambigüedad con "estado")
    if (f.estado) params.set('estado_86', f.estado);
    return params;
  };

  const aplicarFiltrosLocales = (rows: ExpedienteListado[], f: FiltrosListado) => {
    let out = rows;
    if (f.idMaquina) {
      out = out.filter((r) => String(r.idmaquina_86 ?? '') === f.idMaquina);
    }
    if (f.idRepuesto) {
      out = out.filter((r) => String(r.idrepuestodanado_86 ?? '') === f.idRepuesto);
    }
    if (f.estado) {
      out = out.filter((r) => r.estado_86 === f.estado);
    }
    return out;
  };

  const cargarListado = async (overrides?: Partial<FiltrosListado>) => {
    const f: FiltrosListado = { ...filtrosActuales(), ...overrides };
    if (!f.fechaDesde || !f.fechaHasta) {
      throw new Error('Indicá fecha desde y hasta');
    }
    if (f.fechaDesde > f.fechaHasta) {
      throw new Error('La fecha desde no puede ser mayor que la hasta');
    }
    const res = await apiFetch(`/expedientes-repuesto/reporte/datos?${buildListadoParams(f)}`);
    const data: ApiResponse<ExpedienteListado[]> = await res.json();
    if (!data.success || !Array.isArray(data.data)) {
      throw new Error(data.error || 'No se pudo cargar el listado');
    }
    // Red de seguridad: si el backend no filtró estado/máquina/repuesto, lo aplicamos acá.
    setListado(aplicarFiltrosLocales(data.data, f));
  };

  const cargarResumen = async () => {
    const res = await apiFetch('/expedientes-repuesto/resumen');
    const data: ApiResponse<{ porEstado: PorEstado[]; enProveedor: EnProveedor[] }> = await res.json();
    if (!data.success || !data.data) {
      throw new Error(data.error || 'No se pudo cargar el resumen');
    }
    setPorEstado(data.data.porEstado || []);
    setEnProveedor(data.data.enProveedor || []);
  };

  const cargarGarantias = async (dias = umbral) => {
    const res = await apiFetch(`/expedientes-repuesto/garantias?dias=${dias}`);
    const data: ApiResponse<Garantia[]> = await res.json();
    if (!data.success) {
      throw new Error(data.error || 'No se pudo cargar la garantía');
    }
    setGarantias(Array.isArray(data.data) ? data.data : []);
    setUmbralAplicado(data.umbralDias || dias);
  };

  const cargarDuplicados = async () => {
    const res = await apiFetch('/expedientes-repuesto/auditoria-duplicados');
    const data: ApiResponse<{
      instalacionesMismoDia: DupGrupoInst[];
      viajesAbiertosParalelos: DupGrupoAbierto[];
    }> = await res.json();
    if (!data.success || !data.data) {
      throw new Error(data.error || 'No se pudo cargar la auditoría de duplicados');
    }
    setDupInst(Array.isArray(data.data.instalacionesMismoDia) ? data.data.instalacionesMismoDia : []);
    setDupAbiertos(
      Array.isArray(data.data.viajesAbiertosParalelos) ? data.data.viajesAbiertosParalelos : []
    );
  };

  const consultar = async (tipo: Tab = tab, overrides?: Partial<FiltrosListado>) => {
    try {
      setLoading(true);
      setError('');
      if (tipo === 'listado') await cargarListado(overrides);
      else if (tipo === 'resumen') await cargarResumen();
      else if (tipo === 'garantia') await cargarGarantias();
      else await cargarDuplicados();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error de conexión');
    } finally {
      setLoading(false);
    }
  };

  const limpiarFiltros = () => {
    const limpios: FiltrosListado = {
      fechaDesde: primerDiaMes(),
      fechaHasta: hoyIso(),
      idMaquina: '',
      idRepuesto: '',
      estado: '',
    };
    setFechaDesde(limpios.fechaDesde);
    setFechaHasta(limpios.fechaHasta);
    setIdMaquina('');
    setIdRepuesto('');
    setFiltroEstado('');
    void consultar('listado', limpios);
  };

  useEffect(() => {
    void consultar('listado');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const exportarExcel = () => {
    if (tab === 'listado') {
      if (listado.length === 0) {
        void showError('Excel', 'No hay filas para exportar. Consultá primero.');
        return;
      }
      exportToExcel(
        listado.map((r) => ({
          Folio: r.folio_86,
          Tarjeta: r.folio_tarjeta_86 || '',
          Estado: ESTADOS[r.estado_86 || ''] || r.estado_86,
          Máquina: [r.maquina_numinterno, r.maquina_ppu].filter(Boolean).join(' '),
          Repuesto: `${r.repuesto_codigo || ''} ${r.repuesto_nombre || ''}`.trim(),
          Cantidad: r.cantidad_86 ?? 1,
          Responsable: (r.responsable_nombre || '').trim(),
          Proveedor: r.proveedor_nombre || '',
          Valor: r.valor_reparacion_86 ?? '',
          Recepción: fechaCorta(r.fecha_recepcion_86),
        })),
        `expedientes_${fechaDesde}_${fechaHasta}`,
        'Expedientes'
      );
      void showSuccess('Exportación', 'El Excel se descargó.');
      return;
    }

    if (tab === 'resumen') {
      exportToExcel(
        [
          ...porEstado.map((r) => ({
            Tipo: 'Conteo',
            Estado: ESTADOS[r.estado_86] || r.estado_86,
            Cantidad: Number(r.n),
          })),
          ...enProveedor.map((r) => ({
            Tipo: 'En proveedor',
            Folio: r.folio_86,
            Máquina: r.maquina_numinterno,
            Repuesto: `${r.repuesto_codigo || ''} ${r.repuesto_nombre || ''}`.trim(),
            Cantidad: r.cantidad_86 ?? 1,
            Proveedor: r.proveedor_nombre,
            Entrega: fechaCorta(r.fecha_entrega_proveedor_86),
            Días: r.dias_en_proveedor ?? '',
          })),
        ],
        'expediente_resumen',
        'Resumen'
      );
    } else if (tab === 'garantia') {
      exportToExcel(
        garantias.map((r) => ({
          Folio: r.folio_86,
          Máquina: r.maquina_numinterno,
          Repuesto: r.repuesto_nombre,
          Cantidad: r.cantidad_86 ?? 1,
          Recepción: fechaCorta(r.fecha_recepcion_86),
          'Folio anterior': r.folio_anterior,
          'Instalación anterior': fechaCorta(r.fecha_instalacion_anterior),
          'Días de vida': r.dias_vida ?? '',
        })),
        'expediente_garantia',
        'Garantía'
      );
    } else {
      const rowsDup = dupInst.flatMap((g) => {
        const canon = g.filas[0]?.folio_86;
        return g.filas.map((f, i) => ({
          Tipo: 'Instalación mismo día',
          Fecha: fechaCorta(g.fecha_instalacion_86),
          Máquina: [g.maquina_numinterno, g.maquina_ppu].filter(Boolean).join(' '),
          Repuesto: `${g.repuesto_codigo || ''} ${g.repuesto_nombre || ''}`.trim(),
          Folio: f.folio_86,
          Rol: i === 0 ? 'Canónico (KEEP)' : `Duplicado → ${canon}`,
          Cantidad: f.cantidad_86 ?? 1,
          Valor: f.valor_reparacion_86 ?? '',
          Origen: f.origen_alta_86 || '',
        }));
      });
      const rowsAbiertos = dupAbiertos.flatMap((g) =>
        g.filas.map((f) => ({
          Tipo: 'Viaje abierto paralelo',
          Fecha: fechaCorta(f.fecha_recepcion_86),
          Máquina: [g.maquina_numinterno, g.maquina_ppu].filter(Boolean).join(' '),
          Repuesto: `${g.repuesto_codigo || ''} ${g.repuesto_nombre || ''}`.trim(),
          Folio: f.folio_86,
          Rol: ESTADOS[f.estado_86] || f.estado_86,
          Cantidad: '',
          Valor: '',
          Origen: f.origen_alta_86 || '',
        }))
      );
      if (rowsDup.length + rowsAbiertos.length === 0) {
        void showError('Excel', 'No hay duplicados para exportar. Consultá primero.');
        return;
      }
      exportToExcel([...rowsDup, ...rowsAbiertos], 'expediente_duplicados', 'Duplicados');
    }
    void showSuccess('Exportación', 'El Excel se descargó.');
  };

  const exportarPdf = async () => {
    if (tab !== 'listado') {
      await showError('PDF', 'El PDF con filtros está en la pestaña «Listado filtrado».');
      return;
    }
    if (!fechaDesde || !fechaHasta) {
      await showError('Validación', 'Las fechas desde y hasta son requeridas');
      return;
    }
    try {
      await openAuthenticatedBlob(`/expedientes-repuesto/reporte/pdf?${buildListadoParams(filtrosActuales())}`);
    } catch (err) {
      await showError('PDF', err instanceof Error ? err.message : 'No se pudo generar el PDF');
    }
  };

  const conteo = (estadoKey: string) =>
    Number(porEstado.find((r) => r.estado_86 === estadoKey)?.n || 0);

  return (
    <div className="bodega-view">
      <div className="view-header">
        <h2>Reportes / garantía del expediente</h2>
        <div className="reportes-neumatico-actions">
          <button type="button" className="btn-primary" onClick={() => void consultar()} disabled={loading}>
            Consultar
          </button>
          {tab === 'listado' && (
            <button type="button" className="btn-secondary" onClick={limpiarFiltros} disabled={loading}>
              Limpiar filtros
            </button>
          )}
          <button type="button" className="btn-secondary" onClick={exportarExcel} disabled={loading}>
            Excel
          </button>
          {tab === 'listado' && (
            <button type="button" className="btn-secondary" onClick={() => void exportarPdf()} disabled={loading}>
              PDF
            </button>
          )}
        </div>
      </div>

      <p className="reportes-neumatico-note">
        El listado filtra por fecha de recepción, máquina, tipo de repuesto y estado.
        La pestaña «Duplicados históricos» muestra Bodega→Máquina repetidos el mismo día (sin borrar).
      </p>

      {error && (
        <div style={{ padding: '1rem', marginBottom: '1rem', background: '#FEE2E2', color: '#991B1B', borderRadius: 8 }}>
          {error}
        </div>
      )}

      <div className="reportes-neumatico-tabs" role="tablist" aria-label="Tipo de reporte">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'listado'}
          className={`reportes-neumatico-tab${tab === 'listado' ? ' is-active' : ''}`}
          onClick={() => { setTab('listado'); void consultar('listado'); }}
        >
          Listado filtrado
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'resumen'}
          className={`reportes-neumatico-tab${tab === 'resumen' ? ' is-active' : ''}`}
          onClick={() => { setTab('resumen'); void consultar('resumen'); }}
        >
          Dónde está cada pieza
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'garantia'}
          className={`reportes-neumatico-tab${tab === 'garantia' ? ' is-active' : ''}`}
          onClick={() => { setTab('garantia'); void consultar('garantia'); }}
        >
          Candidatos a garantía
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'duplicados'}
          className={`reportes-neumatico-tab${tab === 'duplicados' ? ' is-active' : ''}`}
          onClick={() => { setTab('duplicados'); void consultar('duplicados'); }}
        >
          Duplicados históricos
        </button>
      </div>

      {tab === 'listado' && (
        <>
          <div className="reportes-expediente-filters" aria-label="Filtros del listado">
            <div className="form-group">
              <label htmlFor="exp-rep-desde">Fecha desde</label>
              <input
                id="exp-rep-desde"
                className="form-input"
                type="date"
                value={fechaDesde}
                onChange={(e) => setFechaDesde(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="exp-rep-hasta">Fecha hasta</label>
              <input
                id="exp-rep-hasta"
                className="form-input"
                type="date"
                value={fechaHasta}
                onChange={(e) => setFechaHasta(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="exp-rep-maq">Máquina</label>
              <SearchableSelect
                id="exp-rep-maq"
                value={idMaquina}
                onChange={(v) => {
                  setIdMaquina(v);
                  void consultar('listado', { idMaquina: v });
                }}
                options={maquinaOptions}
                placeholder="Todas las máquinas"
                aria-label="Filtrar por máquina"
              />
            </div>
            <div className="form-group">
              <label htmlFor="exp-rep-tipo">Repuesto</label>
              <SearchableSelect
                id="exp-rep-tipo"
                value={idRepuesto}
                onChange={(v) => {
                  setIdRepuesto(v);
                  void consultar('listado', { idRepuesto: v });
                }}
                options={repuestoOptions}
                placeholder="Todos los repuestos"
                aria-label="Filtrar por tipo de repuesto"
              />
            </div>
            <div className="form-group">
              <label htmlFor="exp-rep-est">Estado</label>
              <select
                id="exp-rep-est"
                className="form-input"
                value={filtroEstado}
                onChange={(e) => {
                  const v = e.target.value;
                  setFiltroEstado(v);
                  // Al cambiar estado, consultá al toque (no hace falta volver a pulsar Consultar).
                  void consultar('listado', { estado: v });
                }}
              >
                <option value="">Todos</option>
                {Object.entries(ESTADOS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </div>
          </div>

          <p className="reportes-neumatico-note">
            {loading
              ? 'Consultando…'
              : `Mostrando ${listado.length} registro(s)${filtroEstado ? ` · estado: ${ESTADOS[filtroEstado] || filtroEstado}` : ''}.`}
          </p>

          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Folio</th>
                  <th>Tarjeta</th>
                  <th>Estado</th>
                  <th>Máquina</th>
                  <th>Repuesto</th>
                  <th>Cant.</th>
                  <th>Responsable</th>
                  <th>Proveedor</th>
                  <th>Valor</th>
                  <th>Recepción</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={10}>Cargando...</td></tr>
                ) : listado.length === 0 ? (
                  <tr><td colSpan={10}>Sin expedientes para esos filtros.</td></tr>
                ) : (
                  listado.map((r) => (
                    <tr key={r.folio_86}>
                      <td>{r.folio_86}</td>
                      <td>{r.folio_tarjeta_86 || '—'}</td>
                      <td>{ESTADOS[r.estado_86 || ''] || r.estado_86}</td>
                      <td>{[r.maquina_numinterno, r.maquina_ppu].filter(Boolean).join(' ')}</td>
                      <td>{r.repuesto_codigo ? `${r.repuesto_codigo} — ` : ''}{r.repuesto_nombre}</td>
                      <td>{r.cantidad_86 ?? 1}</td>
                      <td>{(r.responsable_nombre || '').trim() || '—'}</td>
                      <td>{r.proveedor_nombre || '—'}</td>
                      <td>{moneyCl(r.valor_reparacion_86)}</td>
                      <td>{fechaCorta(r.fecha_recepcion_86)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'resumen' && (
        <>
          <div className="table-container" style={{ marginBottom: 16 }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Estado</th>
                  <th>Expedientes</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={2}>Cargando...</td></tr>
                ) : (
                  Object.entries(ESTADOS).map(([value, label]) => (
                    <tr key={value}>
                      <td>{label}</td>
                      <td>{conteo(value)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <h3 className="reportes-neumatico-section-title">Ahora en proveedor</h3>
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Folio</th>
                  <th>Máquina</th>
                  <th>Repuesto</th>
                  <th>Cant.</th>
                  <th>Proveedor</th>
                  <th>Entrega</th>
                  <th>Días</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={7}>Cargando...</td></tr>
                ) : enProveedor.length === 0 ? (
                  <tr><td colSpan={7}>No hay expedientes en Bodega → Proveedor.</td></tr>
                ) : (
                  enProveedor.map((r) => (
                    <tr key={r.folio_86}>
                      <td>{r.folio_86}</td>
                      <td>{r.maquina_numinterno}</td>
                      <td>{r.repuesto_codigo ? `${r.repuesto_codigo} — ` : ''}{r.repuesto_nombre}</td>
                      <td>{r.cantidad_86 ?? 1}</td>
                      <td>{r.proveedor_nombre || '—'}</td>
                      <td>{fechaCorta(r.fecha_entrega_proveedor_86)}</td>
                      <td>{r.dias_en_proveedor ?? '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'garantia' && (
        <>
          <div className="reportes-neumatico-filters" style={{ gridTemplateColumns: '200px auto' }}>
            <div className="form-group">
              <label htmlFor="umbral-dias">Umbral (días)</label>
              <input
                id="umbral-dias"
                className="form-input"
                type="number"
                min={1}
                value={umbral}
                onChange={(e) => setUmbral(Math.max(1, Number(e.target.value) || 1))}
              />
            </div>
            <p className="reportes-neumatico-note" style={{ margin: 0, alignSelf: 'end' }}>
              Daños que vuelven antes de {umbralAplicado} días desde la última instalación cerrada.
            </p>
          </div>
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Folio nuevo</th>
                  <th>Máquina</th>
                  <th>Repuesto</th>
                  <th>Cant.</th>
                  <th>Recepción</th>
                  <th>Folio anterior</th>
                  <th>Instalación anterior</th>
                  <th>Días de vida</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={8}>Cargando...</td></tr>
                ) : garantias.length === 0 ? (
                  <tr><td colSpan={8}>No hay candidatos bajo ese umbral.</td></tr>
                ) : (
                  garantias.map((r) => (
                    <tr key={`${r.folio_86}-${r.folio_anterior}`}>
                      <td>{r.folio_86}</td>
                      <td>{r.maquina_numinterno}</td>
                      <td>{r.repuesto_nombre}</td>
                      <td>{r.cantidad_86 ?? 1}</td>
                      <td>{fechaCorta(r.fecha_recepcion_86)}</td>
                      <td>{r.folio_anterior || '—'}</td>
                      <td>{fechaCorta(r.fecha_instalacion_anterior)}</td>
                      <td>{r.dias_vida ?? '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'duplicados' && (
        <>
          <p className="reportes-neumatico-note">
            Criterio: mismo día de instalación + misma máquina + mismo tipo de repuesto.
            El folio más antiguo del grupo se propone como canónico; los demás son candidatos a marcar
            (no se borran: se preserva historial y trazabilidad).
          </p>
          <h3 style={{ marginTop: 8 }}>Bodega → Máquina repetidos el mismo día ({dupInst.length} grupos)</h3>
          <div className="table-container" style={{ marginBottom: 20 }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Fecha inst.</th>
                  <th>Máquina</th>
                  <th>Repuesto</th>
                  <th>N</th>
                  <th>Folios (KEEP primero)</th>
                  <th>Valores</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={6}>Cargando...</td></tr>
                ) : dupInst.length === 0 ? (
                  <tr><td colSpan={6}>No hay instalaciones duplicadas el mismo día.</td></tr>
                ) : (
                  dupInst.map((g) => {
                    const key = `${g.fecha_instalacion_86}-${g.maquina_numinterno}-${g.repuesto_codigo}-${g.n}`;
                    return (
                      <tr key={key}>
                        <td>{fechaCorta(g.fecha_instalacion_86)}</td>
                        <td>{[g.maquina_numinterno, g.maquina_ppu].filter(Boolean).join(' ')}</td>
                        <td>{`${g.repuesto_codigo || ''} — ${g.repuesto_nombre || ''}`.trim()}</td>
                        <td>{g.n}</td>
                        <td>
                          {(g.filas || []).map((f, i) => (
                            <div key={f.idexpediente_86}>
                              {i === 0 ? 'KEEP ' : 'DUP  '}
                              {f.folio_86}
                              {f.observacion_86?.startsWith('[DUPLICADO histórico') ? ' (ya marcado)' : ''}
                            </div>
                          ))}
                        </td>
                        <td>
                          {(g.filas || []).map((f) => (
                            <div key={`v-${f.idexpediente_86}`}>{moneyCl(f.valor_reparacion_86)}</div>
                          ))}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <h3>Viajes abiertos en paralelo ({dupAbiertos.length} grupos)</h3>
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Máquina</th>
                  <th>Repuesto</th>
                  <th>N</th>
                  <th>Folios abiertos</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={4}>Cargando...</td></tr>
                ) : dupAbiertos.length === 0 ? (
                  <tr><td colSpan={4}>No hay viajes abiertos duplicados.</td></tr>
                ) : (
                  dupAbiertos.map((g) => (
                    <tr key={`${g.maquina_numinterno}-${g.repuesto_codigo}-${g.n}`}>
                      <td>{[g.maquina_numinterno, g.maquina_ppu].filter(Boolean).join(' ')}</td>
                      <td>{`${g.repuesto_codigo || ''} — ${g.repuesto_nombre || ''}`.trim()}</td>
                      <td>{g.n}</td>
                      <td>
                        {(g.filas || []).map((f) => (
                          <div key={f.idexpediente_86}>
                            {f.folio_86} — {ESTADOS[f.estado_86] || f.estado_86} ({fechaCorta(f.fecha_recepcion_86)})
                          </div>
                        ))}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};

export default ReportesExpedienteRepuestoView;
