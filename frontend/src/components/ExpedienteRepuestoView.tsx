import React, { useEffect, useMemo, useState } from 'react';
import './BodegaView.css';
import Pagination from './shared/Pagination';
import SearchableSelect from './shared/SearchableSelect';
import { showConfirm, showDeleteConfirm, showError, showSuccess } from '../utils/swal';
import { apiFetch, apiUrl } from '../lib/apiClient';
import { filtrarResponsablesActivos } from '../utils/responsablesEntrega';
import { changeKeepingCaret } from '../hooks/useCaretTransform';
import FichaExpedientePreview from './FichaExpedientePreview';

type Estado =
  | 'MAQUINA_A_BODEGA'
  | 'BODEGA_A_PROVEEDOR'
  | 'PROVEEDOR_A_BODEGA'
  | 'BODEGA_A_MAQUINA';

const ESTADOS: { value: Estado; label: string }[] = [
  { value: 'MAQUINA_A_BODEGA', label: 'Máquina → Bodega' },
  { value: 'BODEGA_A_PROVEEDOR', label: 'Bodega → Proveedor' },
  { value: 'PROVEEDOR_A_BODEGA', label: 'Proveedor → Bodega (disponible)' },
  { value: 'BODEGA_A_MAQUINA', label: 'Bodega → Máquina' },
];

const SIGUIENTE: Record<Estado, Estado | null> = {
  MAQUINA_A_BODEGA: 'BODEGA_A_PROVEEDOR',
  BODEGA_A_PROVEEDOR: 'PROVEEDOR_A_BODEGA',
  PROVEEDOR_A_BODEGA: null,
  BODEGA_A_MAQUINA: null,
};

function labelEstado(v: string) {
  return ESTADOS.find((e) => e.value === v)?.label || v;
}

function textoEstado(estado: string, disponible?: number | null) {
  if (estado === 'PROVEEDOR_A_BODEGA' && disponible != null && Number(disponible) <= 0) {
    return 'Instalado';
  }
  return labelEstado(estado);
}

interface Expediente {
  idexpediente_86: number;
  folio_86?: string;
  folio_tarjeta_86?: string | null;
  estado_86: Estado;
  idmaquina_86: number;
  idtecnico_86: number;
  idresponsable_86: number;
  idrepuestodanado_86: number;
  cantidad_86?: number;
  observacion_86?: string | null;
  fecha_recepcion_86: string;
  hora_86: string;
  idproveedor_86?: number | null;
  fecha_entrega_proveedor_86?: string | null;
  fecha_vuelta_86?: string | null;
  valor_reparacion_86?: number | null;
  fecha_instalacion_86?: string | null;
  idtecnico_instalacion_86?: number | null;
  idmaquina_instalacion_86?: number | null;
  motivo_86?: string | null;
  observacion_instalacion_86?: string | null;
  origen_alta_86?: 'CICLO' | 'STOCK_PREVIO';
  maquina_numinterno?: string;
  maquina_ppu?: string;
  tecnico_nombre?: string;
  responsable_nombre?: string;
  repuesto_codigo?: string;
  repuesto_nombre?: string;
  repuesto_marca?: string | null;
  proveedor_nombre?: string;
  dias_en_proveedor?: number | null;
  cantidad_instalada_108?: number;
  cantidad_disponible_108?: number | null;
}

interface Instalacion {
  idinstalacion_108: number;
  fecha_108: string;
  cantidad_108: number;
  maquina_numinterno?: string;
  maquina_ppu?: string;
  tecnico_nombre?: string;
  observacion_108?: string | null;
}

interface Historial {
  idhistorial_87: number;
  estado_anterior_87?: string | null;
  estado_nuevo_87: string;
  creado_en: string;
}

interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  expediente_abierto?: {
    idexpediente_86: number;
    folio_86: string;
  };
}

