import React, { useEffect, useMemo, useState } from 'react';
import './BodegaView.css';
import './shared/phoneHeaderActions.css';
import Pagination from './shared/Pagination';
import { exportToExcel } from '../utils/exportUtils';
import { showDeleteConfirm, showError, showSuccess } from '../utils/swal';
import { apiFetch, apiUrl } from '../lib/apiClient';
import { changeKeepingCaret } from '../hooks/useCaretTransform';

type Kind = 'neumatico' | 'llanta';

interface Row {
  id: number;
  codigo: string;
  descripcion: string;
  orden: number;
  activo: boolean;
  creado: string;
  actualizado: string;
}

type SortKey = 'id' | 'codigo' | 'descripcion' | 'orden' | 'activo' | 'creado' | 'actualizado';
type SortDir = 'asc' | 'desc';

function fechaCatalogo(valor: string): string {
  if (!valor) return '—';
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return valor.slice(0, 16).replace('T', ' ');
  return fecha.toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' });
}

function instante(valor: string): number {
  const ms = Date.parse(valor);
  return Number.isNaN(ms) ? 0 : ms;
}

function compararFilas(a: Row, b: Row, key: SortKey): number {
  if (key === 'id' || key === 'orden') return a[key] - b[key];
  if (key === 'activo') return Number(a.activo) - Number(b.activo);
  if (key === 'creado' || key === 'actualizado') return instante(a[key]) - instante(b[key]);
  return a[key].localeCompare(b[key], 'es', { sensitivity: 'base' });
}

interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

const CFG = {
  neumatico: {
    title: 'Daño de neumático',
    api: '/tipos-dano-neumatico',
    exportName: 'dano_neumatico',
    map: (r: Record<string, unknown>): Row => ({
      id: Number(r.iddano_neumatico_74),
      codigo: String(r.codigo_74),
      descripcion: String(r.descripcion_74),
      orden: Number(r.orden_74) || 0,
      activo: Boolean(r.activo_74),
      creado: String(r.creado_en || ''),
      actualizado: String(r.actualizado_en || ''),
    }),
    body: (codigo: string, descripcion: string, activo: boolean) => ({
      codigo_74: codigo,
      descripcion_74: descripcion,
      activo_74: activo,
    }),
  },
  llanta: {
    title: 'Daño de llanta',
    api: '/tipos-dano-llanta',
    exportName: 'dano_llanta',
    map: (r: Record<string, unknown>): Row => ({
      id: Number(r.iddano_llanta_75),
      codigo: String(r.codigo_75),
      descripcion: String(r.descripcion_75),
      orden: 0,
      activo: Boolean(r.activo_75),
      creado: String(r.creado_en || ''),
      actualizado: String(r.actualizado_en || ''),
    }),
    body: (codigo: string, descripcion: string, activo: boolean) => ({
      codigo_75: codigo,
      descripcion_75: descripcion,
      activo_75: activo,
    }),
  },
} as const;

