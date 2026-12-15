import React, { useEffect, useMemo, useState } from 'react';
import './BodegaView.css';
import Pagination from './shared/Pagination';
import SearchableSelect from './shared/SearchableSelect';
import { showDeleteConfirm, showError, showSuccess } from '../utils/swal';
import { apiFetch, apiUrl } from '../lib/apiClient';
import { changeKeepingCaret } from '../hooks/useCaretTransform';

interface CentroAseo {
  id_prod_aseo_ccosto_23: number;
  descripcion_23: string;
  estado_23: boolean;
  idempresa_23: number;
  nombreempresa_15?: string;
}

interface Empresa {
  idempresa_15: number;
  nombreempresa_15: string;
}

interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

const API_URL = apiUrl('/prod-aseo-ccosto');

const ProdAseoCcostoView: React.FC = () => {
  const [items, setItems] = useState<CentroAseo[]>([]);
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [nombre, setNombre] = useState('');
  const [idEmpresa, setIdEmpresa] = useState('');
  const [activo, setActivo] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  const fetchAll = async () => {
    try {
      setLoading(true);
      setError('');
      const [rCentros, rEmp] = await Promise.all([
        apiFetch(`${API_URL}?todos=1`),
        apiFetch(apiUrl('/empresas')),
      ]);
      const centros: ApiResponse<CentroAseo[]> = await rCentros.json();
      const emps: ApiResponse<Empresa[]> = await rEmp.json();
      if (centros.success && Array.isArray(centros.data)) setItems(centros.data);
      else setError(centros.error || 'No se pudieron cargar los centros de aseo');
      if (emps.success && Array.isArray(emps.data)) setEmpresas(emps.data);
    } catch {
      setError('Error de conexión con el servidor');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchAll();
  }, []);

  const empresaOptions = useMemo(
    () =>
      empresas
        .map((e) => ({ value: String(e.idempresa_15), label: e.nombreempresa_15 }))
        .sort((a, b) => a.label.localeCompare(b.label, 'es')),
    [empresas]
  );

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return items;
    return items.filter((c) =>
      c.descripcion_23.toLowerCase().includes(q) ||
      (c.nombreempresa_15 || '').toLowerCase().includes(q)
    );
  }, [items, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / itemsPerPage));
  const pageItems = filtered.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  const resetForm = () => {
    setNombre('');
    setIdEmpresa(empresas.length === 1 ? String(empresas[0].idempresa_15) : '');
    setActivo(true);
    setEditingId(null);
    setShowForm(false);
    setError('');
  };

  const abrirNuevo = () => {
    resetForm();
    setShowForm(true);
  };

  const startEdit = (c: CentroAseo) => {
    setEditingId(c.id_prod_aseo_ccosto_23);
    setNombre(c.descripcion_23);
    setIdEmpresa(String(c.idempresa_23));
    setActivo(c.estado_23 !== false);
    setShowForm(true);
    setError('');
  };

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!nombre.trim()) {
      await showError('Validación', 'Escriba el nombre del centro de aseo');
      return;
    }
    if (!idEmpresa) {
      await showError('Validación', 'Seleccione la empresa');
      return;
    }
    const payload = {
      descripcion_23: nombre.trim(),
      idempresa_23: Number(idEmpresa),
      estado_23: activo,
    };
    try {
      const res = await apiFetch(editingId ? `${API_URL}/${editingId}` : API_URL, {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data: ApiResponse = await res.json();
      if (!data.success) {
        await showError('Error', data.error || 'No se pudo guardar');
        return;
      }
      await showSuccess('Listo', editingId ? 'Centro de aseo actualizado' : 'Centro de aseo creado');
      resetForm();
      await fetchAll();
    } catch {
      await showError('Error', 'Error de conexión');
    }
  };

  const handleDelete = async (c: CentroAseo) => {
    const ok = await showDeleteConfirm(`el centro ${c.descripcion_23}`);
    if (!ok) return;
    try {
      const res = await apiFetch(`${API_URL}/${c.id_prod_aseo_ccosto_23}`, { method: 'DELETE' });
      const data: ApiResponse = await res.json();
      if (!data.success) {
        await showError('Error', data.error || 'No se pudo eliminar');
        return;
      }
      await showSuccess('Listo', 'Centro de aseo eliminado');
      if (editingId === c.id_prod_aseo_ccosto_23) resetForm();
      await fetchAll();
    } catch {
      await showError('Error', 'Error de conexión');
    }
  };

  return (
    <div className="bodega-view">
      <div className="view-header">
        <h2>Centros de aseo</h2>
        <div className="view-header-actions">
          <button type="button" className="btn-primary" onClick={abrirNuevo}>+ Nuevo</button>
          <button type="button" className="btn-secondary" onClick={resetForm}>Salir</button>
        </div>
      </div>

      <p style={{ marginTop: 0, color: '#6b7280', fontSize: 14 }}>
        Estos centros alimentan la asignación de productos de aseo. No son los de Gestión de centros de costo.
      </p>

      {error && (
        <div style={{ padding: '1rem', marginBottom: '1rem', background: '#FEE2E2', color: '#991B1B', borderRadius: 8 }}>
          {error}
        </div>
      )}

      {showForm && (
        <form className="form-container" onSubmit={handleSubmit}>
          <h3 style={{ marginTop: 0 }}>{editingId ? 'Editar centro de aseo' : 'Nuevo centro de aseo'}</h3>
          <div className="form-row form-row-3">
            <div className="form-group">
              <label htmlFor="aseo-cc-nombre">Nombre *</label>
              <input
                id="aseo-cc-nombre"
                className="form-input"
                value={nombre}
                onChange={(e) => changeKeepingCaret(e, setNombre)}
                required
                maxLength={120}
                aria-label="Nombre del centro de aseo"
              />
            </div>
            <div className="form-group">
              <label htmlFor="aseo-cc-empresa">Empresa *</label>
              <SearchableSelect
                id="aseo-cc-empresa"
                value={idEmpresa}
                onChange={setIdEmpresa}
                options={empresaOptions}
                placeholder="Buscar empresa..."
                required
                aria-label="Empresa del centro de aseo"
              />
            </div>
            <div className="form-group">
              <label htmlFor="aseo-cc-activo">
                <input
                  id="aseo-cc-activo"
                  type="checkbox"
                  checked={activo}
                  onChange={(e) => setActivo(e.target.checked)}
                />{' '}
                Activo
              </label>
              <small className="form-help-text">Un centro inactivo no aparece en la asignación.</small>
            </div>
          </div>
          <div className="view-header-actions">
            <button type="submit" className="btn-success">{editingId ? 'Actualizar' : 'Guardar'}</button>
            <button type="button" className="btn-secondary" onClick={resetForm}>Cancelar</button>
          </div>
        </form>
      )}

      <input
        type="search"
        className="form-input"
        style={{ marginBottom: 12, maxWidth: 420 }}
        placeholder="Buscar centro o empresa..."
        value={searchTerm}
        onChange={(e) => { changeKeepingCaret(e, setSearchTerm); setCurrentPage(1); }}
        aria-label="Buscar centros de aseo"
      />

      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Empresa</th>
              <th>Estado</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={4}>Cargando...</td></tr>
            ) : pageItems.length === 0 ? (
              <tr><td colSpan={4}>No hay centros de aseo.</td></tr>
            ) : (
              pageItems.map((c) => (
                <tr key={c.id_prod_aseo_ccosto_23}>
                  <td>{c.descripcion_23}</td>
                  <td>{c.nombreempresa_15 || c.idempresa_23}</td>
                  <td>{c.estado_23 !== false ? 'Activo' : 'Inactivo'}</td>
                  <td className="actions">
                    <button type="button" className="btn-edit" aria-label={`Editar ${c.descripcion_23}`} onClick={() => startEdit(c)}>✏️</button>
                    <button type="button" className="btn-delete" aria-label={`Eliminar ${c.descripcion_23}`} onClick={() => { void handleDelete(c); }}>🗑️</button>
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

export default ProdAseoCcostoView;