const API_URL = apiUrl('/expedientes-repuesto');
const hoyISO = () => new Date().toISOString().slice(0, 10);
const horaNow = () => new Date().toTimeString().slice(0, 5);
const fechaISO = (v?: string | null) => (v ? String(v).slice(0, 10) : '');
const formatCLP = (n?: number | null) =>
  n == null || Number.isNaN(Number(n))
    ? '—'
    : Number(n).toLocaleString('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });

/** En pantalla 60.000; en BD / API el entero 60000 (igual que el km). */
const parsePesos = (raw: string) => {
  const digits = String(raw).replace(/\D/g, '');
  if (!digits) return null;
  const n = Number(digits);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const formatMiles = (value: string | number | null | undefined) => {
  const n = typeof value === 'number' ? value : parsePesos(String(value ?? ''));
  if (n == null) return '';
  return n.toLocaleString('es-CL', { maximumFractionDigits: 0 });
};

/** En grilla: 366 TDT41. Si no hay patente, solo el interno. */
function etiquetaMaquinaGrilla(numinterno?: string | null, ppu?: string | null): string {
  const n = String(numinterno || '').trim();
  const p = String(ppu || '').trim();
  if (n && p) return `${n} ${p}`;
  return n || p || '—';
}

const ExpedienteRepuestoView: React.FC = () => {
  const formRef = React.useRef<HTMLFormElement>(null);
  const enviandoRef = React.useRef(false);
  const [registros, setRegistros] = useState<Expediente[]>([]);
  const [maquinas, setMaquinas] = useState<Array<{
    idmaquina_11: number;
    numinterno_11?: string;
    descripcion_11?: string;
    estado_11?: boolean;
  }>>([]);
  const [tecnicos, setTecnicos] = useState<Array<{
    id_tecnico_21: number;
    nombres_21: string;
    a_paterno_21?: string;
    a_materno_21?: string;
    estado_21?: boolean;
  }>>([]);
  const [responsables, setResponsables] = useState<Array<{
    idresponsableentrega_08: number;
    nombreresponsableentrega_08: string;
    apaternoresponsableentrega_08?: string;
    amaternoresponsableentrega_08?: string;
  }>>([]);
  const [proveedores, setProveedores] = useState<Array<{
    idproveedor_58: number;
    nombre_58: string;
    activo_58: boolean;
  }>>([]);
  const [repuestos, setRepuestos] = useState<Array<{
    idrepuestodanado_57: number;
    codigo_57?: string | null;
    nombre_57: string;
    activo_57: boolean;
  }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [historial, setHistorial] = useState<Historial[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('');
  const [filtroMarca, setFiltroMarca] = useState('');
  const [filtroRepuesto, setFiltroRepuesto] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  const [idMaquina, setIdMaquina] = useState('');
  const [idTecnico, setIdTecnico] = useState('');
  const [idResponsable, setIdResponsable] = useState('');
  const [idRepuesto, setIdRepuesto] = useState('');
  const [cantidad, setCantidad] = useState('1');
  const [fechaRecepcion, setFechaRecepcion] = useState(hoyISO());
  const [hora, setHora] = useState(horaNow());
  const [observacion, setObservacion] = useState('');
  const [folioTarjeta, setFolioTarjeta] = useState('');
  const [estado, setEstado] = useState<Estado>('MAQUINA_A_BODEGA');
  const [estadoGuardado, setEstadoGuardado] = useState<Estado>('MAQUINA_A_BODEGA');
  const [idProveedor, setIdProveedor] = useState('');
  const [fechaEntrega, setFechaEntrega] = useState('');
  const [fechaVuelta, setFechaVuelta] = useState('');
  const [valorReparacion, setValorReparacion] = useState('');
  const [fechaInstalacion, setFechaInstalacion] = useState('');
  const [idTecnicoInst, setIdTecnicoInst] = useState('');
  const [idMaquinaInst, setIdMaquinaInst] = useState('');
  const [motivo, setMotivo] = useState('');
  const [obsInst, setObsInst] = useState('');
  const [origenAlta, setOrigenAlta] = useState<'CICLO' | 'STOCK_PREVIO'>('CICLO');
  const [instalarAhora, setInstalarAhora] = useState(false);
  const [disponible, setDisponible] = useState(0);
  const [instalaciones, setInstalaciones] = useState<Instalacion[]>([]);
  const [instFecha, setInstFecha] = useState(hoyISO());
  const [instTec, setInstTec] = useState('');
  const [instMaq, setInstMaq] = useState('');
  const [instCant, setInstCant] = useState('1');
  const [instObs, setInstObs] = useState('');
  const [showFicha, setShowFicha] = useState(false);
  const cerrarFicha = React.useCallback(() => setShowFicha(false), []);

  const origenCongelado = Boolean(editingId && estadoGuardado !== 'MAQUINA_A_BODEGA');
  const expedienteCerrado = Boolean(editingId && estadoGuardado === 'BODEGA_A_MAQUINA');

  const maquinaOptions = useMemo(
    () =>
      maquinas
        .filter((m) => m.estado_11 !== false)
        .map((m) => ({
          value: String(m.idmaquina_11),
          label: `${m.numinterno_11 || m.idmaquina_11} ${m.descripcion_11 ? `(${m.descripcion_11})` : ''}`.trim(),
        }))
        .sort((a, b) => a.label.localeCompare(b.label, 'es')),
    [maquinas]
  );
  const tecnicoOptions = useMemo(
    () =>
      tecnicos
        .filter((t) => t.estado_21 !== false)
        .map((t) => ({
          value: String(t.id_tecnico_21),
          label: `${t.nombres_21} ${t.a_paterno_21 || ''} ${t.a_materno_21 || ''}`.trim(),
        }))
        .sort((a, b) => a.label.localeCompare(b.label, 'es')),
    [tecnicos]
  );
  const responsableOptions = useMemo(
    () =>
      responsables
        .map((r) => ({
          value: String(r.idresponsableentrega_08),
          label: `${r.nombreresponsableentrega_08} ${r.apaternoresponsableentrega_08 || ''}`.trim(),
        }))
        .sort((a, b) => a.label.localeCompare(b.label, 'es')),
    [responsables]
  );
  const repuestoOptions = useMemo(
    () =>
      repuestos
        .filter((r) => r.activo_57 !== false)
        .map((r) => ({
          value: String(r.idrepuestodanado_57),
          label: `${r.codigo_57 || ''} — ${r.nombre_57}`.replace(/^ — /, ''),
        }))
        .sort((a, b) => a.label.localeCompare(b.label, 'es')),
    [repuestos]
  );
  const proveedorOptions = useMemo(
    () =>
      proveedores
        .filter((p) => p.activo_58 !== false)
        .map((p) => ({ value: String(p.idproveedor_58), label: p.nombre_58 }))
        .sort((a, b) => a.label.localeCompare(b.label, 'es')),
    [proveedores]
  );

  const fetchAll = async () => {
    try {
      setLoading(true);
      setError('');
      const [rExp, rMaq, rTec, rResp, rProv, rRep] = await Promise.all([
        apiFetch(API_URL),
        apiFetch(apiUrl('/maquinas')),
        apiFetch(apiUrl('/tecnicos')),
        apiFetch(apiUrl('/responsables-entrega?activo=1')),
        apiFetch(apiUrl('/proveedores')),
        apiFetch(apiUrl('/repuestos-danados')),
      ]);
      const [dExp, dMaq, dTec, dResp, dProv, dRep] = await Promise.all([
        rExp.json(), rMaq.json(), rTec.json(), rResp.json(), rProv.json(), rRep.json(),
      ]);
      if (dExp.success && Array.isArray(dExp.data)) setRegistros(dExp.data);
      else setError(dExp.error || 'Error al cargar expedientes');
      if (dMaq.success && Array.isArray(dMaq.data)) setMaquinas(dMaq.data);
      if (dTec.success && Array.isArray(dTec.data)) setTecnicos(dTec.data);
      if (dResp.success && Array.isArray(dResp.data)) setResponsables(filtrarResponsablesActivos(dResp.data));
      if (dProv.success && Array.isArray(dProv.data)) setProveedores(dProv.data);
      if (dRep.success && Array.isArray(dRep.data)) setRepuestos(dRep.data);
    } catch {
      setError('Error de conexión con el servidor');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const marcaDe = (r: Expediente) => String(r.repuesto_marca || '').trim();
  const coincideMarca = (r: Expediente) => {
    const marca = marcaDe(r);
    if (filtroMarca === '__sin__') return !marca;
    if (filtroMarca) return marca === filtroMarca;
    return true;
  };

  const marcasFiltro = useMemo(() => {
    const set = new Set<string>();
    registros.forEach((r) => {
      const marca = marcaDe(r);
      if (marca) set.add(marca);
    });
    return [...set].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
  }, [registros]);

  const repuestosFiltro = useMemo(() => {
    const map = new Map<number, { id: number; etiqueta: string; cantidad: number }>();
    registros.forEach((r) => {
      if (filtroEstado && r.estado_86 !== filtroEstado) return;
      if (!coincideMarca(r)) return;
      const id = Number(r.idrepuestodanado_86);
      if (!id) return;
      const codigo = String(r.repuesto_codigo || '').trim();
      const nombre = String(r.repuesto_nombre || '').trim();
      const etiqueta = [codigo, nombre].filter(Boolean).join(' — ') || `Repuesto ${id}`;
      const prev = map.get(id);
      if (prev) prev.cantidad += 1;
      else map.set(id, { id, etiqueta, cantidad: 1 });
    });
    return [...map.values()].sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, 'es', { sensitivity: 'base' }));
  }, [registros, filtroEstado, filtroMarca]);

  useEffect(() => {
    if (!filtroRepuesto) return;
    if (!repuestosFiltro.some((rep) => String(rep.id) === filtroRepuesto)) {
      setFiltroRepuesto('');
    }
  }, [filtroRepuesto, repuestosFiltro]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return registros.filter((r) => {
      if (filtroEstado && r.estado_86 !== filtroEstado) return false;
      if (!coincideMarca(r)) return false;
      if (filtroRepuesto && String(r.idrepuestodanado_86) !== filtroRepuesto) return false;
      if (!q) return true;
      return (
        String(r.folio_86 || '').toLowerCase().includes(q) ||
        String(r.folio_tarjeta_86 || '').toLowerCase().includes(q) ||
        (r.maquina_numinterno || '').toLowerCase().includes(q) ||
        (r.maquina_ppu || '').toLowerCase().includes(q) ||
        (r.tecnico_nombre || '').toLowerCase().includes(q) ||
        (r.responsable_nombre || '').toLowerCase().includes(q) ||
        (r.repuesto_nombre || '').toLowerCase().includes(q) ||
        (r.repuesto_codigo || '').toLowerCase().includes(q) ||
        marcaDe(r).toLowerCase().includes(q) ||
        (r.proveedor_nombre || '').toLowerCase().includes(q)
      );
    });
  }, [registros, searchTerm, filtroEstado, filtroMarca, filtroRepuesto]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / itemsPerPage));
  const pageItems = filtered.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  const resetForm = () => {
    setEditingId(null);
    setHistorial([]);
    setIdMaquina('');
    setIdTecnico('');
    setIdResponsable('');
    setIdRepuesto('');
    setCantidad('1');
    setFechaRecepcion(hoyISO());
    setHora(horaNow());
    setObservacion('');
    setFolioTarjeta('');
    setEstado('MAQUINA_A_BODEGA');
    setEstadoGuardado('MAQUINA_A_BODEGA');
    setIdProveedor('');
    setFechaEntrega('');
    setFechaVuelta('');
    setValorReparacion('');
    setFechaInstalacion('');
    setIdTecnicoInst('');
    setIdMaquinaInst('');
    setMotivo('');
    setObsInst('');
    setOrigenAlta('CICLO');
    setInstalarAhora(false);
    setDisponible(0);
    setInstalaciones([]);
    setInstFecha(hoyISO());
    setInstTec('');
    setInstMaq('');
    setInstCant('1');
    setInstObs('');
    setShowForm(false);
  };

  const fillForm = (e: Expediente, hist: Historial[] = [], inst: Instalacion[] = []) => {
    setEditingId(e.idexpediente_86);
    setHistorial(hist);
    setIdMaquina(String(e.idmaquina_86));
    setIdTecnico(String(e.idtecnico_86));
    setIdResponsable(String(e.idresponsable_86));
    setIdRepuesto(String(e.idrepuestodanado_86));
    setCantidad(String(e.cantidad_86 && e.cantidad_86 > 0 ? e.cantidad_86 : 1));
    setFechaRecepcion(fechaISO(e.fecha_recepcion_86));
    setHora(String(e.hora_86 || '').slice(0, 5));
    setObservacion(e.observacion_86 || '');
    setFolioTarjeta(e.folio_tarjeta_86 || '');
    setEstado(e.estado_86);
    setEstadoGuardado(e.estado_86);
    setIdProveedor(e.idproveedor_86 ? String(e.idproveedor_86) : '');
    setFechaEntrega(fechaISO(e.fecha_entrega_proveedor_86));
    setFechaVuelta(fechaISO(e.fecha_vuelta_86));
    setValorReparacion(
      e.valor_reparacion_86 == null
        ? ''
        : formatMiles(Math.round(Number(e.valor_reparacion_86) / (e.cantidad_86 && e.cantidad_86 > 0 ? e.cantidad_86 : 1)))
    );
    setFechaInstalacion(fechaISO(e.fecha_instalacion_86));
    setIdTecnicoInst(e.idtecnico_instalacion_86 ? String(e.idtecnico_instalacion_86) : '');
    setIdMaquinaInst(e.idmaquina_instalacion_86 ? String(e.idmaquina_instalacion_86) : '');
    setMotivo(e.motivo_86 || '');
    setObsInst(e.observacion_instalacion_86 || '');
    setOrigenAlta(e.origen_alta_86 === 'STOCK_PREVIO' ? 'STOCK_PREVIO' : 'CICLO');
    setDisponible(
      e.estado_86 === 'PROVEEDOR_A_BODEGA'
        ? Number(e.cantidad_disponible_108 ?? e.cantidad_86 ?? 0)
        : 0
    );
    setInstalaciones(inst);
    setInstFecha(hoyISO());
    setInstTec('');
    setInstMaq('');
    setInstCant('1');
    setInstObs('');
    setShowForm(true);
  };

  const startEdit = async (id: number) => {
    try {
      const res = await apiFetch(`${API_URL}/${id}`);
      const data: ApiResponse<{ expediente: Expediente; historial: Historial[]; instalaciones?: Instalacion[] }> = await res.json();
      if (!data.success || !data.data) {
        await showError('Error', data.error || 'No se pudo cargar');
        return;
      }
      fillForm(data.data.expediente, data.data.historial, data.data.instalaciones || []);
    } catch {
      await showError('Error', 'Error de conexión');
    }
  };

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (enviandoRef.current) return;
    enviandoRef.current = true;
    try {
    if (expedienteCerrado) {
      await showError(
        'Expediente cerrado',
        'Ya está en Bodega → Máquina. No se modifica; un daño nuevo es otro folio.'
      );
      return;
    }
    if (!idMaquina || !idTecnico || !idResponsable || !idRepuesto) {
      await showError('Validación', 'Complete máquina, técnico, responsable y tipo de repuesto');
      return;
    }
    const qty = Number(cantidad);
    if (!Number.isInteger(qty) || qty < 1) {
      await showError('Validación', 'La cantidad debe ser un entero de 1 o más');
      return;
    }
    if (!editingId && origenAlta !== 'STOCK_PREVIO' && !folioTarjeta.trim()) {
      await showError('Validación', 'Escriba el número impreso en la tarjeta, por ejemplo 234107');
      return;
    }
    const esStock = origenAlta === 'STOCK_PREVIO';
    const idxForm = ESTADOS.findIndex((e) => e.value === estado);
    if ((idxForm >= 2 || esStock) && parsePesos(valorReparacion) == null) {
      await showError('Validación', 'Indique el valor de reparación (0 si es garantía, no cobró o no se conoce)');
      return;
    }
    if (esStock && !editingId && !fechaVuelta) {
      await showError('Validación', 'Indique la fecha en que el juego quedó disponible en bodega');
      return;
    }
    const guardarEnBodega = esStock && !editingId && !instalarAhora;
    const instala = Boolean(fechaInstalacion && idTecnicoInst && idMaquinaInst);
    if (esStock && !editingId && instalarAhora && !instala) {
      await showError('Validación', 'Si ya se instaló complete fecha, técnico y máquina de instalación');
      return;
    }
    const payload: Record<string, unknown> = {
      estado_86: !editingId && esStock ? 'PROVEEDOR_A_BODEGA' : estado,
      origen_alta_86: origenAlta,
      idmaquina_86: Number(idMaquina),
      idtecnico_86: Number(idTecnico),
      idresponsable_86: Number(idResponsable),
      idrepuestodanado_86: Number(idRepuesto),
      cantidad_86: qty,
      fecha_recepcion_86: fechaRecepcion,
      hora_86: hora,
      observacion_86: observacion.trim() || (esStock ? 'STOCK PREVIO AL SISTEMA' : null),
      folio_tarjeta_86: folioTarjeta.trim() || null,
      idproveedor_86: idProveedor ? Number(idProveedor) : null,
      fecha_entrega_proveedor_86: fechaEntrega || null,
      fecha_vuelta_86: fechaVuelta || null,
      valor_reparacion_86: parsePesos(valorReparacion),
      fecha_instalacion_86: guardarEnBodega ? null : (fechaInstalacion || null),
      idtecnico_instalacion_86: guardarEnBodega ? null : (idTecnicoInst ? Number(idTecnicoInst) : null),
      idmaquina_instalacion_86: guardarEnBodega ? null : (idMaquinaInst ? Number(idMaquinaInst) : null),
      motivo_86: (motivo.trim() || (esStock ? 'STOCK PREVIO AL SISTEMA' : '')) || null,
      observacion_instalacion_86: guardarEnBodega ? null : (obsInst.trim() || null),
    };
    try {
      const res = await apiFetch(editingId ? `${API_URL}/${editingId}` : API_URL, {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data: ApiResponse = await res.json();
      if (!data.success) {
        const abierto = data.expediente_abierto;
        if (abierto?.idexpediente_86) {
          const folio = abierto.folio_86 || 'el expediente';
          const abrir = await showConfirm(
            'Viaje ya abierto',
            data.error || 'Ya hay un viaje abierto de este repuesto en esa máquina.',
            `Abrir ${folio}`,
            'Volver'
          );
          if (abrir) await startEdit(abierto.idexpediente_86);
          return;
        }
        await showError('Error', data.error || 'No se pudo guardar');
        return;
      }
      await showSuccess('Listo', editingId ? 'Expediente actualizado' : 'Expediente creado');
      resetForm();
      fetchAll();
    } catch {
      await showError('Error', 'Error de conexión');
    }
    } finally {
      enviandoRef.current = false;
    }
  };

  const handleInstalar = async () => {
    if (!editingId) return;
    const qty = Number(instCant);
    if (!instMaq || !instTec || !instFecha) {
      await showError('Validación', 'Indique máquina, técnico y fecha de la instalación');
      return;
    }
    if (!Number.isInteger(qty) || qty < 1 || qty > disponible) {
      await showError('Validación', `La cantidad debe ser un entero entre 1 y ${disponible}`);
      return;
    }
    try {
      const res = await apiFetch(`${API_URL}/${editingId}/instalaciones`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idmaquina_108: Number(instMaq),
          idtecnico_108: Number(instTec),
          fecha_108: instFecha,
          cantidad_108: qty,
          observacion_108: instObs.trim() || null,
        }),
      });
      const data: ApiResponse = await res.json();
      if (!data.success) {
        await showError('Error', data.error || 'No se pudo instalar');
        return;
      }
      await showSuccess('Listo', 'Instalación registrada');
      await startEdit(editingId);
      fetchAll();
    } catch {
      await showError('Error', 'Error de conexión');
    }
  };

  const handleDelete = async (id: number) => {
    const ok = await showDeleteConfirm(
      'este expediente (dañado aún en bodega, o stock previo aún no instalado)'
    );
    if (!ok) return;
    try {
      const res = await apiFetch(`${API_URL}/${id}`, { method: 'DELETE' });
      const data: ApiResponse = await res.json();
      if (!data.success) {
        await showError('Error', data.error || 'No se pudo eliminar');
        return;
      }
      await showSuccess('Listo', 'Expediente eliminado');
      fetchAll();
    } catch {
      await showError('Error', 'Error de conexión');
    }
  };

  const idx = ESTADOS.findIndex((e) => e.value === estado);
  const idxGuardado = ESTADOS.findIndex((e) => e.value === estadoGuardado);
  const opcionesEstado = ESTADOS.filter((_, i) => i <= idxGuardado + (SIGUIENTE[estadoGuardado] ? 1 : 0));
  const esStock = origenAlta === 'STOCK_PREVIO';
  const mostrarProveedor = idx >= 1 && !esStock;
  const mostrarVuelta = idx >= 2 || esStock;
  const mostrarInstalacion = idx >= 3 || (!editingId && esStock && instalarAhora);
  const freezeProv = Boolean(editingId) && idxGuardado >= 1;
  const freezeVuelta = Boolean(editingId) && idxGuardado >= 2;
  const freezeValor = Boolean(editingId) && idxGuardado >= 3;
  const freezeInst = Boolean(editingId) && idxGuardado >= 3;
  const instalaRequerida = (idx >= 3 || instalarAhora) && !freezeInst;
  const freezeCantidad = Boolean(editingId) && !(
    estadoGuardado === 'MAQUINA_A_BODEGA'
    || (esStock && estadoGuardado === 'PROVEEDOR_A_BODEGA')
  );
  const qtyVista = Number(cantidad);
  const unitarioVista = parsePesos(valorReparacion);
  const totalVista =
    unitarioVista != null && Number.isInteger(qtyVista) && qtyVista >= 1
      ? unitarioVista * qtyVista
      : null;

  const startStockPrevio = () => {
    resetForm();
    setOrigenAlta('STOCK_PREVIO');
    setEstado('PROVEEDOR_A_BODEGA');
    setEstadoGuardado('PROVEEDOR_A_BODEGA');
    setFechaVuelta(hoyISO());
    setValorReparacion('0');
    setMotivo('STOCK PREVIO AL SISTEMA');
    setObservacion('STOCK PREVIO AL SISTEMA');
    setShowForm(true);
  };

  return (
    <div className="bodega-view">
      <div className="view-header">
        <h2>Tablero de expedientes</h2>
        <div className="view-header-actions">
          <button
            type="button"
            className="btn-secondary"
            disabled={!editingId}
            onClick={() => setShowFicha(true)}
            title={editingId ? 'Vista previa de la ficha guardada' : 'Abra un expediente para ver su ficha'}
            aria-haspopup="dialog"
          >
            📄 Ficha
          </button>
          <button type="button" className="btn-primary" onClick={() => { resetForm(); setShowForm(true); }}>
            + Nuevo dañado
          </button>
          <button type="button" className="btn-secondary" onClick={startStockPrevio}>
            + Stock reparado
          </button>
          <button
            type="button"
            className="btn-success"
            disabled={!showForm || expedienteCerrado}
            onClick={() => formRef.current?.requestSubmit()}
            title={expedienteCerrado ? 'Expediente cerrado: solo lectura' : undefined}
          >
            Guardar
          </button>
          <button type="button" className="btn-secondary" onClick={resetForm}>Salir</button>
        </div>
      </div>

      {showFicha && editingId && (
        <FichaExpedientePreview idExpediente={editingId} onClose={cerrarFicha} />
      )}

      {error && (
        <div style={{ padding: '1rem', marginBottom: '1rem', background: '#FEE2E2', color: '#991B1B', borderRadius: 8 }}>
          {error}
        </div>
      )}

      {showForm && (
        <div className="form-container">
          <h3>
            {editingId
              ? `Expediente ${registros.find((r) => r.idexpediente_86 === editingId)?.folio_86 || ''}`
              : esStock
                ? 'Alta stock reparado (antes del sistema)'
                : 'Nuevo expediente (Máquina → Bodega)'}
          </h3>
          <p style={{ marginTop: 0, color: '#6b7280', fontSize: 14 }}>
            {esStock
              ? 'Es otro juego. Queda disponible en bodega. Si ya se montó, marque la casilla y elija la máquina, aunque no sea la de referencia.'
              : 'La reparación termina cuando el repuesto queda disponible. Instalarlo es otro paso y puede ser en otra máquina, incluso el mismo día.'}
          </p>
          {expedienteCerrado && (
            <div
              role="status"
              style={{
                padding: '0.75rem 1rem',
                marginBottom: '1rem',
                background: '#FEF3C7',
                color: '#92400E',
                borderRadius: 8,
                fontSize: 14,
              }}
            >
              Viaje cerrado en Bodega → Máquina. Solo lectura: no se puede repetir este estado en el mismo folio.
              Si el repuesto vuelve a dañarse, cree un expediente nuevo.
            </div>
          )}
          <form ref={formRef} onSubmit={handleSubmit}>
            {editingId && (
              <div className="form-group" style={{ maxWidth: 360 }}>
                <label htmlFor="exp-estado">Estado</label>
                <select
                  id="exp-estado"
                  className="form-input"
                  value={estado}
                  disabled={expedienteCerrado}
                  onChange={(e) => {
                    const next = e.target.value as Estado;
                    setEstado(next);
                  }}
                >
                  {opcionesEstado.map((e) => (
                    <option key={e.value} value={e.value}>
                      {e.value === estadoGuardado ? textoEstado(e.value, disponible) : e.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="form-group" style={{ maxWidth: 280 }}>
              <label htmlFor="exp-folio-tarjeta">
                Folio tarjeta{!editingId && !esStock ? ' *' : ''}
              </label>
              <input
                id="exp-folio-tarjeta"
                className="form-input"
                type="text"
                value={folioTarjeta}
                onChange={(e) => setFolioTarjeta(e.target.value)}
                placeholder="234107"
                maxLength={20}
                required={!editingId && !esStock}
                disabled={expedienteCerrado}
                aria-describedby="exp-folio-tarjeta-ayuda"
              />
              <small id="exp-folio-tarjeta-ayuda" className="form-help-text">
                El número impreso en la tarjeta. El folio EXP lo genera el sistema.
              </small>
            </div>

            <div className="form-row form-row-3">
              <div className="form-group">
                <label htmlFor="exp-maq">{esStock ? 'Máquina de referencia *' : 'Máquina *'}</label>
                <SearchableSelect
                  id="exp-maq"
                  value={idMaquina}
                  onChange={(v) => setIdMaquina(v)}
                  options={maquinaOptions}
                  placeholder="Buscar máquina..."
                  required
                  disabled={origenCongelado}
                  aria-label={esStock ? 'Máquina de referencia en bodega' : 'Máquina de origen'}
                />
                {esStock && (
                  <small className="form-help-text">
                    Taller o máquina a la que se asocia el juego. No significa que ya se montó.
                  </small>
                )}
              </div>
              <div className="form-group">
                <label htmlFor="exp-tec">{esStock ? 'Técnico de referencia *' : 'Técnico *'}</label>
                <SearchableSelect
                  id="exp-tec"
                  value={idTecnico}
                  onChange={(v) => {
                    setIdTecnico(v);
                    if (esStock && instalarAhora && !idTecnicoInst) setIdTecnicoInst(v);
                  }}
                  options={tecnicoOptions}
                  placeholder="Buscar técnico..."
                  required
                  disabled={origenCongelado}
                  aria-label={esStock ? 'Técnico de referencia' : 'Técnico de origen'}
                />
              </div>
              <div className="form-group">
                <label htmlFor="exp-resp">Responsable bodega *</label>
                <SearchableSelect
                  id="exp-resp"
                  value={idResponsable}
                  onChange={setIdResponsable}
                  options={responsableOptions}
                  placeholder="Buscar responsable..."
                  required
                  disabled={origenCongelado}
                  aria-label="Responsable de entrega"
                />
              </div>
            </div>

            <div className="form-row form-row-4">
              <div className="form-group">
                <label htmlFor="exp-rep">Tipo de repuesto *</label>
                <SearchableSelect
                  id="exp-rep"
                  value={idRepuesto}
                  onChange={setIdRepuesto}
                  options={repuestoOptions}
                  placeholder="Buscar repuesto..."
                  required
                  disabled={origenCongelado}
                  aria-label="Tipo de repuesto"
                />
              </div>
              <div className="form-group">
                <label htmlFor="exp-cant">Cantidad *</label>
                <input
                  id="exp-cant"
                  className="form-input"
                  type="number"
                  min={1}
                  step={1}
                  inputMode="numeric"
                  value={cantidad}
                  onChange={(e) => setCantidad(e.target.value)}
                  required
                  disabled={freezeCantidad}
                  aria-describedby="exp-cant-help"
                  aria-label="Cantidad de unidades"
                />
                <small id="exp-cant-help" style={{ color: '#6b7280' }}>
                  Unidades del mismo tipo en este viaje. Si se separan, otro folio.
                </small>
              </div>
              <div className="form-group">
                <label htmlFor="exp-fecha">{esStock ? 'Fecha de registro *' : 'Fecha recepción *'}</label>
                <input id="exp-fecha" className="form-input" type="date" value={fechaRecepcion} onChange={(e) => setFechaRecepcion(e.target.value)} required disabled={origenCongelado} />
              </div>
              <div className="form-group">
                <label htmlFor="exp-hora">Hora *</label>
                <input id="exp-hora" className="form-input" type="time" value={hora} onChange={(e) => setHora(e.target.value)} required disabled={origenCongelado} />
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="exp-obs">Observación</label>
              <textarea id="exp-obs" className="form-input" rows={2} value={observacion} onChange={(e) => changeKeepingCaret(e, setObservacion)} />
            </div>

            {mostrarProveedor && (
              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="exp-prov">Proveedor / taller *</label>
                  <SearchableSelect
                    id="exp-prov"
                    value={idProveedor}
                    onChange={setIdProveedor}
                    options={proveedorOptions}
                    placeholder="Buscar proveedor..."
                    required={!freezeProv}
                    disabled={freezeProv}
                    aria-label="Proveedor"
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="exp-fent">Fecha entrega *</label>
                  <input id="exp-fent" className="form-input" type="date" value={fechaEntrega} onChange={(e) => setFechaEntrega(e.target.value)} required={!freezeProv} disabled={freezeProv} />
                </div>
              </div>
            )}

            {mostrarVuelta && (
              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="exp-fvu">{esStock ? 'Fecha disponible en bodega *' : 'Fecha de vuelta *'}</label>
                  <input id="exp-fvu" className="form-input" type="date" value={fechaVuelta} onChange={(e) => setFechaVuelta(e.target.value)} required={!freezeVuelta} disabled={freezeVuelta} />
                </div>
                <div className="form-group">
                  <label htmlFor="exp-valor">Valor unitario (CLP) *</label>
                  <input
                    id="exp-valor"
                    className="form-input"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={valorReparacion}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw.trim() === '') {
                        setValorReparacion('');
                        return;
                      }
                      setValorReparacion(formatMiles(raw));
                    }}
                    required={!freezeValor}
                    disabled={freezeValor}
                    aria-describedby="exp-valor-help"
                    aria-label="Valor unitario de reparación en pesos chilenos"
                  />
                  <small id="exp-valor-help" style={{ color: '#6b7280' }}>
                    Precio de una unidad. 0 si es garantía, no cobró o no se conoce.
                    {totalVista != null && (
                      <> Total del expediente: {formatCLP(totalVista)}</>
                    )}
                  </small>
                </div>
              </div>
            )}

            {!editingId && esStock && (
              <div className="checkbox-group" style={{ margin: '12px 0 4px' }}>
                <label htmlFor="exp-instalar-ahora">
                  <input
                    id="exp-instalar-ahora"
                    type="checkbox"
                    checked={instalarAhora}
                    onChange={(e) => {
                      const on = e.target.checked;
                      setInstalarAhora(on);
                      if (on) {
                        if (!idTecnicoInst) setIdTecnicoInst(idTecnico);
                      } else {
                        setFechaInstalacion('');
                        setIdTecnicoInst('');
                        setIdMaquinaInst('');
                        setObsInst('');
                      }
                    }}
                    aria-describedby="exp-instalar-ahora-help"
                  />
                  Ya se instaló en una máquina
                </label>
                <small className="form-help-text" id="exp-instalar-ahora-help">
                  Monta todas las unidades de esta alta. Elija la máquina: puede ser otra, no la de referencia.
                  Si no marca la casilla, el juego queda disponible y se instala después.
                </small>
              </div>
            )}

            {editingId && estadoGuardado === 'PROVEEDOR_A_BODEGA' && (
              <div style={{ marginTop: 16, paddingTop: 12, borderTop: '1px solid #e5e7eb' }}>
                <h4 style={{ margin: '0 0 8px' }}>
                  {disponible > 0 ? 'Instalar desde este disponible' : 'Este folio ya no tiene stock'}
                </h4>
                <p style={{ marginTop: 0, color: '#6b7280', fontSize: 14 }}>
                  {disponible > 0
                    ? `Quedan ${disponible} unidad(es). La máquina de destino puede ser cualquiera. El folio no cambia de estado.`
                    : 'Esta unidad ya se montó. No queda stock en este folio. El repuesto que salió al proveedor es otro folio: Nuevo dañado, y se deja en Bodega → Proveedor hasta que vuelva.'}
                </p>
                {instalaciones.length > 0 && (
                  <ul style={{ margin: '0 0 12px', paddingLeft: 18, color: '#334155' }}>
                    {instalaciones.map((inst) => (
                      <li key={inst.idinstalacion_108}>
                        {fechaISO(inst.fecha_108)} — {inst.cantidad_108} en{' '}
                        {etiquetaMaquinaGrilla(inst.maquina_numinterno, inst.maquina_ppu)}
                        {inst.tecnico_nombre ? ` · ${inst.tecnico_nombre}` : ''}
                      </li>
                    ))}
                  </ul>
                )}
                {disponible > 0 && (
                  <>
                    <div className="form-row form-row-4">
                      <div className="form-group">
                        <label htmlFor="exp-inst-maq">Máquina de destino *</label>
                        <SearchableSelect
                          id="exp-inst-maq"
                          value={instMaq}
                          onChange={setInstMaq}
                          options={maquinaOptions}
                          placeholder="Cualquier máquina..."
                          aria-label="Máquina de destino"
                        />
                      </div>
                      <div className="form-group">
                        <label htmlFor="exp-inst-tec">Técnico *</label>
                        <SearchableSelect
                          id="exp-inst-tec"
                          value={instTec}
                          onChange={setInstTec}
                          options={tecnicoOptions}
                          placeholder="Buscar técnico..."
                          aria-label="Técnico de la instalación"
                        />
                      </div>
                      <div className="form-group">
                        <label htmlFor="exp-inst-fecha">Fecha *</label>
                        <input id="exp-inst-fecha" className="form-input" type="date" value={instFecha} onChange={(e) => setInstFecha(e.target.value)} />
                      </div>
                      <div className="form-group">
                        <label htmlFor="exp-inst-cant">Cantidad *</label>
                        <input
                          id="exp-inst-cant"
                          className="form-input"
                          type="number"
                          min={1}
                          max={disponible}
                          step={1}
                          inputMode="numeric"
                          value={instCant}
                          onChange={(e) => setInstCant(e.target.value)}
                          aria-label="Cantidad a instalar"
                        />
                      </div>
                    </div>
                    <div className="form-group">
                      <label htmlFor="exp-inst-obs">Observación</label>
                      <input id="exp-inst-obs" className="form-input" value={instObs} onChange={(e) => changeKeepingCaret(e, setInstObs)} />
                    </div>
                    <button type="button" className="btn-primary" onClick={() => { void handleInstalar(); }}>
                      Instalar
                    </button>
                  </>
                )}
              </div>
            )}

            {mostrarInstalacion && (
              <>
                <div className="form-row form-row-3">
                  <div className="form-group">
                    <label htmlFor="exp-finst">Fecha instalación {instalaRequerida ? '*' : ''}</label>
                    <input id="exp-finst" className="form-input" type="date" value={fechaInstalacion} onChange={(e) => setFechaInstalacion(e.target.value)} required={instalaRequerida} disabled={freezeInst} />
                  </div>
                  <div className="form-group">
                    <label htmlFor="exp-tecinst">Técnico instalación {instalaRequerida ? '*' : ''}</label>
                    <SearchableSelect id="exp-tecinst" value={idTecnicoInst} onChange={setIdTecnicoInst} options={tecnicoOptions} placeholder="Buscar técnico..." required={instalaRequerida} disabled={freezeInst} aria-label="Técnico instalación" />
                  </div>
                  <div className="form-group">
                    <label htmlFor="exp-maqinst">Máquina de destino {instalaRequerida ? '*' : ''}</label>
                    <SearchableSelect id="exp-maqinst" value={idMaquinaInst} onChange={setIdMaquinaInst} options={maquinaOptions} placeholder="Buscar máquina..." required={instalaRequerida} disabled={freezeInst} aria-label="Máquina instalación" />
                  </div>
                </div>
                <div className="form-row form-row-3">
                  <div className="form-group">
                    <label htmlFor="exp-mot">Motivo</label>
                    <input id="exp-mot" className="form-input" value={motivo} onChange={(e) => changeKeepingCaret(e, setMotivo)} />
                  </div>
                  <div className="form-group" style={{ gridColumn: 'span 2' }}>
                    <label htmlFor="exp-obsinst">Observación instalación</label>
                    <input id="exp-obsinst" className="form-input" value={obsInst} onChange={(e) => changeKeepingCaret(e, setObsInst)} />
                  </div>
                </div>
              </>
            )}

            {historial.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <h4 style={{ marginBottom: 8 }}>Historia de este viaje</h4>
                <ul style={{ margin: 0, paddingLeft: 18, color: '#334155' }}>
                  {historial.map((h) => (
                    <li key={h.idhistorial_87}>
                      {String(h.creado_en).slice(0, 16).replace('T', ' ')} — {h.estado_anterior_87 ? `${labelEstado(h.estado_anterior_87)} → ` : ''}
                      {labelEstado(h.estado_nuevo_87)}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="form-actions">
              {!expedienteCerrado && (
                <button type="submit" className="btn-success">{editingId ? 'Actualizar' : 'Crear'}</button>
              )}
              <button type="button" className="btn-secondary" onClick={resetForm}>
                {expedienteCerrado ? 'Cerrar' : 'Cancelar'}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="filters-row" style={{ display: 'flex', gap: 12, marginBottom: 12, flexWrap: 'wrap', alignItems: 'end' }}>
        <div className="form-group" style={{ margin: 0, minWidth: 0, flex: '1 1 180px', maxWidth: 280 }}>
          <label htmlFor="filtro-est">Estado</label>
          <select id="filtro-est" className="form-input" value={filtroEstado} onChange={(e) => { setFiltroEstado(e.target.value); setCurrentPage(1); }}>
            <option value="">Todos ({registros.length})</option>
            {ESTADOS.map((e) => (
              <option key={e.value} value={e.value}>
                {e.label} ({registros.filter((r) => r.estado_86 === e.value).length})
              </option>
            ))}
          </select>
        </div>
        <div className="form-group" style={{ margin: 0, minWidth: 0, flex: '1 1 160px', maxWidth: 240 }}>
          <label htmlFor="filtro-marca">Marca</label>
          <select
            id="filtro-marca"
            className="form-input"
            value={filtroMarca}
            onChange={(e) => { setFiltroMarca(e.target.value); setCurrentPage(1); }}
            aria-label="Filtrar expedientes por marca del repuesto"
          >
            <option value="">Todas</option>
            {marcasFiltro.map((marca) => (
              <option key={marca} value={marca}>
                {marca} ({registros.filter((r) => String(r.repuesto_marca || '').trim() === marca).length})
              </option>
            ))}
            {registros.some((r) => !String(r.repuesto_marca || '').trim()) && (
              <option value="__sin__">Sin marca</option>
            )}
          </select>
        </div>
        <div className="form-group" style={{ margin: 0, minWidth: 0, flex: '2 1 240px', maxWidth: 420 }}>
          <label htmlFor="filtro-repuesto">Repuesto</label>
          <select
            id="filtro-repuesto"
            className="form-input"
            value={filtroRepuesto}
            onChange={(e) => { setFiltroRepuesto(e.target.value); setCurrentPage(1); }}
            aria-label="Filtrar expedientes por repuesto"
          >
            <option value="">Todos</option>
            {repuestosFiltro.map((rep) => (
              <option key={rep.id} value={String(rep.id)}>
                {rep.etiqueta} ({rep.cantidad})
              </option>
            ))}
          </select>
        </div>
        <input
          type="search"
          className="form-input"
          style={{ flex: '2 1 220px', minWidth: 0 }}
          placeholder="Buscar folio, tarjeta, máquina, marca, repuesto..."
          value={searchTerm}
          onChange={(e) => { changeKeepingCaret(e, setSearchTerm); setCurrentPage(1); }}
          aria-label="Buscar expedientes"
        />
      </div>

      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Folio</th>
              <th>Tarjeta</th>
              <th>Estado</th>
              <th>Máquina</th>
              <th>Repuesto</th>
              <th>Marca</th>
              <th>Cant.</th>
              <th>Responsable</th>
              <th>Proveedor</th>
              <th>Valor</th>
              <th>Recepción</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={12}>Cargando...</td></tr>
            ) : pageItems.length === 0 ? (
              <tr><td colSpan={12}>No hay expedientes. Use Nuevo para Máquina → Bodega.</td></tr>
            ) : (
              pageItems.map((r) => (
                <tr key={r.idexpediente_86}>
                  <td>{r.folio_86}</td>
                  <td>{r.folio_tarjeta_86 || '—'}</td>
                  <td>
                    {textoEstado(
                      r.estado_86,
                      r.estado_86 === 'PROVEEDOR_A_BODEGA' && r.cantidad_disponible_108 != null
                        ? Number(r.cantidad_disponible_108)
                        : null
                    )}
                    {r.estado_86 === 'PROVEEDOR_A_BODEGA' && Number(r.cantidad_disponible_108 ?? 0) > 0 && (
                      <div style={{ fontSize: 12, color: '#6b7280' }}>Disponible en bodega</div>
                    )}
                    {r.origen_alta_86 === 'STOCK_PREVIO' && (
                      <div style={{ fontSize: 12, color: '#6b7280' }}>Stock previo</div>
                    )}
                  </td>
                  <td>{etiquetaMaquinaGrilla(r.maquina_numinterno, r.maquina_ppu)}</td>
                  <td>{r.repuesto_codigo ? `${r.repuesto_codigo} — ` : ''}{r.repuesto_nombre}</td>
                  <td>{String(r.repuesto_marca || '').trim() || '—'}</td>
                  <td>
                    {r.cantidad_86 ?? 1}
                    {r.estado_86 === 'PROVEEDOR_A_BODEGA' && Number(r.cantidad_disponible_108 ?? 0) > 0 && (
                      <div style={{ fontSize: 12, color: '#6b7280' }}>
                        Disp. {r.cantidad_disponible_108}
                      </div>
                    )}
                  </td>
                  <td>{r.responsable_nombre}</td>
                  <td>{r.proveedor_nombre || '—'}</td>
                  <td>{r.valor_reparacion_86 == null ? '—' : formatCLP(r.valor_reparacion_86)}</td>
                  <td>{fechaISO(r.fecha_recepcion_86)}</td>
                  <td className="actions">
                    <button
                      type="button"
                      className="btn-edit"
                      title={r.estado_86 === 'BODEGA_A_MAQUINA' ? 'Ver (cerrado)' : 'Editar / avanzar'}
                      aria-label={
                        r.estado_86 === 'BODEGA_A_MAQUINA'
                          ? `Ver expediente cerrado ${r.folio_86}`
                          : `Editar ${r.folio_86}`
                      }
                      onClick={() => startEdit(r.idexpediente_86)}
                    >
                      {r.estado_86 === 'BODEGA_A_MAQUINA' ? '👁️' : '✏️'}
                    </button>
                    {(r.estado_86 === 'MAQUINA_A_BODEGA'
                      || (r.origen_alta_86 === 'STOCK_PREVIO'
                        && r.estado_86 === 'PROVEEDOR_A_BODEGA'
                        && !(Number(r.cantidad_instalada_108) > 0))) && (
                      <button type="button" className="btn-delete" title="Eliminar" aria-label={`Eliminar ${r.folio_86}`} onClick={() => handleDelete(r.idexpediente_86)}>🗑️</button>
                    )}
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

export default ExpedienteRepuestoView;
