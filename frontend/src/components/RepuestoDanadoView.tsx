import React, { useEffect, useMemo, useState } from 'react';
import './BodegaView.css';
import Pagination from './shared/Pagination';
import { showDeleteConfirm, showError, showSuccess } from '../utils/swal';
import { exportToExcel } from '../utils/exportUtils';
import { apiFetch, apiUrl, openAuthenticatedBlob } from '../lib/apiClient';
import { changeKeepingCaret } from '../hooks/useCaretTransform';

interface RepuestoDanado {
  idrepuestodanado_57: number;
  codigo_57?: string | null;
  nombre_57: string;
  idmarca_57?: number | null;
  marca_descripcion?: string | null;
  activo_57: boolean;
}

interface MarcaOpcion {
  idmarca_maquina_109: number;
  descripcion_109: string;
  activo_109: boolean;
}

interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
}

const emptyForm = { codigo_57: '', nombre_57: '', idmarca_57: '', activo_57: true };

/** Primeras 3 letras A-Z. CALIPER SCANIA → CAL. */
function prefijoDesdeNombre(nombre: string): string {
  return nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ñ/gi, 'n')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 3);
}

function sugerirCodigo(nombre: string, existentes: RepuestoDanado[]): string {
  const prefijo = prefijoDesdeNombre(nombre);
  if (prefijo.length < 3) return '';
  const re = new RegExp(`^${prefijo}-(\\d+)$`);
  let max = 0;
  for (const row of existentes) {
    const m = re.exec((row.codigo_57 || '').toUpperCase());
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `${prefijo}-${String(max + 1).padStart(3, '0')}`;
}

const RepuestoDanadoView: React.FC = () => {
  const formRef = React.useRef<HTMLFormElement>(null);
  const [items, setItems] = useState<RepuestoDanado[]>([]);
  const [marcas, setMarcas] = useState<MarcaOpcion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [searchTerm, setSearchTerm] = useState('');
  const [filtroMarca, setFiltroMarca] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('');
  const [generandoPdf, setGenerandoPdf] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const API_URL = apiUrl('/repuestos-danados');

  const fetchData = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await apiFetch(API_URL);
      const data: ApiResponse<RepuestoDanado[]> = await res.json();
      if (data.success && Array.isArray(data.data)) setItems(data.data);
      else setError(data.error || 'Error al cargar');
      const marcasRes = await apiFetch(apiUrl('/marcas-maquina'));
      const marcasData: ApiResponse<MarcaOpcion[]> = await marcasRes.json();
      if (marcasData.success && Array.isArray(marcasData.data)) setMarcas(marcasData.data);
    } catch {
      setError('Error de conexión con el servidor');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return items.filter((t) => {
      if (filtroMarca && String(t.idmarca_57 ?? '') !== filtroMarca) return false;
      if (filtroEstado === '1' && !t.activo_57) return false;
      if (filtroEstado === '0' && t.activo_57) return false;
      if (!q) return true;
      return (
        t.nombre_57.toLowerCase().includes(q) ||
        (t.marca_descripcion || '').toLowerCase().includes(q) ||
        (t.codigo_57 || '').toLowerCase().includes(q)
      );
    });
  }, [items, searchTerm, filtroMarca, filtroEstado]);

  const descripcionFiltros = useMemo(() => {
    const marca = marcas.find((m) => String(m.idmarca_maquina_109) === filtroMarca);
    const estado = filtroEstado === '1' ? 'Activo' : filtroEstado === '0' ? 'Inactivo' : 'Todos';
    const partes = [`Marca: ${marca?.descripcion_109 || 'todas'}`, `Estado: ${estado}`];
    const q = searchTerm.trim();
    if (q) partes.push(`Búsqueda: ${q}`);
    return partes.join(' · ');
  }, [marcas, filtroMarca, filtroEstado, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / itemsPerPage));
  const pageItems = filtered.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, filtroMarca, filtroEstado]);

  const exportarExcel = () => {
    if (filtered.length === 0) {
      void showError('Excel', 'No hay registros para el filtro actual');
      return;
    }
    const ordenados = [...filtered].sort((a, b) => {
      const ma = (a.marca_descripcion || '').trim();
      const mb = (b.marca_descripcion || '').trim();
      if (!ma && mb) return 1;
      if (ma && !mb) return -1;
      const porMarca = ma.localeCompare(mb, 'es', { sensitivity: 'base' });
      if (porMarca !== 0) return porMarca;
      return (a.nombre_57 || '').localeCompare(b.nombre_57 || '', 'es', { sensitivity: 'base' });
    });
    const filas: Array<{ Marca: string; Código: string; Nombre: string; Estado: string }> = [];
    let marcaActual = '';
    ordenados.forEach((t) => {
      const marca = (t.marca_descripcion || '').trim() || 'Sin marca';
      if (marca !== marcaActual) {
        marcaActual = marca;
        filas.push({ Marca: marca, Código: '', Nombre: '', Estado: '' });
      }
      filas.push({
        Marca: '',
        Código: t.codigo_57 || '',
        Nombre: t.nombre_57,
        Estado: t.activo_57 ? 'Activo' : 'Inactivo',
      });
    });
    exportToExcel(filas, 'repuestos-danados', 'Repuestos');
    void showSuccess('Excel', 'El archivo se descargó');
  };

  const descargarPdf = async () => {
    if (filtered.length === 0) {
      await showError('PDF', 'No hay registros para el filtro actual');
      return;
    }
    setGenerandoPdf(true);
    try {
      const params = new URLSearchParams();
      params.set('ids', filtered.map((t) => t.idrepuestodanado_57).join(','));
      params.set('filtros', descripcionFiltros);
      await openAuthenticatedBlob(`/repuestos-danados/reporte/pdf?${params.toString()}`);
    } catch (error) {
      await showError('PDF', error instanceof Error ? error.message : 'No se pudo generar el PDF');
    } finally {
      setGenerandoPdf(false);
    }
  };

  const resetForm = () => {
    setForm(emptyForm);
    setEditingId(null);
    setShowForm(false);
  };

  const startEdit = (t: RepuestoDanado) => {
    setEditingId(t.idrepuestodanado_57);
    setForm({
      codigo_57: t.codigo_57 || '',
      nombre_57: t.nombre_57,
      idmarca_57: t.idmarca_57 ? String(t.idmarca_57) : '',
      activo_57: t.activo_57,
    });
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nombre_57.trim()) {
      await showError('Validación', 'El nombre es requerido');
      return;
    }
    if (!form.idmarca_57) {
      await showError('Validación', 'La marca es requerida');
      return;
    }
    if (!editingId && prefijoDesdeNombre(form.nombre_57).length < 3) {
      await showError(
        'Validación',
        'El nombre debe tener al menos 3 letras para armar el código (ej. CALIPER → CAL-001)'
      );
      return;
    }
    const payload = {
      codigo_57: editingId ? form.codigo_57.trim().toUpperCase() : sugerirCodigo(form.nombre_57, items),
      nombre_57: form.nombre_57.trim().toUpperCase(),
      idmarca_57: Number(form.idmarca_57),
      descripcion_57: null,
      activo_57: form.activo_57,
    };
    try {
      const url = editingId ? `${API_URL}/${editingId}` : API_URL;
      const res = await apiFetch(url, {
        method: editingId ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      const data: ApiResponse = await res.json();
      if (data.success) {
        await fetchData();
        resetForm();
        await showSuccess(editingId ? 'Actualizado' : 'Creado', data.message || 'OK');
      } else {
        await showError('Error', data.error || 'No se pudo guardar');
      }
    } catch {
      await showError('Error', 'Error de conexión');
    }
  };

  const handleDelete = async (id: number) => {
    const ok = await showDeleteConfirm('este repuesto dañado');
    if (!ok) return;
    try {
      const res = await apiFetch(`${API_URL}/${id}`, { method: 'DELETE' });
      const data: ApiResponse = await res.json();
      if (data.success) {
        await fetchData();
        await showSuccess('Listo', data.message || 'Eliminado');
      } else {
        await showError('Error', data.error || 'No se pudo eliminar');
      }
    } catch {
      await showError('Error', 'Error de conexión');
    }
  };

  if (loading) return <div className="loading">Cargando repuestos dañados...</div>;

  return (
    <div className="bodega-view">
      <div className="view-header">
        <h2>Repuestos Dañados</h2>
        <div className="header-actions">
          <button type="button" className="btn-secondary" onClick={() => { void descargarPdf(); }} disabled={generandoPdf || filtered.length === 0}>
            {generandoPdf ? 'Generando…' : 'PDF'}
          </button>
          <button type="button" className="btn-secondary" onClick={exportarExcel} disabled={filtered.length === 0}>Excel</button>
          <button type="button" className="btn-primary" onClick={() => { resetForm(); setShowForm(true); }}>+ Nuevo</button>
          <button type="button" className="btn-success" disabled={!showForm} onClick={() => formRef.current?.requestSubmit()}>Guardar</button>
          <button type="button" className="btn-secondary" onClick={() => { window.location.hash = 'dashboard'; }}>Salir</button>
        </div>
      </div>

      {error && <div className="error-message" role="alert">{error}</div>}

      {showForm && (
        <div className="form-container">
          <h3>{editingId ? 'Editar repuesto' : 'Nuevo repuesto dañado'}</h3>
          <form ref={formRef} onSubmit={handleSubmit}>
            <div className="form-row form-row-4">
              <div className="form-group">
                <label htmlFor="nombre_57">Nombre *</label>
                <input
                  id="nombre_57"
                  className="form-input"
                  required
                  value={form.nombre_57}
                  onChange={(e) =>
                    changeKeepingCaret(e, (v) => {
                      setForm((p) => ({
                        ...p,
                        nombre_57: v,
                        codigo_57: editingId ? p.codigo_57 : sugerirCodigo(v, items),
                      }));
                    })
                  }
                  aria-describedby="nombre-57-help"
                />
                <small id="nombre-57-help" style={{ display: 'block', marginTop: 4, color: '#6b7280' }}>
                  Escriba el nombre; el código se arma solo (3 letras + correlativo)
                </small>
              </div>
              <div className="form-group">
                <label htmlFor="codigo_57">Código</label>
                <input
                  id="codigo_57"
                  className="form-input"
                  value={form.codigo_57}
                  readOnly
                  aria-readonly="true"
                  placeholder="CAL-001"
                  title="Se genera con las 3 primeras letras del nombre"
                  aria-describedby="codigo-57-help"
                />
                <small id="codigo-57-help" style={{ display: 'block', marginTop: 4, color: '#6b7280' }}>
                  {editingId
                    ? 'El código no se cambia al editar (ya está en expedientes)'
                    : 'Automático y único. CALIPER → CAL-001, el siguiente CAL-002'}
                </small>
              </div>
              <div className="form-group">
                <label htmlFor="idmarca_57">Marca *</label>
                <select
                  id="idmarca_57"
                  className="form-input"
                  required
                  value={form.idmarca_57}
                  onChange={(e) => setForm((p) => ({ ...p, idmarca_57: e.target.value }))}
                  aria-describedby="marca-57-help"
                >
                  <option value="">Seleccione</option>
                  {marcas
                    .filter((m) => m.activo_109 || String(m.idmarca_maquina_109) === form.idmarca_57)
                    .map((m) => (
                      <option key={m.idmarca_maquina_109} value={m.idmarca_maquina_109}>
                        {m.descripcion_109}{m.activo_109 ? '' : ' (inactiva)'}
                      </option>
                    ))}
                </select>
                <small id="marca-57-help" style={{ display: 'block', marginTop: 4, color: '#6b7280' }}>
                  Volvo, Scania, M. Benz. Se mantienen en Marcas de máquina.
                </small>
              </div>
              <div className="form-group">
                <label htmlFor="estado_57">Estado *</label>
                <select
                  id="estado_57"
                  className="form-input"
                  value={form.activo_57 ? '1' : '0'}
                  onChange={(e) => setForm((p) => ({ ...p, activo_57: e.target.value === '1' }))}
                  aria-label="Estado del repuesto"
                >
                  <option value="1">Activo</option>
                  <option value="0">Inactivo</option>
                </select>
              </div>
            </div>
            <div className="form-actions">
              <button type="submit" className="btn-success">{editingId ? 'Actualizar' : 'Crear'}</button>
              <button type="button" className="btn-secondary" onClick={resetForm}>Cancelar</button>
            </div>
          </form>
        </div>
      )}

      <div className="form-row form-row-3" style={{ alignItems: 'end' }}>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label htmlFor="buscar-repuesto">Buscar</label>
          <input
            id="buscar-repuesto"
            type="search"
            className="form-input"
            placeholder="Código, nombre o marca"
            value={searchTerm}
            onChange={(e) => changeKeepingCaret(e, setSearchTerm)}
          />
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label htmlFor="filtro-marca-57">Marca</label>
          <select
            id="filtro-marca-57"
            className="form-input"
            value={filtroMarca}
            onChange={(e) => setFiltroMarca(e.target.value)}
          >
            <option value="">Todas</option>
            {marcas
              .slice()
              .sort((a, b) => a.descripcion_109.localeCompare(b.descripcion_109, 'es'))
              .map((m) => (
                <option key={m.idmarca_maquina_109} value={m.idmarca_maquina_109}>
                  {m.descripcion_109}
                </option>
              ))}
          </select>
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label htmlFor="filtro-estado-57">Estado</label>
          <select
            id="filtro-estado-57"
            className="form-input"
            value={filtroEstado}
            onChange={(e) => setFiltroEstado(e.target.value)}
          >
            <option value="">Todos</option>
            <option value="1">Activo</option>
            <option value="0">Inactivo</option>
          </select>
        </div>
      </div>

      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Código</th>
              <th>Nombre</th>
              <th>Marca</th>
              <th>Estado</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {pageItems.length === 0 ? (
              <tr><td colSpan={5}>No hay registros</td></tr>
            ) : (
              pageItems.map((t) => (
                <tr key={t.idrepuestodanado_57}>
                  <td><strong>{t.codigo_57 || '-'}</strong></td>
                  <td>{t.nombre_57}</td>
                  <td>{t.marca_descripcion || '—'}</td>
                  <td>{t.activo_57 ? 'Activo' : 'Inactivo'}</td>
                  <td className="actions">
                    <button type="button" className="btn-edit" onClick={() => startEdit(t)} aria-label="Editar">✏️</button>
                    <button type="button" className="btn-delete" onClick={() => handleDelete(t.idrepuestodanado_57)} aria-label="Eliminar">🗑️</button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Pagination
        currentPage={currentPage}
        totalPages={totalPages}
        totalItems={filtered.length}
        itemsPerPage={itemsPerPage}
        onPageChange={setCurrentPage}
      />
    </div>
  );
};

export default RepuestoDanadoView;