const TipoDanoCatalogoView: React.FC<{ kind: Kind }> = ({ kind }) => {
  const cfg = CFG[kind];
  const formRef = React.useRef<HTMLFormElement>(null);
  const [items, setItems] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [codigo, setCodigo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [orden, setOrden] = useState('1');
  const [activo, setActivo] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>(kind === 'neumatico' ? 'orden' : 'codigo');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const API_URL = apiUrl(cfg.api);

  const fetchData = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await apiFetch(API_URL);
      const data: ApiResponse<Record<string, unknown>[]> = await res.json();
      if (data.success && Array.isArray(data.data)) setItems(data.data.map(cfg.map));
      else setError(data.error || 'Error al cargar');
    } catch {
      setError('Error de conexión con el servidor');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSortKey(kind === 'neumatico' ? 'orden' : 'codigo');
    setSortDir('asc');
    setCurrentPage(1);
    fetchData();
  }, [kind]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const lista = items.filter(
      (p) =>
        p.codigo.toLowerCase().includes(q) ||
        p.descripcion.toLowerCase().includes(q) ||
        String(p.id).includes(q) ||
        String(p.orden).includes(q)
    );
    const signo = sortDir === 'asc' ? 1 : -1;
    return [...lista].sort((a, b) => compararFilas(a, b, sortKey) * signo || a.codigo.localeCompare(b.codigo, 'es'));
  }, [items, searchTerm, sortKey, sortDir]);

  const ordenarPor = (key: SortKey) => {
    setSortDir((dir) => (sortKey === key && dir === 'asc' ? 'desc' : 'asc'));
    setSortKey(key);
    setCurrentPage(1);
  };

  const thOrden = (key: SortKey, label: string) => (
    <th
      scope="col"
      className={`sortable${sortKey === key ? (sortDir === 'asc' ? ' sort-asc' : ' sort-desc') : ''}`}
      aria-sort={sortKey === key ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
      tabIndex={0}
      onClick={() => ordenarPor(key)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          ordenarPor(key);
        }
      }}
    >
      {label}
    </th>
  );

  const pageItems = filtered.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  const totalPages = Math.ceil(filtered.length / itemsPerPage) || 1;

  const resetForm = () => {
    setCodigo('');
    setDescripcion('');
    setOrden(String(Math.max(0, ...items.map((p) => p.orden)) + 1));
    setActivo(true);
    setEditingId(null);
    setShowForm(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codigo.trim() || !descripcion.trim()) {
      await showError('Validación', 'Código y descripción son requeridos');
      return;
    }
    const ordenNum = Number(orden);
    if (kind === 'neumatico' && (!Number.isInteger(ordenNum) || ordenNum < 1)) {
      await showError('Validación', 'El orden debe ser un entero mayor o igual a 1. El 1 es el daño mayor.');
      return;
    }
    const cuerpo = {
      ...cfg.body(codigo.trim().toUpperCase(), descripcion.trim().toUpperCase(), activo),
      ...(kind === 'neumatico' ? { orden_74: ordenNum } : {}),
    };
    const res = await apiFetch(editingId ? `${API_URL}/${editingId}` : API_URL, {
      method: editingId ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });
    const data: ApiResponse = await res.json();
    if (data.success) {
      await fetchData();
      resetForm();
      await showSuccess('Listo', editingId ? 'Registro actualizado' : 'Registro creado');
    } else {
      await showError('Error', data.error || 'No se pudo guardar');
    }
  };

  const handleDelete = async (id: number) => {
    if (!(await showDeleteConfirm('este tipo de daño'))) return;
    const res = await apiFetch(`${API_URL}/${id}`, { method: 'DELETE' });
    const data: ApiResponse = await res.json();
    if (data.success) {
      await fetchData();
      await showSuccess('Listo', 'Eliminado');
    } else {
      await showError('Error', data.error || 'No se pudo eliminar');
    }
  };

  return (
    <div className="bodega-view">
      <div className="view-header phone-view-header">
        <h2>⚠️ {cfg.title}</h2>
        <div className="phone-header-actions">
          <button type="button" className="btn-primary" onClick={() => { resetForm(); setShowForm(true); }}>Nuevo</button>
          <button type="button" className="btn-primary" style={{ backgroundColor: '#28a745' }} disabled={!showForm} onClick={() => formRef.current?.requestSubmit()}>Guardar</button>
          <button
            type="button"
            className="btn-primary"
            style={{ backgroundColor: '#17a2b8' }}
            onClick={() =>
              exportToExcel(
                filtered.map((p) => ({
                  ID: p.id,
                  Código: p.codigo.toUpperCase(),
                  Descripción: p.descripcion.toUpperCase(),
                  ...(kind === 'neumatico' ? { Orden: p.orden } : {}),
                  Activo: p.activo ? 'SÍ' : 'NO',
                  Creado: fechaCatalogo(p.creado),
                  Actualizado: fechaCatalogo(p.actualizado),
                })),
                cfg.exportName,
                cfg.title
              )
            }
          >
            Exportar
          </button>
          <button type="button" className="btn-secondary" onClick={resetForm}>Salir</button>
        </div>
      </div>
      {error && <div role="alert" style={{ padding: '1rem', marginBottom: '1rem', background: '#FEE2E2', color: '#991B1B', borderRadius: 8 }}>{error}</div>}
      {showForm && (
        <div className="form-container">
          <form ref={formRef} onSubmit={handleSave}>
            <div className="form-group">
              <label htmlFor={`dano-cod-${kind}`}>Código *</label>
              <input
                id={`dano-cod-${kind}`}
                className="form-input"
                value={codigo}
                onChange={(e) => changeKeepingCaret(e, setCodigo)}
                required
                autoComplete="off"
                style={{ textTransform: 'uppercase' }}
              />
            </div>
            {kind === 'neumatico' ? (
              <div className="form-group">
                <label htmlFor="dano-orden-neumatico">Orden *</label>
                <input
                  id="dano-orden-neumatico"
                  className="form-input"
                  type="number"
                  min={1}
                  step={1}
                  value={orden}
                  onChange={(e) => setOrden(e.target.value)}
                  required
                  aria-describedby="dano-orden-hint"
                />
                <small id="dano-orden-hint">1 es el daño mayor. El número no se puede repetir.</small>
              </div>
            ) : null}
            <div className="form-group">
              <label htmlFor={`dano-desc-${kind}`}>Descripción *</label>
              <input
                id={`dano-desc-${kind}`}
                className="form-input"
                value={descripcion}
                onChange={(e) => changeKeepingCaret(e, setDescripcion)}
                required
                autoComplete="off"
                style={{ textTransform: 'uppercase' }}
              />
            </div>
            <label>
              <input type="checkbox" checked={activo} onChange={(e) => setActivo(e.target.checked)} /> Activo
            </label>
          </form>
        </div>
      )}
      <div className="form-container">
        <input className="form-input" placeholder="Buscar..." value={searchTerm} onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }} aria-label={`Buscar ${cfg.title}`} />
      </div>
      {loading ? <p>Cargando...</p> : (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                {thOrden('id', 'ID')}
                {thOrden('codigo', 'Código')}
                {thOrden('descripcion', 'Descripción')}
                {kind === 'neumatico' ? thOrden('orden', 'Orden') : null}
                {thOrden('activo', 'Activo')}
                {thOrden('creado', 'Creado')}
                {thOrden('actualizado', 'Actualizado')}
                <th scope="col">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {pageItems.length === 0 ? (
                <tr><td colSpan={kind === 'neumatico' ? 8 : 7} className="no-data">Sin registros</td></tr>
              ) : pageItems.map((p) => (
                <tr key={p.id}>
                  <td>{p.id}</td>
                  <td><strong>{p.codigo.toUpperCase()}</strong></td>
                  <td>{p.descripcion.toUpperCase()}</td>
                  {kind === 'neumatico' ? <td>{p.orden}</td> : null}
                  <td>{p.activo ? 'SÍ' : 'NO'}</td>
                  <td>{fechaCatalogo(p.creado)}</td>
                  <td>{fechaCatalogo(p.actualizado)}</td>
                  <td className="actions">
                    <button type="button" className="btn-edit" aria-label={`Editar ${p.codigo}`} onClick={() => {
                      setEditingId(p.id);
                      setCodigo(p.codigo.toUpperCase());
                      setDescripcion(p.descripcion.toUpperCase());
                      setOrden(String(p.orden || 1));
                      setActivo(p.activo);
                      setShowForm(true);
                    }}>✏️</button>
                    <button type="button" className="btn-delete" aria-label={`Eliminar ${p.codigo}`} onClick={() => handleDelete(p.id)}>🚫</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination currentPage={currentPage} totalPages={totalPages} totalItems={filtered.length} itemsPerPage={itemsPerPage} onPageChange={setCurrentPage} />
    </div>
  );
};

export const TipoDanoNeumaticoView: React.FC = () => <TipoDanoCatalogoView kind="neumatico" />;
export const TipoDanoLlantaView: React.FC = () => <TipoDanoCatalogoView kind="llanta" />;
export default TipoDanoNeumaticoView;
