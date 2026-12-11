import React, { useState, useEffect } from 'react';
import { showSuccess, showError, showDeleteConfirm } from '../utils/swal';
import Pagination from './shared/Pagination';
import './BodegaView.css';
import { apiUrl, openAuthenticatedBlob } from '../lib/apiClient';
import { changeKeepingCaret } from '../hooks/useCaretTransform';
import { exportToExcelSheets } from '../utils/exportUtils';
import FlotaPorMarcaChart, { resumirPorMarca } from './FlotaPorMarcaChart';
import FichaMaquinaPreview from './FichaMaquinaPreview';

interface Maquina {
  idmaquina_11: number;
  numinterno_11: string;
  ppu_11: string;
  estado_11: boolean;
  descripcion_11: string;
  idempresa_11: number;
  fabricante_11?: string | null;
  modelo_11?: string | null;
  nrochasis_11?: string | null;
  nromotor_11?: string | null;
  tipo_11?: string | null;
  carroceria_11?: string | null;
  anofabricacion_11?: number | null;
  idgeneracion_11?: number | null;
  idtipo_embrague_11?: number | null;
  nombre_empresa?: string;
  generacion_nombre?: string | null;
  tipo_embrague_nombre?: string | null;
}

interface OpcionCatalogo {
  id: number;
  nombre: string;
  activo: boolean;
}

/** Activos + el valor guardado aunque esté inactivo (para no perderlo al editar). */
function opcionesVisibles(catalogo: OpcionCatalogo[], seleccionado: string): OpcionCatalogo[] {
  return catalogo.filter((o) => o.activo || String(o.id) === seleccionado);
}

interface Empresa {
  idempresa_15: number;
  nombreempresa_15: string;
}

