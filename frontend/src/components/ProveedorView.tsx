import React, { useEffect, useMemo, useState } from 'react';
import './BodegaView.css';
import Pagination from './shared/Pagination';
import { showDeleteConfirm, showError, showSuccess } from '../utils/swal';
import { exportToExcel } from '../utils/exportUtils';
import { apiFetch, apiUrl, openAuthenticatedBlob } from '../lib/apiClient';
import { formatRut, validateRut } from '../utils/rutValidator';
import { changeKeepingCaret } from '../hooks/useCaretTransform';

interface Proveedor {
  idproveedor_58: number;
  rut_58?: string | null;
  nombre_58: string;
  contacto_58?: string | null;
  telefono_58?: string | null;
  email_58?: string | null;
  activo_58: boolean;
}

interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
}

const emptyForm = {
  rut_58: '',
  nombre_58: '',
  contacto_58: '',
  telefono_58: '',
  email_58: '',
  activo_58: true,
};

const ProveedorView: React.FC = () => {
  const formRef = React.useRef<HTMLFormElement>(null);
  const [items, setItems] = useState<Proveedor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [rutError, setRutError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [generandoPdf, setGenerandoPdf] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const API_URL = apiUrl('/proveedores');

  const fetchData = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await apiFetch(API_URL);
      const data: ApiResponse<Proveedor[]> = await res.json();
      if (data.success && Array.isArray(data.data)) setItems(data.data);
      else setError(data.error || 'Error al cargar');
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
      if (!q) return true;
      return (
        t.nombre_58.toLowerCase().includes(q) ||
        (t.rut_58 || '').toLowerCase().includes(q) ||
        (t.contacto_58 || '').toLowerCase().includes(q)
      );
    });
  }, [items, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / itemsPerPage));
  const pageItems = filtered.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm]);

  const ordenados = useMemo(
    () => [...filtered].sort((a, b) => a.nombre_58.localeCompare(b.nombre_58, 'es', { sensitivity: 'base' })),
    [filtered]
  );

  const exportarExcel = () => {
    if (ordenados.length === 0) {
      void showError('Excel', 'No hay registros para el filtro actual');
      return;
    }
    exportToExcel(
      ordenados.map((t) => ({
        RUT: t.rut_58 || '',
        Nombre: t.nombre_58,
        Contacto: t.contacto_58 || '',
        Teléfono: t.telefono_58 || '',
        Correo: t.email_58 || '',
        Activo: t.activo_58 ? 'Sí' : 'No',
      })),
      'proveedores-reparacion',
      'Proveedores'
    );
    void showSuccess('Excel', 'El archivo se descargó');
  };

  const descargarPdf = async () => {
    if (ordenados.length === 0) {
      await showError('PDF', 'No hay registros para el filtro actual');
      return;
    }
    setGenerandoPdf(true);
    try {
      const params = new URLSearchParams();
      params.set('ids', ordenados.map((t) => t.idproveedor_58).join(','));
      const q = searchTerm.trim();
      params.set('filtros', q ? `Búsqueda: ${q} · Orden alfabético por nombre` : 'Todos · Orden alfabético por nombre');
      await openAuthenticatedBlob(`/proveedores/reporte/pdf?${params.toString()}`);
    } catch (error) {
      await showError('PDF', error instanceof Error ? error.message : 'No se pudo generar el PDF');
    } finally {
      setGenerandoPdf(false);
    }
  };

  const resetForm = () => {
    setForm(emptyForm);
    setRutError('');
    setEditingId(null);
    setShowForm(false);
  };

  const handleRutBlur = () => {
    const rut = form.rut_58.trim();
    if (!rut) {
      setRutError('');
      return;
    }
    if (validateRut(rut)) {
      setForm((p) => ({ ...p, rut_58: formatRut(rut) }));
      setRutError('');
    } else {
      setRutError('RUT inválido');
    }
  };

  const startEdit = (t: Proveedor) => {
    setEditingId(t.idproveedor_58);
    setRutError('');
    setForm({
      rut_58: t.rut_58 || '',
      nombre_58: t.nombre_58,
      contacto_58: t.contacto_58 || '',
      telefono_58: t.telefono_58 || '',
      email_58: t.email_58 || '',
      activo_58: t.activo_58,
    });
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nombre_58.trim()) {
      await showError('Validación', 'El nombre es requerido');
      return;
    }

    const rutRaw = form.rut_58.trim();
    if (rutRaw) {
      if (!validateRut(rutRaw)) {
        setRutError('RUT inválido');
        await showError('Validación', 'Ingrese un RUT válido (ej. 77.308.837-3)');
        return;
      }
    }

    const payload = {
      rut_58: rutRaw ? formatRut(rutRaw) : null,
      nombre_58: form.nombre_58.trim().toUpperCase(),
      contacto_58: form.contacto_58.trim().toUpperCase() || null,
      telefono_58: form.telefono_58.trim() || null,
      email_58: form.email_58.trim().toLowerCase() || null,
      activo_58: form.activo_58,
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
    const ok = await showDeleteConfirm('este proveedor');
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

  if (loading) return <div className="loading">Cargando proveedores...</div>;

  return (
    <div className="bodega-view">
      <div className="view-header">
        <h2>Proveedores (Reparación)</h2>
        <div className="header-actions">
          <button type="button" className="btn-secondary" onClick={() => { void descargarPdf(); }} disabled={generandoPdf || ordenados.length === 0}>
            {generandoPdf ? 'Generando…' : 'PDF'}
          </button>
          <button type="button" className="btn-secondary" onClick={exportarExcel} disabled={ordenados.length === 0}>Excel</button>
          <button type="button" className="btn-primary" onClick={() => { resetForm(); setShowForm(true); }}>+ Nuevo</button>
          <button type="button" className="btn-success" disabled={!showForm} onClick={() => formRef.current?.requestSubmit()}>Guardar</button>
          <button type="button" className="btn-secondary" onClick={() => { window.location.hash = 'dashboard'; }}>Salir</button>
        </div>
      </div>

      {error && <div className="error-message" role="alert">{error}</div>}

      {showForm && (
        <div className="form-container">
          <h3>{editingId ? 'Editar proveedor' : 'Nuevo proveedor'}</h3>
          <form ref={formRef} onSubmit={handleSubmit}>
            <div className="form-row form-row-3">
              <div className="form-group">
                <label htmlFor="rut_58">RUT</label>
                <input
                  id="rut_58"
                  className={`form-input ${rutError ? 'input-error' : ''}`}
                  value={form.rut_58}
                  onChange={(e) =>
                    changeKeepingCaret(e, (v) => {
                      setForm((p) => ({ ...p, rut_58: v }));
                      setRutError('');
                    })
                  }
                  onBlur={handleRutBlur}
                  placeholder="12.345.678-9"
                  aria-invalid={!!rutError}
                  aria-describedby={rutError ? 'rut-58-error' : 'rut-58-help'}
                />
                {rutError ? (
                  <span id="rut-58-error" className="error-text" role="alert">{rutError}</span>
                ) : (
                  <small id="rut-58-help" style={{ display: 'block', marginTop: 4, color: '#6b7280' }}>
                    Formato: 12.345.678-9 (se valida el dígito verificador)
                  </small>
                )}
              </div>
              <div className="form-group">
                <label htmlFor="nombre_58">Nombre *</label>
                <input id="nombre_58" className="form-input" required value={form.nombre_58} onChange={(e) => changeKeepingCaret(e, (v) => setForm((p) => ({ ...p, nombre_58: v })))} />
              </div>
              <div className="form-group">
                <label htmlFor="activo_58">Activo</label>
                <select id="activo_58" className="form-input" value={form.activo_58 ? '1' : '0'} onChange={(e) => setForm((p) => ({ ...p, activo_58: e.target.value === '1' }))}>
                  <option value="1">Sí</option>
                  <option value="0">No</option>
                </select>
              </div>
            </div>
            <div className="form-row form-row-3">
              <div className="form-group">
                <label htmlFor="contacto_58">Contacto</label>
                <input id="contacto_58" className="form-input" value={form.contacto_58} onChange={(e) => changeKeepingCaret(e, (v) => setForm((p) => ({ ...p, contacto_58: v })))} />
              </div>
              <div className="form-group">
                <label htmlFor="telefono_58">Teléfono</label>
                <input id="telefono_58" className="form-input" value={form.telefono_58} onChange={(e) => setForm((p) => ({ ...p, telefono_58: e.target.value }))} />
              </div>
              <div className="form-group">
                <label htmlFor="email_58">Email</label>
                <input id="email_58" type="email" className="form-input" value={form.email_58} onChange={(e) => setForm((p) => ({ ...p, email_58: e.target.value.toLowerCase() }))} />
              </div>
            </div>
            <div className="form-actions">
              <button type="submit" className="btn-success">{editingId ? 'Actualizar' : 'Crear'}</button>
              <button type="button" className="btn-secondary" onClick={resetForm}>Cancelar</button>
            </div>
          </form>
        </div>
      )}

      <div style={{ marginBottom: 12 }}>
        <input type="search" className="form-input" placeholder="🔍 BUSCAR..." value={searchTerm} onChange={(e) => changeKeepingCaret(e, setSearchTerm)} aria-label="Buscar proveedores" />
      </div>

      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>RUT</th>
              <th>Nombre</th>
              <th>Contacto</th>
              <th>Teléfono</th>
              <th>Activo</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {pageItems.length === 0 ? (
              <tr><td colSpan={7}>No hay registros</td></tr>
            ) : (
              pageItems.map((t) => (
                <tr key={t.idproveedor_58}>
                  <td>{t.idproveedor_58}</td>
                  <td>{t.rut_58 || '-'}</td>
                  <td><strong>{t.nombre_58}</strong></td>
                  <td>{t.contacto_58 || '-'}</td>
                  <td>{t.telefono_58 || '-'}</td>
                  <td>{t.activo_58 ? 'Sí' : 'No'}</td>
                  <td className="actions">
                    <button type="button" className="btn-edit" onClick={() => startEdit(t)} aria-label="Editar">✏️</button>
                    <button type="button" className="btn-delete" onClick={() => handleDelete(t.idproveedor_58)} aria-label="Eliminar">🗑️</button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Pagination currentPage={currentPage} totalPages={totalPages} totalItems={filtered.length} itemsPerPage={itemsPerPage} onPageChange={setCurrentPage} />
    </div>
  );
};

export default ProveedorView;