function uniqueSorted(values: (string | null | undefined)[]): string[] {
  const set = new Set<string>();
  for (const v of values) {
    const s = (v || '').trim();
    if (s) set.add(s);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
}

const MaquinaView: React.FC = () => {
  const [maquinas, setMaquinas] = useState<Maquina[]>([]);
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [numinterno, setNuminterno] = useState('');
  const [ppu, setPpu] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [idempresa, setIdempresa] = useState<number | ''>('');
  const [estado, setEstado] = useState(true);
  const [fabricante, setFabricante] = useState('');
  const [modelo, setModelo] = useState('');
  const [nrochasis, setNrochasis] = useState('');
  const [nromotor, setNromotor] = useState('');
  const [tipo, setTipo] = useState('');
  const [carroceria, setCarroceria] = useState('');
  const [anofabricacion, setAnofabricacion] = useState('');
  const [idgeneracion, setIdgeneracion] = useState('');
  const [idtipoEmbrague, setIdtipoEmbrague] = useState('');
  const [generaciones, setGeneraciones] = useState<OpcionCatalogo[]>([]);
  const [tiposEmbrague, setTiposEmbrague] = useState<OpcionCatalogo[]>([]);

  const [filtro, setFiltro] = useState('');
  const [filtroFabricante, setFiltroFabricante] = useState('');
  const [filtroModelo, setFiltroModelo] = useState('');
  const [filtroAno, setFiltroAno] = useState('');
  const [filtroTipo, setFiltroTipo] = useState('');
  const [filtroCarroceria, setFiltroCarroceria] = useState('');
  const [filtroEmpresa, setFiltroEmpresa] = useState('');
  const [filtroEstado, setFiltroEstado] = useState(''); // '' | 'activo' | 'inactivo'
  const [filtroGeneracion, setFiltroGeneracion] = useState(''); // id | '__sin__'
  const [filtroEmbrague, setFiltroEmbrague] = useState(''); // id | '__sin__'
  const [sortConfig, setSortConfig] = useState<{ key: keyof Maquina; direction: 'asc' | 'desc' } | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [itemsPerPage] = useState<number>(10);
  const [showPreview, setShowPreview] = useState(false);
  const [generandoPdf, setGenerandoPdf] = useState(false);
  const [vista, setVista] = useState<'listado' | 'grafico'>('listado');
  const [fichaId, setFichaId] = useState<number | null>(null);
  const cerrarFicha = React.useCallback(() => setFichaId(null), []);

  const API_URL = apiUrl('/maquinas');
  const EMPRESAS_URL = apiUrl('/empresas');

  useEffect(() => {
    fetchMaquinas();
    fetchEmpresas();
    fetchCatalogos();
  }, []);

  const fetchCatalogos = async () => {
    try {
      const response = await fetch(`${API_URL}/catalogos`);
      const data = await response.json();
      if (data.success) {
        setGeneraciones(data.data.generaciones || []);
        setTiposEmbrague(data.data.tiposEmbrague || []);
      }
    } catch (error) {
      console.error('Error al cargar catálogos de máquina:', error);
    }
  };

  const fetchMaquinas = async () => {
    setLoading(true);
    try {
      const response = await fetch(API_URL);
      const data = await response.json();
      if (data.success) {
        setMaquinas(data.data);
      } else {
        await showError('Error', data.error || 'Error al cargar máquinas');
      }
    } catch (error) {
      console.error('Error:', error);
      await showError('Error', 'Error al cargar máquinas');
    } finally {
      setLoading(false);
    }
  };

  const fetchEmpresas = async () => {
    try {
      const response = await fetch(EMPRESAS_URL);
      const data = await response.json();
      if (data.success) {
        setEmpresas(data.data);
      }
    } catch (error) {
      console.error('Error al cargar empresas:', error);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!numinterno || !ppu || !descripcion || !idempresa) {
      await showError('Validación', 'Número interno, PPU, descripción y empresa son requeridos');
      return;
    }

    if (numinterno.length > 4) {
      await showError('Validación', 'El número interno no puede exceder 4 caracteres');
      return;
    }

    let ano: number | null = null;
    if (anofabricacion.trim()) {
      ano = Number(anofabricacion);
      if (!Number.isInteger(ano) || ano < 1980 || ano > 2100) {
        await showError('Validación', 'El año de fabricación debe estar entre 1980 y 2100');
        return;
      }
    }

    setLoading(true);

    try {
      const url = editingId ? `${API_URL}/${editingId}` : API_URL;
      const method = editingId ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          numinterno_11: numinterno,
          ppu_11: ppu,
          descripcion_11: descripcion,
          idempresa_11: idempresa,
          estado_11: estado,
          fabricante_11: fabricante.trim() || null,
          modelo_11: modelo.trim() || null,
          nrochasis_11: nrochasis.trim() || null,
          nromotor_11: nromotor.trim() || null,
          tipo_11: tipo.trim() || null,
          carroceria_11: carroceria.trim() || null,
          anofabricacion_11: ano,
          idgeneracion_11: idgeneracion ? Number(idgeneracion) : null,
          idtipo_embrague_11: idtipoEmbrague ? Number(idtipoEmbrague) : null,
        }),
      });

      const data = await response.json();

      if (data.success) {
        await showSuccess('¡Éxito!', data.message || 'Operación exitosa');
        fetchMaquinas();
        resetForm();
      } else {
        await showError('Error', data.error || 'Error en la operación');
      }
    } catch (error) {
      console.error('Error:', error);
      await showError('Error', 'Error al guardar');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: number) => {
    const confirmed = await showDeleteConfirm('esta máquina');
    if (!confirmed) return;

    try {
      const response = await fetch(`${API_URL}/${id}`, { method: 'DELETE' });
      const data = await response.json();
      if (data.success) {
        await showSuccess('¡Eliminado!', data.message || 'Máquina eliminada exitosamente');
        fetchMaquinas();
      } else {
        await showError('Error', data.error || 'Error al eliminar');
      }
    } catch (error) {
      console.error('Error:', error);
      await showError('Error', 'Error al eliminar');
    }
  };

  const handleEdit = (maquina: Maquina) => {
    setEditingId(maquina.idmaquina_11);
    setNuminterno(maquina.numinterno_11);
    setPpu(maquina.ppu_11);
    setDescripcion(maquina.descripcion_11);
    setIdempresa(maquina.idempresa_11);
    setEstado(maquina.estado_11);
    setFabricante(maquina.fabricante_11 || '');
    setModelo(maquina.modelo_11 || '');
    setNrochasis(maquina.nrochasis_11 || '');
    setNromotor(maquina.nromotor_11 || '');
    setTipo(maquina.tipo_11 || '');
    setCarroceria(maquina.carroceria_11 || '');
    setAnofabricacion(
      maquina.anofabricacion_11 != null ? String(maquina.anofabricacion_11) : ''
    );
    setIdgeneracion(maquina.idgeneracion_11 ? String(maquina.idgeneracion_11) : '');
    setIdtipoEmbrague(maquina.idtipo_embrague_11 ? String(maquina.idtipo_embrague_11) : '');
    setShowForm(true);
  };

  const resetForm = () => {
    setNuminterno('');
    setPpu('');
    setDescripcion('');
    setIdempresa('');
    setEstado(true);
    setFabricante('');
    setModelo('');
    setNrochasis('');
    setNromotor('');
    setTipo('');
    setCarroceria('');
    setAnofabricacion('');
    setIdgeneracion('');
    setIdtipoEmbrague('');
    setEditingId(null);
    setShowForm(false);
  };

  const handleSort = (key: keyof Maquina) => {
    let direction: 'asc' | 'desc' = 'asc';
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  const opcionesFabricante = React.useMemo(
    () => uniqueSorted(maquinas.map((m) => m.fabricante_11)),
    [maquinas]
  );

  const opcionesModelo = React.useMemo(() => {
    const base = filtroFabricante
      ? maquinas.filter((m) => (m.fabricante_11 || '').trim() === filtroFabricante)
      : maquinas;
    return uniqueSorted(base.map((m) => m.modelo_11));
  }, [maquinas, filtroFabricante]);

  const opcionesAno = React.useMemo(() => {
    const set = new Set<number>();
    for (const m of maquinas) {
      if (m.anofabricacion_11 != null) set.add(m.anofabricacion_11);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [maquinas]);

  const opcionesTipo = React.useMemo(
    () => uniqueSorted(maquinas.map((m) => m.tipo_11)),
    [maquinas]
  );

  const opcionesCarroceria = React.useMemo(
    () => uniqueSorted(maquinas.map((m) => m.carroceria_11)),
    [maquinas]
  );

  const hayFiltrosActivos = Boolean(
    filtro
    || filtroFabricante
    || filtroModelo
    || filtroAno
    || filtroTipo
    || filtroCarroceria
    || filtroEmpresa
    || filtroEstado
    || filtroGeneracion
    || filtroEmbrague
  );

  const limpiarFiltros = () => {
    setFiltro('');
    setFiltroFabricante('');
    setFiltroModelo('');
    setFiltroAno('');
    setFiltroTipo('');
    setFiltroCarroceria('');
    setFiltroEmpresa('');
    setFiltroEstado('');
    setFiltroGeneracion('');
    setFiltroEmbrague('');
  };

  const onChangeFabricanteFiltro = (value: string) => {
    setFiltroFabricante(value);
    // Si el modelo ya no pertenece al fabricante, se limpia (cascada).
    if (filtroModelo) {
      const sigueValido = maquinas.some(
        (m) =>
          (m.modelo_11 || '').trim() === filtroModelo
          && (!value || (m.fabricante_11 || '').trim() === value)
      );
      if (!sigueValido) setFiltroModelo('');
    }
  };

  const processedMaquinas = React.useMemo(() => {
    let data = [...maquinas];

    if (filtroFabricante) {
      data = data.filter((m) => (m.fabricante_11 || '').trim() === filtroFabricante);
    }
    if (filtroModelo) {
      data = data.filter((m) => (m.modelo_11 || '').trim() === filtroModelo);
    }
    if (filtroAno) {
      const ano = Number(filtroAno);
      data = data.filter((m) => m.anofabricacion_11 === ano);
    }
    if (filtroTipo) {
      data = data.filter((m) => (m.tipo_11 || '').trim() === filtroTipo);
    }
    if (filtroCarroceria) {
      data = data.filter((m) => (m.carroceria_11 || '').trim() === filtroCarroceria);
    }
    if (filtroEmpresa) {
      const idEmp = Number(filtroEmpresa);
      data = data.filter((m) => m.idempresa_11 === idEmp);
    }
    if (filtroEstado === 'activo') {
      data = data.filter((m) => m.estado_11 === true);
    } else if (filtroEstado === 'inactivo') {
      data = data.filter((m) => m.estado_11 === false);
    }
    if (filtroGeneracion === '__sin__') {
      data = data.filter((m) => !m.idgeneracion_11);
    } else if (filtroGeneracion) {
      const idGen = Number(filtroGeneracion);
      data = data.filter((m) => m.idgeneracion_11 === idGen);
    }
    if (filtroEmbrague === '__sin__') {
      data = data.filter((m) => !m.idtipo_embrague_11);
    } else if (filtroEmbrague) {
      const idEmb = Number(filtroEmbrague);
      data = data.filter((m) => m.idtipo_embrague_11 === idEmb);
    }

    if (filtro) {
      const upperFiltro = filtro.toUpperCase();
      data = data.filter(
        (m) =>
          m.numinterno_11.toUpperCase().includes(upperFiltro)
          || m.ppu_11.toUpperCase().includes(upperFiltro)
          || m.descripcion_11.toUpperCase().includes(upperFiltro)
          || (m.nombre_empresa && m.nombre_empresa.toUpperCase().includes(upperFiltro))
          || (m.fabricante_11 && m.fabricante_11.toUpperCase().includes(upperFiltro))
          || (m.modelo_11 && m.modelo_11.toUpperCase().includes(upperFiltro))
          || (m.tipo_11 && m.tipo_11.toUpperCase().includes(upperFiltro))
          || (m.carroceria_11 && m.carroceria_11.toUpperCase().includes(upperFiltro))
          || (m.generacion_nombre && m.generacion_nombre.toUpperCase().includes(upperFiltro))
          || (m.tipo_embrague_nombre && m.tipo_embrague_nombre.toUpperCase().includes(upperFiltro))
          || m.idmaquina_11.toString().includes(filtro)
      );
    }

    if (sortConfig) {
      data.sort((a, b) => {
        const aValue = a[sortConfig.key];
        const bValue = b[sortConfig.key];
        if (aValue === null || aValue === undefined) return 1;
        if (bValue === null || bValue === undefined) return -1;
        if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
    }

    return data;
  }, [
    maquinas,
    filtro,
    filtroFabricante,
    filtroModelo,
    filtroAno,
    filtroTipo,
    filtroCarroceria,
    filtroEmpresa,
    filtroEstado,
    filtroGeneracion,
    filtroEmbrague,
    sortConfig,
  ]);

  const paginatedMaquinas = React.useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return processedMaquinas.slice(startIndex, startIndex + itemsPerPage);
  }, [processedMaquinas, currentPage, itemsPerPage]);

  const totalPages = Math.ceil(processedMaquinas.length / itemsPerPage);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    filtro,
    filtroFabricante,
    filtroModelo,
    filtroAno,
    filtroTipo,
    filtroCarroceria,
    filtroEmpresa,
    filtroEstado,
    filtroGeneracion,
    filtroEmbrague,
  ]);

  const descripcionFiltros = React.useMemo(() => {
    const partes: string[] = [];
    if (filtroFabricante) partes.push(`Fabricante: ${filtroFabricante}`);
    if (filtroModelo) partes.push(`Modelo: ${filtroModelo}`);
    if (filtroAno) partes.push(`Año: ${filtroAno}`);
    if (filtroTipo) partes.push(`Tipo: ${filtroTipo}`);
    if (filtroCarroceria) partes.push(`Carrocería: ${filtroCarroceria}`);
    if (filtroEmpresa) {
      const emp = empresas.find((e) => String(e.idempresa_15) === filtroEmpresa);
      partes.push(`Empresa: ${emp?.nombreempresa_15 ?? filtroEmpresa}`);
    }
    if (filtroEstado) partes.push(`Estado: ${filtroEstado === 'activo' ? 'Activas' : 'Inactivas'}`);
    if (filtroGeneracion === '__sin__') partes.push('Generación: Sin especificar');
    else if (filtroGeneracion) {
      const g = generaciones.find((x) => String(x.id) === filtroGeneracion);
      partes.push(`Generación: ${g?.nombre ?? filtroGeneracion}`);
    }
    if (filtroEmbrague === '__sin__') partes.push('Embrague: Sin especificar');
    else if (filtroEmbrague) {
      const t = tiposEmbrague.find((x) => String(x.id) === filtroEmbrague);
      partes.push(`Embrague: ${t?.nombre ?? filtroEmbrague}`);
    }
    if (filtro) partes.push(`Búsqueda: "${filtro}"`);
    return partes.join(' · ');
  }, [
    filtro, filtroFabricante, filtroModelo, filtroAno, filtroTipo, filtroCarroceria,
    filtroEmpresa, filtroEstado, filtroGeneracion, filtroEmbrague, empresas, generaciones, tiposEmbrague,
  ]);

  const handleDescargarPdf = async () => {
    if (processedMaquinas.length === 0) return;
    setGenerandoPdf(true);
    try {
      const params = new URLSearchParams();
      if (hayFiltrosActivos || sortConfig) {
        params.set('ids', processedMaquinas.map((m) => m.idmaquina_11).join(','));
      }
      if (descripcionFiltros) params.set('filtros', descripcionFiltros);
      await openAuthenticatedBlob(`/maquinas/reporte/pdf?${params.toString()}`);
    } catch (error) {
      showError('Error', error instanceof Error ? error.message : 'No se pudo generar el PDF');
    } finally {
      setGenerandoPdf(false);
    }
  };

  const handleExportarExcel = () => {
    if (processedMaquinas.length === 0) return;
    const filas = processedMaquinas.map((m) => ({
      Interno: m.numinterno_11,
      PPU: m.ppu_11,
      'Descripción': m.descripcion_11,
      Fabricante: m.fabricante_11 || '',
      Modelo: m.modelo_11 || '',
      'Año': m.anofabricacion_11 ?? '',
      Tipo: m.tipo_11 || '',
      'Carrocería': m.carroceria_11 || '',
      'Generación': m.generacion_nombre || '',
      'Tipo embrague': m.tipo_embrague_nombre || '',
      'N° chasis': m.nrochasis_11 || '',
      'N° motor': m.nromotor_11 || '',
      Empresa: m.nombre_empresa || '',
      Estado: m.estado_11 ? 'Activa' : 'Inactiva',
    }));
    const porMarca = resumirPorMarca(processedMaquinas).map((r) => ({
      Marca: r.marca,
      Unidades: r.unidades,
      '% flota': Number(r.porcentaje.toFixed(1)),
      'Año promedio': r.anoPromedio === null ? '' : Number(r.anoPromedio.toFixed(1)),
      'Año mínimo': r.anoMin ?? '',
      'Año máximo': r.anoMax ?? '',
    }));
    exportToExcelSheets(
      [
        { name: 'Máquinas', data: filas },
        { name: 'Por marca', data: porMarca },
      ],
      `reporte-maquinas-${new Date().toISOString().slice(0, 10)}`
    );
  };

  const totalActivas = processedMaquinas.filter((m) => m.estado_11).length;

  return (
    <div className="bodega-view">
      <div className="view-header">
        <h2>Gestión de Máquinas</h2>
        <div className="view-header-actions">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setShowPreview(true)}
            disabled={processedMaquinas.length === 0}
            aria-haspopup="dialog"
          >
            📊 Reporte
          </button>
          <button type="button" className="btn-primary" onClick={() => setShowForm(!showForm)}>
            {showForm ? 'Cancelar' : '+ Nueva Máquina'}
          </button>
        </div>
      </div>

      {fichaId !== null && <FichaMaquinaPreview idMaquina={fichaId} onClose={cerrarFicha} />}

      {showPreview && (
        <div
          className="maquina-report-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="maquina-report-title"
          onKeyDown={(e) => { if (e.key === 'Escape') setShowPreview(false); }}
        >
          <div className="maquina-report-panel">
            <div className="maquina-report-header">
              <div className="maquina-report-heading">
                <h3 id="maquina-report-title">📊 Vista previa — Reporte de máquinas</h3>
                <p className="maquina-report-meta">
                  {descripcionFiltros || 'Sin filtros'}
                </p>
                <p className="maquina-report-meta">
                  <strong>Total: {processedMaquinas.length}</strong>
                  {' · '}Activas: {totalActivas}
                  {' · '}Inactivas: {processedMaquinas.length - totalActivas}
                </p>
              </div>
              <div className="view-header-actions">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleDescargarPdf}
                  disabled={generandoPdf}
                  autoFocus
                >
                  {generandoPdf ? 'Generando…' : '📄 Descargar PDF'}
                </button>
                <button type="button" className="btn-primary btn-excel" onClick={handleExportarExcel}>
                  📥 Exportar Excel
                </button>
                <button type="button" className="btn-secondary" onClick={() => setShowPreview(false)}>
                  ✕ Cerrar
                </button>
              </div>
            </div>

            <div className="maquina-report-table-wrap">
              <table className="data-table maquina-report-table">
                <thead>
                  <tr>
                    <th>Interno</th>
                    <th>PPU</th>
                    <th>Descripción</th>
                    <th>Fabricante</th>
                    <th>Modelo</th>
                    <th>Año</th>
                    <th>Tipo</th>
                    <th>Carrocería</th>
                    <th>Generación</th>
                    <th>Embrague</th>
                    <th>Empresa</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {processedMaquinas.map((m) => (
                    <tr key={m.idmaquina_11}>
                      <td><strong>{m.numinterno_11}</strong></td>
                      <td><strong>{m.ppu_11}</strong></td>
                      <td>{m.descripcion_11}</td>
                      <td>{m.fabricante_11 || '—'}</td>
                      <td>{m.modelo_11 || '—'}</td>
                      <td>{m.anofabricacion_11 ?? '—'}</td>
                      <td>{m.tipo_11 || '—'}</td>
                      <td>{m.carroceria_11 || '—'}</td>
                      <td>{m.generacion_nombre || '—'}</td>
                      <td>{m.tipo_embrague_nombre || '—'}</td>
                      <td>{m.nombre_empresa || '—'}</td>
                      <td>
                        <span className={`badge ${m.estado_11 ? 'badge-success' : 'badge-danger'}`}>
                          {m.estado_11 ? 'Activa' : 'Inactiva'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {showForm && (
        <div className="form-container">
          <h3>{editingId ? 'Editar Máquina' : 'Nueva Máquina'}</h3>
          <form onSubmit={handleSubmit}>
            <div className="form-row form-row-3">
              <div className="form-group">
                <label htmlFor="maq-interno">Número interno * (máx. 4)</label>
                <input
                  id="maq-interno"
                  className="form-input"
                  type="text"
                  value={numinterno}
                  onChange={(e) =>
                    changeKeepingCaret(e, setNuminterno, (raw) => raw.toUpperCase().slice(0, 4))
                  }
                  required
                  placeholder="Ej: 357"
                  maxLength={4}
                  aria-label="Número interno"
                />
              </div>
              <div className="form-group">
                <label htmlFor="maq-ppu">PPU (patente) *</label>
                <input
                  id="maq-ppu"
                  className="form-input"
                  type="text"
                  value={ppu}
                  onChange={(e) =>
                    changeKeepingCaret(e, setPpu, (raw) => raw.toUpperCase())
                  }
                  required
                  placeholder="Ej: TPYG87"
                  aria-label="Patente"
                />
              </div>
              <div className="form-group">
                <label htmlFor="maq-empresa">Empresa *</label>
                <select
                  id="maq-empresa"
                  className="form-input"
                  value={idempresa}
                  onChange={(e) => setIdempresa(e.target.value ? parseInt(e.target.value, 10) : '')}
                  required
                  aria-label="Empresa"
                >
                  <option value="">Seleccione una empresa</option>
                  {empresas.map((empresa) => (
                    <option key={empresa.idempresa_15} value={empresa.idempresa_15}>
                      {empresa.nombreempresa_15}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-row form-row-1">
              <div className="form-group">
                <label htmlFor="maq-desc">Descripción *</label>
                <input
                  id="maq-desc"
                  className="form-input"
                  type="text"
                  value={descripcion}
                  onChange={(e) =>
                    changeKeepingCaret(e, setDescripcion, (raw) => raw.toUpperCase())
                  }
                  required
                  placeholder="Ej: BUS INTERURBANO"
                  maxLength={120}
                  aria-label="Descripción"
                />
              </div>
            </div>

            <h4 className="form-section-title">Ficha técnica</h4>
            <div className="form-row form-row-3">
              <div className="form-group">
                <label htmlFor="maq-fab">Fabricante</label>
                <input
                  id="maq-fab"
                  className="form-input"
                  type="text"
                  value={fabricante}
                  onChange={(e) => changeKeepingCaret(e, setFabricante)}
                  placeholder="Volvo, Scania…"
                  maxLength={80}
                  aria-label="Fabricante"
                />
              </div>
              <div className="form-group">
                <label htmlFor="maq-modelo">Modelo</label>
                <input
                  id="maq-modelo"
                  className="form-input"
                  type="text"
                  value={modelo}
                  onChange={(e) => changeKeepingCaret(e, setModelo)}
                  placeholder="B450 R, K400…"
                  maxLength={80}
                  aria-label="Modelo"
                />
              </div>
              <div className="form-group">
                <label htmlFor="maq-ano">Año fabricación</label>
                <input
                  id="maq-ano"
                  className="form-input"
                  type="number"
                  min={1980}
                  max={2100}
                  value={anofabricacion}
                  onChange={(e) => setAnofabricacion(e.target.value)}
                  placeholder="2018"
                  aria-label="Año de fabricación"
                />
              </div>
            </div>

            <div className="form-row form-row-3">
              <div className="form-group">
                <label htmlFor="maq-chasis">Nº chasis</label>
                <input
                  id="maq-chasis"
                  className="form-input"
                  type="text"
                  value={nrochasis}
                  onChange={(e) => changeKeepingCaret(e, setNrochasis)}
                  maxLength={40}
                  aria-label="Número de chasis"
                />
              </div>
              <div className="form-group">
                <label htmlFor="maq-motor">Nº motor</label>
                <input
                  id="maq-motor"
                  className="form-input"
                  type="text"
                  value={nromotor}
                  onChange={(e) => changeKeepingCaret(e, setNromotor)}
                  maxLength={40}
                  aria-label="Número de motor"
                />
              </div>
              <div className="form-group">
                <label htmlFor="maq-tipo">Tipo (interior)</label>
                <input
                  id="maq-tipo"
                  className="form-input"
                  type="text"
                  value={tipo}
                  onChange={(e) => changeKeepingCaret(e, setTipo)}
                  placeholder="Cama, Semi cama…"
                  maxLength={40}
                  aria-label="Tipo de interior"
                />
              </div>
            </div>

            <div className="form-row form-row-3">
              <div className="form-group">
                <label htmlFor="maq-carro">Carrocería</label>
                <input
                  id="maq-carro"
                  className="form-input"
                  type="text"
                  value={carroceria}
                  onChange={(e) => changeKeepingCaret(e, setCarroceria)}
                  placeholder="Busscar, Marcopolo…"
                  maxLength={80}
                  aria-label="Carrocería"
                />
              </div>
              <div className="form-group">
                <label htmlFor="maq-generacion">Generación</label>
                <select
                  id="maq-generacion"
                  className="form-input"
                  value={idgeneracion}
                  onChange={(e) => setIdgeneracion(e.target.value)}
                >
                  <option value="">Sin especificar</option>
                  {opcionesVisibles(generaciones, idgeneracion).map((g) => (
                    <option key={g.id} value={String(g.id)}>
                      {g.nombre}{g.activo ? '' : ' (inactivo)'}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label htmlFor="maq-embrague">Tipo de embrague</label>
                <select
                  id="maq-embrague"
                  className="form-input"
                  value={idtipoEmbrague}
                  onChange={(e) => setIdtipoEmbrague(e.target.value)}
                >
                  <option value="">Sin especificar</option>
                  {opcionesVisibles(tiposEmbrague, idtipoEmbrague).map((t) => (
                    <option key={t.id} value={String(t.id)}>
                      {t.nombre}{t.activo ? '' : ' (inactivo)'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-row form-row-1">
              <div className="form-group">
                <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="checkbox"
                    checked={estado}
                    onChange={(e) => setEstado(e.target.checked)}
                  />
                  Estado activo
                </label>
              </div>
            </div>

            <div className="form-actions">
              <button type="submit" className="btn-primary" disabled={loading}>
                {loading ? 'Guardando...' : 'Guardar'}
              </button>
              <button type="button" className="btn-secondary" onClick={resetForm}>
                Cancelar
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="form-container maquina-filters" role="search" aria-label="Filtros de máquinas">
        <div className="maquina-filtros-campos">
          <div className="form-group">
            <label htmlFor="maq-filtro-fab">Fabricante</label>
            <select
              id="maq-filtro-fab"
              className="form-input"
              value={filtroFabricante}
              onChange={(e) => onChangeFabricanteFiltro(e.target.value)}
              aria-label="Filtrar por fabricante"
            >
              <option value="">Todos</option>
              {opcionesFabricante.map((fab) => (
                <option key={fab} value={fab}>{fab}</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="maq-filtro-modelo">Modelo</label>
            <select
              id="maq-filtro-modelo"
              className="form-input"
              value={filtroModelo}
              onChange={(e) => setFiltroModelo(e.target.value)}
              aria-label="Filtrar por modelo"
            >
              <option value="">Todos</option>
              {opcionesModelo.map((mod) => (
                <option key={mod} value={mod}>{mod}</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="maq-filtro-ano">Año</label>
            <select
              id="maq-filtro-ano"
              className="form-input"
              value={filtroAno}
              onChange={(e) => setFiltroAno(e.target.value)}
              aria-label="Filtrar por año de fabricación"
            >
              <option value="">Todos</option>
              {opcionesAno.map((ano) => (
                <option key={ano} value={String(ano)}>{ano}</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="maq-filtro-tipo">Tipo</label>
            <select
              id="maq-filtro-tipo"
              className="form-input"
              value={filtroTipo}
              onChange={(e) => setFiltroTipo(e.target.value)}
              aria-label="Filtrar por tipo"
            >
              <option value="">Todos</option>
              {opcionesTipo.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="maq-filtro-carro">Carrocería</label>
            <select
              id="maq-filtro-carro"
              className="form-input"
              value={filtroCarroceria}
              onChange={(e) => setFiltroCarroceria(e.target.value)}
              aria-label="Filtrar por carrocería"
            >
              <option value="">Todas</option>
              {opcionesCarroceria.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="maq-filtro-empresa">Empresa</label>
            <select
              id="maq-filtro-empresa"
              className="form-input"
              value={filtroEmpresa}
              onChange={(e) => setFiltroEmpresa(e.target.value)}
              aria-label="Filtrar por empresa"
            >
              <option value="">Todas</option>
              {empresas.map((empresa) => (
                <option key={empresa.idempresa_15} value={String(empresa.idempresa_15)}>
                  {empresa.nombreempresa_15}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="maq-filtro-estado">Estado</label>
            <select
              id="maq-filtro-estado"
              className="form-input"
              value={filtroEstado}
              onChange={(e) => setFiltroEstado(e.target.value)}
              aria-label="Filtrar por estado"
            >
              <option value="">Todos</option>
              <option value="activo">Activas</option>
              <option value="inactivo">Inactivas</option>
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="maq-filtro-generacion">Generación</label>
            <select
              id="maq-filtro-generacion"
              className="form-input"
              value={filtroGeneracion}
              onChange={(e) => setFiltroGeneracion(e.target.value)}
              aria-label="Filtrar por generación"
            >
              <option value="">Todas</option>
              <option value="__sin__">Sin especificar</option>
              {generaciones.filter((g) => g.activo).map((g) => (
                <option key={g.id} value={String(g.id)}>{g.nombre}</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="maq-filtro-embrague">Tipo de embrague</label>
            <select
              id="maq-filtro-embrague"
              className="form-input"
              value={filtroEmbrague}
              onChange={(e) => setFiltroEmbrague(e.target.value)}
              aria-label="Filtrar por tipo de embrague"
            >
              <option value="">Todos</option>
              <option value="__sin__">Sin especificar</option>
              {tiposEmbrague.filter((t) => t.activo).map((t) => (
                <option key={t.id} value={String(t.id)}>{t.nombre}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="form-fila-dos maquina-filters-search">
          <div className="form-group">
            <label htmlFor="maq-filtro">Buscar</label>
            <input
              id="maq-filtro"
              className="form-input"
              type="search"
              placeholder="Interno, PPU, descripción…"
              value={filtro}
              onChange={(e) => changeKeepingCaret(e, setFiltro)}
              aria-label="Buscar máquinas por texto"
            />
          </div>
          <div className="form-group maquina-filters-actions">
            <span className="maquina-filters-count" aria-live="polite">
              {processedMaquinas.length} de {maquinas.length}
            </span>
            <div className="view-toggle" role="group" aria-label="Tipo de vista">
              <button
                type="button"
                aria-pressed={vista === 'listado'}
                onClick={() => setVista('listado')}
              >
                Listado
              </button>
              <button
                type="button"
                aria-pressed={vista === 'grafico'}
                onClick={() => setVista('grafico')}
              >
                Gráfico por marca
              </button>
            </div>
            {hayFiltrosActivos && (
              <button
                type="button"
                className="btn-secondary"
                onClick={limpiarFiltros}
                aria-label="Limpiar filtros"
              >
                Limpiar filtros
              </button>
            )}
          </div>
        </div>
      </div>

      {vista === 'grafico' ? (
        <FlotaPorMarcaChart maquinas={processedMaquinas} descripcionFiltros={descripcionFiltros} />
      ) : (
      <>
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th onClick={() => handleSort('numinterno_11')} className="sortable">Interno</th>
              <th onClick={() => handleSort('ppu_11')} className="sortable">PPU</th>
              <th onClick={() => handleSort('descripcion_11')} className="sortable">Descripción</th>
              <th onClick={() => handleSort('fabricante_11')} className="sortable">Fabricante</th>
              <th onClick={() => handleSort('modelo_11')} className="sortable">Modelo</th>
              <th onClick={() => handleSort('anofabricacion_11')} className="sortable">Año</th>
              <th onClick={() => handleSort('tipo_11')} className="sortable">Tipo</th>
              <th onClick={() => handleSort('carroceria_11')} className="sortable">Carrocería</th>
              <th onClick={() => handleSort('generacion_nombre')} className="sortable">Generación</th>
              <th onClick={() => handleSort('tipo_embrague_nombre')} className="sortable">Embrague</th>
              <th onClick={() => handleSort('nombre_empresa')} className="sortable">Empresa</th>
              <th onClick={() => handleSort('estado_11')} className="sortable">Estado</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {loading && maquinas.length === 0 ? (
              <tr><td colSpan={13}>Cargando...</td></tr>
            ) : paginatedMaquinas.length === 0 ? (
              <tr>
                <td colSpan={13}>
                  {hayFiltrosActivos
                    ? 'No hay máquinas con los filtros aplicados'
                    : 'No hay máquinas registradas'}
                </td>
              </tr>
            ) : (
              paginatedMaquinas.map((maquina) => (
                <tr key={maquina.idmaquina_11}>
                  <td><strong>{maquina.numinterno_11}</strong></td>
                  <td><strong>{maquina.ppu_11}</strong></td>
                  <td>{maquina.descripcion_11}</td>
                  <td>{maquina.fabricante_11 || '—'}</td>
                  <td>{maquina.modelo_11 || '—'}</td>
                  <td>{maquina.anofabricacion_11 ?? '—'}</td>
                  <td>{maquina.tipo_11 || '—'}</td>
                  <td>{maquina.carroceria_11 || '—'}</td>
                  <td>{maquina.generacion_nombre || '—'}</td>
                  <td>{maquina.tipo_embrague_nombre || '—'}</td>
                  <td>{maquina.nombre_empresa || '—'}</td>
                  <td>
                    <span className={`badge ${maquina.estado_11 ? 'badge-success' : 'badge-danger'}`}>
                      {maquina.estado_11 ? 'Activa' : 'Inactiva'}
                    </span>
                  </td>
                  <td className="actions">
                    <button
                      type="button"
                      className="btn-edit"
                      onClick={() => setFichaId(maquina.idmaquina_11)}
                      title="Ver ficha"
                      aria-label={`Ver ficha de la máquina ${maquina.numinterno_11}`}
                      aria-haspopup="dialog"
                    >
                      📄
                    </button>
                    <button
                      type="button"
                      className="btn-edit"
                      onClick={() => handleEdit(maquina)}
                      title="Editar"
                      aria-label={`Editar máquina ${maquina.numinterno_11}`}
                    >
                      ✏️
                    </button>
                    <button
                      type="button"
                      className="btn-delete"
                      onClick={() => handleDelete(maquina.idmaquina_11)}
                      title="Eliminar"
                      aria-label={`Eliminar máquina ${maquina.numinterno_11}`}
                    >
                      🗑️
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {processedMaquinas.length > 0 && (
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={processedMaquinas.length}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
        />
      )}
      </>
      )}
    </div>
  );
};

export default MaquinaView;
