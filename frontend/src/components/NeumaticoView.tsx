import React, { useState, useEffect, useMemo } from 'react';
import * as XLSX from 'xlsx';
import './BodegaView.css';
import './NeumaticoView.css';
import { showSuccess, showError, showDeleteConfirm } from '../utils/swal';
import SearchBar from './shared/SearchBar';
import Pagination from './shared/Pagination';
import SearchableSelect from './shared/SearchableSelect';
import { exportToExcel } from '../utils/exportUtils';
import { apiFetch, apiUrl } from '../lib/apiClient';
import { changeKeepingCaret } from '../hooks/useCaretTransform';
import { etiquetaNeumatico } from '../utils/neumaticoEtiqueta';
import {
  esCodigoNeumaticoValido,
  keywordsNeumatico,
  permiteRepetirPosicion,
  prefijoTsnDeMarca,
  TSN_LEYENDA,
} from '../utils/codigoNeumatico';

interface Neumatico {
  id_neumatico_31: number;
  cod_neumatico_31: string;
  id_marca_31: number;
  id_estado_31?: number | null;
  fecha_ingreso_31?: string;
  observaciones_31?: string;
  codigo_proveedor_31?: string | null;
  modelo_31?: string | null;
  medida_31?: string | null;
  precio_compra_31?: number | string | null;
  profundidad_nueva_31?: number | string | null;
  presion_optima_31?: number | string | null;
  marca_32?: string;
  diametro_32?: number;
  estado_33?: string;
  bloquea_ocupacion_31?: boolean;
}

interface MarcaNeumatico {
  id_marca_32: number;
  marca_32: string;
  diametro_32: number;
  estado_32: boolean;
}

interface FilaExcel {
  fuego: string;
  codigo: string;
  marcaExcel: string;
  modelo: string;
  medida: string;
  precio: string;
  profundidad: string;
  presion: string;
  idMarca: number;
  error: string;
}

const PROFUNDIDAD_NUEVA_DEFAULT = '16';
const PRESION_OPTIMA_DEFAULT = '120';

interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  count?: number;
  message?: string;
  error?: string;
}

type SortConfig = {
  key: keyof Neumatico;
  direction: 'asc' | 'desc';
};

function fechaChileHoy(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
}

function claveCol(h: string): string {
  return String(h || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function campoDeClave(k: string): keyof Omit<FilaExcel, 'idMarca' | 'error'> | null {
  if (!k) return null;
  if (k.includes('fuego') || k === 'nfuego' || k === 'numerofuego' || k === 'nrofuego') return 'fuego';
  if (k.includes('marca')) return 'marcaExcel';
  if (k.includes('modelo')) return 'modelo';
  if (k.includes('medida')) return 'medida';
  if (k.includes('precio') || k.includes('costo') || k === 'valor') return 'precio';
  if (k.includes('profundidad') || k.includes('banda') || k === 'mm') return 'profundidad';
  if (k.includes('presion') || k.includes('psi') || k === 'presionoptima') return 'presion';
  if (k.includes('codigo') || k === 'sku' || k === 'cod') {
    if (k.includes('fuego') || k.includes('neumatico')) return 'fuego';
    return 'codigo';
  }
  return null;
}

function parsePrecioExcel(raw: unknown): number | null | false {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^\d.,]/g, '');
  if (!cleaned) return null;
  let numStr = cleaned;
  if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) numStr = cleaned.replace(/\./g, '');
  else if (cleaned.includes(',')) numStr = cleaned.replace(/\./g, '').replace(',', '.');
  const n = Number(numStr);
  if (!Number.isFinite(n) || n < 0) return false;
  return Math.round(n * 100) / 100;
}

/** Vacío → null (el backend usa 16 o 120); fuera de rango → false. */
function parseReferenciaExcel(raw: unknown, min: number, max: number): number | null | false {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^\d.,]/g, '');
  if (!cleaned) return null;
  let numStr = cleaned;
  if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) numStr = cleaned.replace(/\./g, '');
  else if (cleaned.includes(',')) numStr = cleaned.replace(/\./g, '').replace(',', '.');
  const n = Number(numStr);
  if (!Number.isFinite(n) || n < min || n > max) return false;
  return Math.round(n * 10) / 10;
}

/** Ancho del Excel: 315/80 R22.5 → 315. Distingue AUSTONE 295 de AUSTONE 315. */
function anchoDesdeMedida(medida: string): number | null {
  const m = String(medida || '')
    .trim()
    .match(/^(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}

function aroDesdeMedida(medida: string): number | null {
  const m = String(medida || '')
    .toUpperCase()
    .match(/R\s*(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}

/** BRIDGESTONE / BRIDGESTONE 315 / caracteres raros del Excel → BRIDGESTONE. */
function marcaBase(s: string): string {
  return String(s || '')
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '')
    .replace(/[ıiİ]/g, 'I')
    .toLocaleUpperCase('en-US')
    .replace(/[^A-Z0-9]/g, '')
    .replace(/\d+$/g, '');
}

function diametroDe(m: MarcaNeumatico): number {
  return Number(m.diametro_32);
}

function cruzarMarcaCatalogo(
  catalogo: MarcaNeumatico[],
  marcaExcel: string,
  medida: string
): MarcaNeumatico | undefined {
  const baseExcel = marcaBase(marcaExcel);
  if (!baseExcel) return undefined;
  const ancho = anchoDesdeMedida(medida);
  const aro = aroDesdeMedida(medida);
  const q = String(marcaExcel || '').trim().toLocaleUpperCase('en-US');

  const exactas = catalogo.filter(
    (m) => String(m.marca_32 || '').trim().toLocaleUpperCase('en-US') === q
  );
  const porBase = catalogo.filter((m) => marcaBase(m.marca_32) === baseExcel);
  let candidatas = exactas.length ? exactas : porBase;
  if (candidatas.length === 0) {
    candidatas = catalogo.filter((m) => {
      const b = marcaBase(m.marca_32);
      return b.includes(baseExcel) || baseExcel.includes(b);
    });
  }
  if (candidatas.length === 0) return undefined;

  const elegir = (lista: MarcaNeumatico[]): MarcaNeumatico | undefined => {
    if (lista.length === 1) return lista[0];
    const por = (d: number | null) =>
      d == null ? [] : lista.filter((m) => Math.abs(diametroDe(m) - d) < 0.001);
    const porAncho = por(ancho);
    if (porAncho.length === 1) return porAncho[0];
    const porAro = por(aro);
    if (porAro.length === 1) return porAro[0];
    return lista[0];
  };

  return elegir(candidatas);
}

const NeumaticoView: React.FC = () => {
  const [neumaticos, setNeumaticos] = useState<Neumatico[]>([]);
  const [marcas, setMarcas] = useState<MarcaNeumatico[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [selectedMarca, setSelectedMarca] = useState<string>('');
  const [nFuego, setNFuego] = useState<string>('');
  const [sinNumero, setSinNumero] = useState(false);
  const [codigoProveedor, setCodigoProveedor] = useState<string>('');
  const [modelo, setModelo] = useState<string>('');
  const [medida, setMedida] = useState<string>('');
  const [precioCompra, setPrecioCompra] = useState<string>('');
  const [profundidadNueva, setProfundidadNueva] = useState<string>(PROFUNDIDAD_NUEVA_DEFAULT);
  const [presionOptima, setPresionOptima] = useState<string>(PRESION_OPTIMA_DEFAULT);
  const [fechaIngreso, setFechaIngreso] = useState<string>(fechaChileHoy());
  const [observaciones, setObservaciones] = useState<string>('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [showForm, setShowForm] = useState<boolean>(false);
  const [modoAlta, setModoAlta] = useState<'uno' | 'masiva'>('uno');
  const [filasExcel, setFilasExcel] = useState<FilaExcel[]>([]);
  const [nombreArchivo, setNombreArchivo] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const [searchTerm, setSearchTerm] = useState<string>('');
  const [filterMarca, setFilterMarca] = useState<string>('');
  const [filterEstado, setFilterEstado] = useState<string>('');
  const [filterModelo, setFilterModelo] = useState<string>('');
  const [filterMedida, setFilterMedida] = useState<string>('');
  const [filterCodigo, setFilterCodigo] = useState<string>('');
  const [filterFechaDesde, setFilterFechaDesde] = useState<string>('');
  const [filterFechaHasta, setFilterFechaHasta] = useState<string>('');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [itemsPerPage] = useState<number>(10);
  const [sortConfig, setSortConfig] = useState<SortConfig>({ key: 'id_neumatico_31', direction: 'asc' });

  const API_URL = apiUrl('/neumaticos');
  const MARCAS_URL = apiUrl('/marcas-neumatico');

  useEffect(() => {
    fetchNeumaticos();
    fetchMarcas();
  }, []);

  const fetchNeumaticos = async () => {
    try {
      setLoading(true);
      setError('');
      const response = await fetch(API_URL);
      const data: ApiResponse<Neumatico[]> = await response.json();
      if (data.success && Array.isArray(data.data)) {
        setNeumaticos(data.data);
      } else {
        setError('Error al cargar los neumáticos');
      }
    } catch (err) {
      setError('Error de conexión con el servidor');
      console.error('Error:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchMarcas = async (): Promise<MarcaNeumatico[]> => {
    try {
      const response = await apiFetch(MARCAS_URL);
      const data: ApiResponse<MarcaNeumatico[]> = await response.json();
      if (data.success && Array.isArray(data.data)) {
        setMarcas(data.data);
        return data.data;
      }
    } catch (err) {
      console.error('Error al cargar marcas:', err);
    }
    return [];
  };

  const marcaOptions = useMemo(
    () =>
      marcas.map((m) => {
        const prefijo = prefijoTsnDeMarca(m.marca_32);
        return {
          value: String(m.id_marca_32),
          label: `${m.marca_32} (${m.diametro_32}")`,
          keywords: [m.marca_32, prefijo, prefijo ? TSN_LEYENDA[prefijo] : '', prefijo ? 'SIN NUMERO TSN' : '']
            .filter(Boolean)
            .join(' '),
        };
      }),
    [marcas]
  );

  const filterMarcaOptions = useMemo(
    () => [{ value: '', label: 'TODAS LAS MARCAS' }, ...marcaOptions],
    [marcaOptions]
  );

  const textoFiltro = (valor?: string | null) => String(valor || '').trim().toLocaleUpperCase('es');

  const opcionesDe = (valores: Array<string | null | undefined>, todos: string) => {
    const vistos = new Set<string>();
    valores.forEach((valor) => {
      const texto = textoFiltro(valor);
      if (texto) vistos.add(texto);
    });
    return [
      { value: '', label: todos },
      ...[...vistos]
        .sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }))
        .map((valor) => ({ value: valor, label: valor })),
    ];
  };

  const filterEstadoOptions = useMemo(
    () => opcionesDe(neumaticos.map((n) => n.estado_33), 'TODOS LOS ESTADOS'),
    [neumaticos]
  );

  const baseOpciones = useMemo(
    () =>
      neumaticos.filter((n) => {
        if (filterMarca && n.id_marca_31 !== Number(filterMarca)) return false;
        if (filterEstado && textoFiltro(n.estado_33) !== filterEstado) return false;
        return true;
      }),
    [neumaticos, filterMarca, filterEstado]
  );

  const filterModeloOptions = useMemo(
    () => opcionesDe(baseOpciones.map((n) => n.modelo_31), 'TODOS LOS MODELOS'),
    [baseOpciones]
  );
  const filterMedidaOptions = useMemo(
    () => opcionesDe(baseOpciones.map((n) => n.medida_31), 'TODAS LAS MEDIDAS'),
    [baseOpciones]
  );
  const filterCodigoOptions = useMemo(
    () => opcionesDe(baseOpciones.map((n) => n.codigo_proveedor_31), 'TODOS LOS CÓDIGOS'),
    [baseOpciones]
  );

  useEffect(() => {
    if (filterModelo && !filterModeloOptions.some((op) => op.value === filterModelo)) setFilterModelo('');
    if (filterMedida && !filterMedidaOptions.some((op) => op.value === filterMedida)) setFilterMedida('');
    if (filterCodigo && !filterCodigoOptions.some((op) => op.value === filterCodigo)) setFilterCodigo('');
  }, [filterModelo, filterMedida, filterCodigo, filterModeloOptions, filterMedidaOptions, filterCodigoOptions]);

  const hayFiltros = Boolean(
    searchTerm.trim() ||
      filterMarca ||
      filterEstado ||
      filterModelo ||
      filterMedida ||
      filterCodigo ||
      filterFechaDesde ||
      filterFechaHasta
  );

  const limpiarFiltros = () => {
    setSearchTerm('');
    setFilterMarca('');
    setFilterEstado('');
    setFilterModelo('');
    setFilterMedida('');
    setFilterCodigo('');
    setFilterFechaDesde('');
    setFilterFechaHasta('');
  };

  const filteredAndSorted = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    let filtered = neumaticos.filter((n) => {
      const matchesSearch =
        !q ||
        n.cod_neumatico_31?.toLowerCase().includes(q) ||
        n.marca_32?.toLowerCase().includes(q) ||
        n.modelo_31?.toLowerCase().includes(q) ||
        n.medida_31?.toLowerCase().includes(q) ||
        n.codigo_proveedor_31?.toLowerCase().includes(q) ||
        n.observaciones_31?.toLowerCase().includes(q) ||
        String(n.profundidad_nueva_31 ?? '').includes(q) ||
        String(n.presion_optima_31 ?? '').includes(q) ||
        keywordsNeumatico(n).toLowerCase().includes(q);
      const matchesMarca = !filterMarca || n.id_marca_31 === Number(filterMarca);
      const matchesEstado = !filterEstado || textoFiltro(n.estado_33) === filterEstado;
      const matchesModelo = !filterModelo || textoFiltro(n.modelo_31) === filterModelo;
      const matchesMedida = !filterMedida || textoFiltro(n.medida_31) === filterMedida;
      const matchesCodigo = !filterCodigo || textoFiltro(n.codigo_proveedor_31) === filterCodigo;
      const fecha = n.fecha_ingreso_31 ? String(n.fecha_ingreso_31).slice(0, 10) : '';
      const matchesDesde = !filterFechaDesde || (fecha !== '' && fecha >= filterFechaDesde);
      const matchesHasta = !filterFechaHasta || (fecha !== '' && fecha <= filterFechaHasta);
      return (
        matchesSearch &&
        matchesMarca &&
        matchesEstado &&
        matchesModelo &&
        matchesMedida &&
        matchesCodigo &&
        matchesDesde &&
        matchesHasta
      );
    });
    filtered.sort((a, b) => {
      const aRaw = a[sortConfig.key];
      const bRaw = b[sortConfig.key];
      const aVal = aRaw == null ? '' : String(aRaw);
      const bVal = bRaw == null ? '' : String(bRaw);
      // numeric: el ID 9 va antes que el 10. Como texto, "10" quedaría antes que "9".
      const cmp = aVal.localeCompare(bVal, 'es', { sensitivity: 'base', numeric: true });
      return sortConfig.direction === 'asc' ? cmp : -cmp;
    });
    return filtered;
  }, [
    neumaticos,
    searchTerm,
    filterMarca,
    filterEstado,
    filterModelo,
    filterMedida,
    filterCodigo,
    filterFechaDesde,
    filterFechaHasta,
    sortConfig,
  ]);

  const indexOfLastItem = currentPage * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const currentItems = filteredAndSorted.slice(indexOfFirstItem, indexOfLastItem);
  const totalPages = Math.ceil(filteredAndSorted.length / itemsPerPage);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, filterMarca, filterEstado, filterModelo, filterMedida, filterCodigo, filterFechaDesde, filterFechaHasta]);

  const handleSort = (key: keyof Neumatico) => {
    setSortConfig((prev) => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc',
    }));
  };

  const sortClass = (key: keyof Neumatico) =>
    `sortable ${sortConfig.key === key ? (sortConfig.direction === 'asc' ? 'sort-asc' : 'sort-desc') : ''}`;

  const ariaSort = (key: keyof Neumatico): 'ascending' | 'descending' | 'none' =>
    sortConfig.key === key ? (sortConfig.direction === 'asc' ? 'ascending' : 'descending') : 'none';

  const marcaElegida = marcas.find((m) => String(m.id_marca_32) === selectedMarca);
  const prefijoTsn = prefijoTsnDeMarca(marcaElegida?.marca_32);

  /** Vacío → null; 450.000 / 450000,50 → número; inválido → false. */
  const parsePrecioForm = (): number | null | false => {
    const cleaned = precioCompra.trim().replace(/[^\d.,]/g, '');
    if (!cleaned) return null;
    let numStr = cleaned;
    if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) numStr = cleaned.replace(/\./g, '');
    else if (cleaned.includes(',')) numStr = cleaned.replace(/\./g, '').replace(',', '.');
    const n = Number(numStr);
    if (!Number.isFinite(n) || n < 0) return false;
    return Math.round(n * 100) / 100;
  };

  const formatPrecio = (v: number | string | null | undefined): string => {
    if (v == null || v === '') return '—';
    const n = Number(v);
    if (!Number.isFinite(n)) return '—';
    return n.toLocaleString('es-CL', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  };

  const parseReferenciaForm = (raw: string, min: number, max: number): number | false => {
    const parsed = parseReferenciaExcel(raw, min, max);
    if (parsed === false) return false;
    if (parsed == null) return false;
    return parsed;
  };

  const formatReferencia = (v: number | string | null | undefined, unidad: string): string => {
    if (v == null || v === '') return '—';
    const n = Number(v);
    if (!Number.isFinite(n)) return '—';
    return `${n.toLocaleString('es-CL', { minimumFractionDigits: 0, maximumFractionDigits: 1 })} ${unidad}`;
  };

  const payloadUno = () => {
    const precio = parsePrecioForm();
    const profundidad = parseReferenciaForm(profundidadNueva, 0.1, 40);
    const presion = parseReferenciaForm(presionOptima, 1, 200);
    return {
      id_marca_31: Number(selectedMarca),
      fecha_ingreso_31: fechaIngreso || undefined,
      observaciones_31: observaciones.trim() || undefined,
      cod_neumatico_31: sinNumero ? undefined : nFuego.trim() || undefined,
      codigo_proveedor_31: codigoProveedor.trim() || undefined,
      modelo_31: modelo.trim() || undefined,
      medida_31: medida.trim() || undefined,
      precio_compra_31: precio === false ? undefined : precio,
      profundidad_nueva_31: profundidad === false ? undefined : profundidad,
      presion_optima_31: presion === false ? undefined : presion,
      sin_numero: !editingId && sinNumero ? true : undefined,
    };
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (modoAlta === 'masiva') {
      await handleImportarExcel();
      return;
    }
    if (!selectedMarca) {
      await showError('Validación', 'Debe seleccionar una marca del catálogo');
      return;
    }
    if (sinNumero) {
      if (!prefijoTsn) {
        await showError(
          'Sin N° Fuego',
          'Solo AUSTONE (TSNAU), GOODYEAR (TSNGY), MICHELIN (TSNMI) o JINYU (TSNJI)'
        );
        return;
      }
    } else if (nFuego.trim() && !esCodigoNeumaticoValido(nFuego.trim().toUpperCase())) {
      await showError(
        'N° Fuego',
        'Fábrica: T261, T2612. Sin número: TSNAU1, TSNGY1, TSNMI1, TSNJI1'
      );
      return;
    }
    if (parsePrecioForm() === false) {
      await showError('Precio', 'Ingrese un precio válido (≥ 0) o déjelo vacío');
      return;
    }
    if (parseReferenciaForm(profundidadNueva, 0.1, 40) === false) {
      await showError('Profundidad', 'Ingrese la profundidad de nuevo en mm (ej. 16 o 18)');
      return;
    }
    if (parseReferenciaForm(presionOptima, 1, 200) === false) {
      await showError('Presión', 'Ingrese la presión óptima en PSI (ej. 120)');
      return;
    }
    try {
      setError('');
      setSaving(true);
      const response = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadUno()),
      });
      const data: ApiResponse<Neumatico> = await response.json();
      if (data.success) {
        await fetchNeumaticos();
        resetForm();
        const creado = data.data?.cod_neumatico_31 || '';
        await showSuccess(
          '¡Éxito!',
          creado ? `Neumático ${creado} creado` : 'Neumático creado exitosamente'
        );
      } else {
        await showError('Error', data.error || data.message || 'Error al crear el neumático');
      }
    } catch (err) {
      await showError('Error', 'Error al crear el neumático');
      console.error('Error:', err);
    } finally {
      setSaving(false);
    }
  };

  const handleImportarExcel = async () => {
    if (filasExcel.length === 0) {
      await showError('Excel', 'Cargue el archivo del proveedor (N° Fuego, Código, Marca, Modelo, Medida)');
      return;
    }
    const malas = filasExcel.filter((f) => f.error);
    if (malas.length > 0) {
      await showError(
        'Catálogo / N° Fuego',
        malas
          .slice(0, 8)
          .map((f) => `${f.fuego || '(sin fuego)'}: ${f.error}`)
          .join('\n')
      );
      return;
    }
    try {
      setError('');
      setSaving(true);
      const items = filasExcel.map((f) => {
        const precio = parsePrecioExcel(f.precio);
        const profundidad = parseReferenciaExcel(f.profundidad, 0.1, 40);
        const presion = parseReferenciaExcel(f.presion, 1, 200);
        return {
          id_marca_31: f.idMarca,
          cod_neumatico_31: f.fuego,
          codigo_proveedor_31: f.codigo || undefined,
          modelo_31: f.modelo || undefined,
          medida_31: f.medida || undefined,
          precio_compra_31: precio === false ? null : precio,
          profundidad_nueva_31: profundidad === false || profundidad == null ? null : profundidad,
          presion_optima_31: presion === false || presion == null ? null : presion,
          fecha_ingreso_31: fechaIngreso || undefined,
          observaciones_31: observaciones.trim() || undefined,
        };
      });
      const response = await fetch(`${API_URL}/lote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      });
      const data: ApiResponse<Neumatico[]> = await response.json();
      if (data.success) {
        await fetchNeumaticos();
        resetForm();
        const lista = Array.isArray(data.data) ? data.data.map((n) => n.cod_neumatico_31).join(', ') : '';
        await showSuccess('Lote creado', data.message || `N° Fuego: ${lista}`);
      } else {
        await showError('Error', data.error || data.message || 'Error al importar el lote');
      }
    } catch (err) {
      await showError('Error', 'Error al importar el lote');
      console.error('Error:', err);
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingId === null) {
      await showError('Edición', 'No hay neumático seleccionado para actualizar');
      return;
    }
    if (!selectedMarca) {
      await showError('Validación', 'Debe seleccionar una marca del catálogo');
      return;
    }
    if (parsePrecioForm() === false) {
      await showError('Precio', 'Ingrese un precio válido (≥ 0) o déjelo vacío');
      return;
    }
    if (parseReferenciaForm(profundidadNueva, 0.1, 40) === false) {
      await showError('Profundidad', 'Ingrese la profundidad de nuevo en mm (ej. 16 o 18)');
      return;
    }
    if (parseReferenciaForm(presionOptima, 1, 200) === false) {
      await showError('Presión', 'Ingrese la presión óptima en PSI (ej. 120)');
      return;
    }
    try {
      setError('');
      setSaving(true);
      const body = payloadUno();
      const response = await fetch(`${API_URL}/${editingId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_marca_31: body.id_marca_31,
          fecha_ingreso_31: body.fecha_ingreso_31,
          observaciones_31: body.observaciones_31,
          codigo_proveedor_31: body.codigo_proveedor_31,
          modelo_31: body.modelo_31,
          medida_31: body.medida_31,
          precio_compra_31: body.precio_compra_31 ?? null,
          profundidad_nueva_31: body.profundidad_nueva_31 ?? Number(PROFUNDIDAD_NUEVA_DEFAULT),
          presion_optima_31: body.presion_optima_31 ?? Number(PRESION_OPTIMA_DEFAULT),
          bloquea_ocupacion_31: !sinNumero,
        }),
      });
      const data: ApiResponse<Neumatico> = await response.json();
      if (data.success) {
        await fetchNeumaticos();
        resetForm();
        await showSuccess('¡Éxito!', 'Neumático actualizado exitosamente');
      } else {
        await showError('Error', data.error || data.message || 'Error al actualizar el neumático');
      }
    } catch (err) {
      await showError('Error', 'Error al actualizar el neumático');
      console.error('Error:', err);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    const confirmed = await showDeleteConfirm('este neumático');
    if (!confirmed) return;
    try {
      setError('');
      const response = await fetch(`${API_URL}/${id}`, { method: 'DELETE' });
      const data: ApiResponse = await response.json();
      if (data.success) {
        await fetchNeumaticos();
        await showSuccess('¡Éxito!', 'Neumático eliminado exitosamente');
      } else {
        await showError('Error', data.error || 'Error al eliminar el neumático');
      }
    } catch (err) {
      await showError('Error', 'Error al eliminar el neumático');
      console.error('Error:', err);
    }
  };

  const startEdit = (n: Neumatico) => {
    setEditingId(n.id_neumatico_31);
    setSelectedMarca(String(n.id_marca_31));
    setNFuego(n.cod_neumatico_31 || '');
    setCodigoProveedor(n.codigo_proveedor_31 || '');
    setModelo(n.modelo_31 || '');
    setMedida(n.medida_31 || '');
    setPrecioCompra(
      n.precio_compra_31 != null && n.precio_compra_31 !== ''
        ? String(Number(n.precio_compra_31))
        : ''
    );
    setProfundidadNueva(
      n.profundidad_nueva_31 != null && n.profundidad_nueva_31 !== ''
        ? String(Number(n.profundidad_nueva_31))
        : PROFUNDIDAD_NUEVA_DEFAULT
    );
    setPresionOptima(
      n.presion_optima_31 != null && n.presion_optima_31 !== ''
        ? String(Number(n.presion_optima_31))
        : PRESION_OPTIMA_DEFAULT
    );
    setFechaIngreso(n.fecha_ingreso_31 ? String(n.fecha_ingreso_31).slice(0, 10) : fechaChileHoy());
    setObservaciones(n.observaciones_31 || '');
    setSinNumero(permiteRepetirPosicion(n));
    setModoAlta('uno');
    setFilasExcel([]);
    setNombreArchivo('');
    setShowForm(true);
    setError('');
  };

  const resetForm = () => {
    setSelectedMarca('');
    setNFuego('');
    setSinNumero(false);
    setCodigoProveedor('');
    setModelo('');
    setMedida('');
    setPrecioCompra('');
    setProfundidadNueva(PROFUNDIDAD_NUEVA_DEFAULT);
    setPresionOptima(PRESION_OPTIMA_DEFAULT);
    setFechaIngreso(fechaChileHoy());
    setObservaciones('');
    setEditingId(null);
    setShowForm(false);
    setModoAlta('uno');
    setFilasExcel([]);
    setNombreArchivo('');
    setError('');
  };

  const showCreateForm = (modo: 'uno' | 'masiva') => {
    resetForm();
    setModoAlta(modo);
    setShowForm(true);
  };

  const cancelForm = () => resetForm();

  const parseExcel = async (file: File, catalogo: MarcaNeumatico[]) => {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '', raw: false });
    if (!Array.isArray(raw) || raw.length === 0) {
      setFilasExcel([]);
      await showError('Excel', 'La primera hoja no tiene filas');
      return;
    }

    if (catalogo.length === 0) {
      setFilasExcel([]);
      await showError(
        'Catálogo',
        'No se cargó Neumáticos → Marcas. Recargue la página o abra Marcas y vuelva a intentar.'
      );
      return;
    }

    const mapCampos = new Map<string, keyof Omit<FilaExcel, 'idMarca' | 'error'>>();
    Object.keys(raw[0]).forEach((h) => {
      const campo = campoDeClave(claveCol(h));
      if (campo) mapCampos.set(h, campo);
    });

    const nombresCatalogo = catalogo.map((m) => m.marca_32).join(', ');
    const vistos = new Set<string>();
    const filas: FilaExcel[] = [];
    for (const row of raw) {
      const leido: Record<string, string> = {
        fuego: '',
        codigo: '',
        marcaExcel: '',
        modelo: '',
        medida: '',
        precio: '',
        profundidad: '',
        presion: '',
      };
      for (const [h, val] of Object.entries(row)) {
        const campo = mapCampos.get(h) || campoDeClave(claveCol(h));
        if (!campo) continue;
        const texto = String(val ?? '').trim();
        const numerico = campo === 'precio' || campo === 'profundidad' || campo === 'presion';
        leido[campo] = numerico ? texto : texto.toUpperCase();
      }
      if (!leido.fuego && !leido.marcaExcel && !leido.codigo) continue;

      let errorFila = '';
      if (!esCodigoNeumaticoValido(leido.fuego)) {
        errorFila = 'Código inválido (T261 o TSNAU1 / TSNGY1 / TSNMI1 / TSNJI1)';
      } else if (vistos.has(leido.fuego)) {
        errorFila = `N° Fuego ${leido.fuego} repetido en el archivo`;
      }
      vistos.add(leido.fuego);

      const marca = cruzarMarcaCatalogo(catalogo, leido.marcaExcel, leido.medida);
      if (!errorFila && !marca) {
        errorFila = `Excel: ${leido.marcaExcel}. Catálogo: ${nombresCatalogo}`;
      }
      if (!errorFila && parsePrecioExcel(leido.precio) === false) {
        errorFila = 'Precio inválido (≥ 0 o vacío)';
      }
      if (!errorFila && parseReferenciaExcel(leido.profundidad, 0.1, 40) === false) {
        errorFila = 'Profundidad inválida (mm, o vacía = 16)';
      }
      if (!errorFila && parseReferenciaExcel(leido.presion, 1, 200) === false) {
        errorFila = 'Presión inválida (PSI, o vacía = 120)';
      }

      filas.push({
        fuego: leido.fuego,
        codigo: leido.codigo,
        marcaExcel: leido.marcaExcel,
        modelo: leido.modelo,
        medida: leido.medida,
        precio: leido.precio,
        profundidad: leido.profundidad,
        presion: leido.presion,
        idMarca: marca?.id_marca_32 || 0,
        error: errorFila,
      });
    }
    setFilasExcel(filas);
    setNombreArchivo(file.name);
    if (filas.length === 0) {
      await showError(
        'Excel',
        'No se leyeron filas. Columnas: N° Fuego, Código, Marca, Modelo, Medida, Precio, Profundidad, Presión'
      );
    }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const catalogo = await fetchMarcas();
      await parseExcel(file, catalogo);
    } catch (err) {
      console.error(err);
      await showError('Excel', 'No se pudo leer el archivo');
    }
  };

  const handleExport = async () => {
    const dataToExport = filteredAndSorted.map((n) => ({
      ID: n.id_neumatico_31,
      'N° Fuego': n.cod_neumatico_31,
      Estado: n.estado_33 || '',
      Marca: n.marca_32 || '',
      Modelo: n.modelo_31 || '',
      Medida: n.medida_31 || '',
      'Precio compra': n.precio_compra_31 != null ? Number(n.precio_compra_31) : '',
      'Profundidad nuevo (mm)': n.profundidad_nueva_31 != null ? Number(n.profundidad_nueva_31) : 16,
      'Presión óptima (PSI)': n.presion_optima_31 != null ? Number(n.presion_optima_31) : 120,
      'Código proveedor': n.codigo_proveedor_31 || '',
      'Fecha Ingreso': n.fecha_ingreso_31 ? String(n.fecha_ingreso_31).slice(0, 10) : '-',
      Observaciones: n.observaciones_31 || '',
    }));
    exportToExcel(dataToExport, 'neumaticos', 'Neumaticos');
    await showSuccess('¡Éxito!', 'Datos exportados exitosamente');
  };

  const filasConError = filasExcel.filter((f) => f.error).length;

  return (
    <div className="bodega-view neumatico-view">
      <header className="view-header">
        <h2>🛞 Gestión de Neumáticos</h2>
        <div className="header-actions">
          {!showForm && (
            <>
              <button
                type="button"
                className="btn-export"
                onClick={handleExport}
                title="Exportar a Excel"
                aria-label="Exportar neumáticos a Excel"
              >
                📊 Exportar
              </button>
              <button
                type="button"
                className="btn-primary neumatico-btn-new"
                onClick={() => showCreateForm('uno')}
                aria-label="Crear un neumático"
              >
                ➕ Uno a uno
              </button>
              <button
                type="button"
                className="btn-primary neumatico-btn-masiva"
                onClick={() => showCreateForm('masiva')}
                aria-label="Cargar Excel de N° Fuego"
              >
                ➕ Carga masiva
              </button>
            </>
          )}
        </div>
      </header>

      {!showForm && (
        <div className="form-container neumatico-search-section">
          <div className="neumatico-filtros">
            <div className="form-group neumatico-filtro-buscar">
              <span className="neumatico-filter-label">Buscar</span>
              <SearchBar
                placeholder="Buscar por N° Fuego, marca, modelo o medida..."
                value={searchTerm}
                onChange={setSearchTerm}
                ariaLabel="Buscar neumáticos por N° Fuego, marca, modelo o medida"
              />
            </div>
            <div className="form-group">
              <label htmlFor="filter-fecha-desde">Fecha desde</label>
              <input
                id="filter-fecha-desde"
                type="date"
                className="form-input"
                value={filterFechaDesde}
                onChange={(e) => setFilterFechaDesde(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="filter-fecha-hasta">Fecha hasta</label>
              <input
                id="filter-fecha-hasta"
                type="date"
                className="form-input"
                value={filterFechaHasta}
                onChange={(e) => setFilterFechaHasta(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="filter-estado">Estado</label>
              <SearchableSelect
                id="filter-estado"
                value={filterEstado}
                onChange={setFilterEstado}
                options={filterEstadoOptions}
                placeholder="TODOS LOS ESTADOS"
                aria-label="Filtrar neumáticos por estado"
              />
            </div>
            <div className="form-group">
              <label htmlFor="filter-marca">Marca</label>
              <SearchableSelect
                id="filter-marca"
                value={filterMarca}
                onChange={setFilterMarca}
                options={filterMarcaOptions}
                placeholder="TODAS LAS MARCAS"
                aria-label="Filtrar neumáticos por marca"
              />
            </div>
            <div className="form-group">
              <label htmlFor="filter-modelo">Modelo</label>
              <SearchableSelect
                id="filter-modelo"
                value={filterModelo}
                onChange={setFilterModelo}
                options={filterModeloOptions}
                placeholder="TODOS LOS MODELOS"
                aria-label="Filtrar neumáticos por modelo"
              />
            </div>
            <div className="form-group">
              <label htmlFor="filter-medida">Medida</label>
              <SearchableSelect
                id="filter-medida"
                value={filterMedida}
                onChange={setFilterMedida}
                options={filterMedidaOptions}
                placeholder="TODAS LAS MEDIDAS"
                aria-label="Filtrar neumáticos por medida"
              />
            </div>
            <div className="form-group">
              <label htmlFor="filter-codigo">Cód. proveedor</label>
              <SearchableSelect
                id="filter-codigo"
                value={filterCodigo}
                onChange={setFilterCodigo}
                options={filterCodigoOptions}
                placeholder="TODOS LOS CÓDIGOS"
                aria-label="Filtrar neumáticos por código de proveedor"
              />
            </div>
            <div className="neumatico-filtros-acciones">
              <button type="button" className="btn-secondary" onClick={limpiarFiltros}>
                Limpiar filtros
              </button>
              <span className="neumatico-results-info">
                Mostrando {currentItems.length} de {filteredAndSorted.length} registros
              </span>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="neumatico-alert-error" role="alert">
          ⚠️ {error}
        </div>
      )}

      {showForm && (
        <div className="form-container neumatico-form-card">
          <h3>
            {editingId
              ? '✏️ Editar Neumático'
              : modoAlta === 'masiva'
                ? '➕ Carga masiva desde Excel'
                : '➕ Nuevo Neumático (uno a uno)'}
          </h3>
          {!editingId && modoAlta === 'masiva' && (
            <p className="form-help-text">
              Cada fila del Excel es una cubierta. Columnas: N° Fuego (T261), Código (5202), Marca
              (BRIDGESTONE), Modelo (R152), Medida (315/80 R22.5). Opcionales: Precio, Profundidad
              (vacía = 16 mm) y Presión (vacía = 120 PSI). La marca debe existir en el catálogo.
            </p>
          )}
          <form onSubmit={editingId ? handleUpdate : handleCreate}>
            {modoAlta === 'masiva' && !editingId ? (
              <>
                <div className="neumatico-form-grid">
                  <div className="form-group">
                    <label htmlFor="excelNeumaticos">Archivo Excel *</label>
                    <input
                      id="excelNeumaticos"
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      className="form-input"
                      onChange={handleFile}
                      aria-describedby="excel-hint"
                    />
                    <small id="excel-hint" className="form-hint">
                      {nombreArchivo
                        ? `${nombreArchivo}: ${filasExcel.length} filas`
                        : 'Primera hoja. Encabezados como en el Excel del proveedor.'}
                    </small>
                  </div>
                  <div className="form-group">
                    <label htmlFor="fechaIngresoMasiva">Fecha de Ingreso:</label>
                    <input
                      id="fechaIngresoMasiva"
                      type="date"
                      className="form-input"
                      value={fechaIngreso}
                      onChange={(e) => setFechaIngreso(e.target.value)}
                    />
                  </div>
                  <div className="form-group form-group-span">
                    <label htmlFor="observacionesMasiva">Observaciones (opcional, para todo el lote):</label>
                    <textarea
                      id="observacionesMasiva"
                      className="form-input form-textarea"
                      value={observaciones}
                      onChange={(e) => changeKeepingCaret(e, setObservaciones)}
                      placeholder="OPCIONAL"
                      rows={2}
                      style={{ textTransform: 'uppercase' }}
                    />
                  </div>
                </div>
                {filasExcel.length > 0 && (
                  <div className="table-container neumatico-excel-preview">
                    <p className={filasConError ? 'neumatico-preview-error' : 'form-help-text'}>
                      {filasConError
                        ? `${filasConError} fila(s) con error. Corrija el Excel o cree la marca en el catálogo.`
                        : `${filasExcel.length} filas listas para grabar.`}
                    </p>
                    <table className="data-table neumatico-table" role="grid" aria-label="Vista previa del Excel">
                      <thead>
                        <tr>
                          <th scope="col">N° FUEGO</th>
                          <th scope="col">CÓDIGO</th>
                          <th scope="col">MARCA EXCEL</th>
                          <th scope="col">MODELO</th>
                          <th scope="col">MEDIDA</th>
                          <th scope="col">PRECIO</th>
                          <th scope="col">mm NUEVO</th>
                          <th scope="col">PSI</th>
                          <th scope="col">CATÁLOGO</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filasExcel.map((f, i) => (
                          <tr key={`${f.fuego}-${i}`} className={f.error ? 'neumatico-fila-error' : undefined}>
                            <td className="codigo-neumatico">{f.fuego || '—'}</td>
                            <td>{f.codigo || '—'}</td>
                            <td>{f.marcaExcel || '—'}</td>
                            <td>{f.modelo || '—'}</td>
                            <td>{f.medida || '—'}</td>
                            <td className="neumatico-precio">{f.precio || '—'}</td>
                            <td className="neumatico-precio">{f.profundidad || '16'}</td>
                            <td className="neumatico-precio">{f.presion || '120'}</td>
                            <td>
                              {f.error
                                ? f.error
                                : marcaOptions.find((o) => o.value === String(f.idMarca))?.label || 'OK'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            ) : (
              <div className="neumatico-form-grid">
                <div className="form-group form-group-span checkbox-group">
                  <label htmlFor="sinNumero">
                    <input
                      id="sinNumero"
                      type="checkbox"
                      checked={sinNumero}
                      onChange={(e) => {
                        setSinNumero(e.target.checked);
                        if (e.target.checked && !editingId) setNFuego('');
                      }}
                    />
                    {editingId
                      ? 'Sin N° Fuego único (puede ir a IZQ y DER; no se bloquea)'
                      : 'Sin N° Fuego (flota Transantin: TSNAU / TSNGY / TSNMI / TSNJI)'}
                  </label>
                </div>
                <div className="form-group">
                  <label htmlFor="nFuego">N° Fuego {editingId || sinNumero ? '' : '(opcional)'}</label>
                  <input
                    id="nFuego"
                    className="form-input"
                    value={sinNumero && !editingId ? (prefijoTsn ? `${prefijoTsn}…` : '') : nFuego}
                    onChange={(e) => changeKeepingCaret(e, setNFuego)}
                    placeholder="T261"
                    style={{ textTransform: 'uppercase' }}
                    disabled={Boolean(editingId) || sinNumero}
                    maxLength={20}
                    aria-describedby="fuego-hint"
                  />
                  <small id="fuego-hint" className="form-hint">
                    {sinNumero
                      ? prefijoTsn
                        ? `Se asigna el siguiente ${prefijoTsn} (${TSN_LEYENDA[prefijoTsn]}).`
                        : 'Elija AUSTONE, GOODYEAR, MICHELIN o JINYU.'
                      : 'Fábrica: T261 … T2612. Vacío = siguiente T26. Flota sin fuego: marque la casilla.'}
                  </small>
                </div>
                <div className="form-group">
                  <label htmlFor="marca">Marca *</label>
                  <SearchableSelect
                    id="marca"
                    value={selectedMarca}
                    onChange={setSelectedMarca}
                    options={marcaOptions}
                    placeholder="BRIDGESTONE..."
                    required
                    emptyMessage="No está en el catálogo. Créala en Neumáticos → Marcas"
                    aria-label="Marca del neumático"
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="codigoProveedor">Código proveedor</label>
                  <input
                    id="codigoProveedor"
                    className="form-input"
                    value={codigoProveedor}
                    onChange={(e) => changeKeepingCaret(e, setCodigoProveedor)}
                    placeholder="5202"
                    style={{ textTransform: 'uppercase' }}
                    maxLength={30}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="modelo">Modelo</label>
                  <input
                    id="modelo"
                    className="form-input"
                    value={modelo}
                    onChange={(e) => changeKeepingCaret(e, setModelo)}
                    placeholder="R152"
                    style={{ textTransform: 'uppercase' }}
                    maxLength={40}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="medida">Medida</label>
                  <input
                    id="medida"
                    className="form-input"
                    value={medida}
                    onChange={(e) => changeKeepingCaret(e, setMedida)}
                    placeholder="315/80 R22.5"
                    style={{ textTransform: 'uppercase' }}
                    maxLength={30}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="precioCompra">Precio compra</label>
                  <input
                    id="precioCompra"
                    className="form-input"
                    value={precioCompra}
                    onChange={(e) => setPrecioCompra(e.target.value)}
                    placeholder="450000"
                    inputMode="decimal"
                    aria-describedby="precio-hint"
                  />
                  <small id="precio-hint" className="form-hint">
                    Opcional. Base para $/km (ej. 450000). Vacío = sin precio.
                  </small>
                </div>
                <div className="form-group">
                  <label htmlFor="profundidadNueva">Profundidad nuevo (mm)</label>
                  <input
                    id="profundidadNueva"
                    className="form-input"
                    value={profundidadNueva}
                    onChange={(e) => setProfundidadNueva(e.target.value)}
                    placeholder="16"
                    inputMode="decimal"
                    aria-describedby="profundidad-hint"
                  />
                  <small id="profundidad-hint" className="form-hint">
                    Profundidad de fábrica. Flota: 16 mm. Algunos modelos: 18 mm.
                  </small>
                </div>
                <div className="form-group">
                  <label htmlFor="presionOptima">Presión óptima (PSI)</label>
                  <input
                    id="presionOptima"
                    className="form-input"
                    value={presionOptima}
                    onChange={(e) => setPresionOptima(e.target.value)}
                    placeholder="120"
                    inputMode="decimal"
                    aria-describedby="presion-hint"
                  />
                  <small id="presion-hint" className="form-hint">
                    Presión de trabajo recomendada. Flota actual: 120 PSI.
                  </small>
                </div>
                <div className="form-group">
                  <label htmlFor="fechaIngreso">Fecha de Ingreso:</label>
                  <input
                    id="fechaIngreso"
                    type="date"
                    className="form-input"
                    value={fechaIngreso}
                    onChange={(e) => setFechaIngreso(e.target.value)}
                  />
                </div>
                <div className="form-group form-group-span">
                  <label htmlFor="observaciones">Observaciones:</label>
                  <textarea
                    id="observaciones"
                    className="form-input form-textarea"
                    value={observaciones}
                    onChange={(e) => changeKeepingCaret(e, setObservaciones)}
                    placeholder="OPCIONAL"
                    rows={2}
                    style={{ textTransform: 'uppercase' }}
                  />
                </div>
              </div>
            )}
            <div className="form-actions">
              <button
                type="submit"
                className="btn-success"
                disabled={saving}
                aria-label={
                  editingId
                    ? 'Guardar cambios del neumático'
                    : modoAlta === 'masiva'
                      ? 'Importar filas del Excel'
                      : 'Crear un neumático'
                }
              >
                {saving
                  ? 'Guardando...'
                  : editingId
                    ? '💾 Actualizar'
                    : modoAlta === 'masiva'
                      ? '➕ Importar filas'
                      : '➕ Crear'}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={cancelForm}
                aria-label="Cancelar y cerrar formulario"
              >
                ❌ Cancelar
              </button>
            </div>
          </form>
        </div>
      )}

      {loading ? (
        <div className="loading">⏳ Cargando neumáticos...</div>
      ) : (
        <>
          <div className="table-container">
            <table className="data-table neumatico-table" role="grid" aria-label="Lista de neumáticos">
              <thead>
                <tr>
                  <th
                    onClick={() => handleSort('id_neumatico_31')}
                    className={sortClass('id_neumatico_31')}
                    scope="col"
                    aria-sort={ariaSort('id_neumatico_31')}
                  >
                    ID
                  </th>
                  <th
                    onClick={() => handleSort('cod_neumatico_31')}
                    className={sortClass('cod_neumatico_31')}
                    scope="col"
                    aria-sort={ariaSort('cod_neumatico_31')}
                  >
                    N° FUEGO
                  </th>
                  <th
                    onClick={() => handleSort('estado_33')}
                    className={sortClass('estado_33')}
                    scope="col"
                    aria-sort={ariaSort('estado_33')}
                  >
                    ESTADO
                  </th>
                  <th
                    onClick={() => handleSort('marca_32')}
                    className={sortClass('marca_32')}
                    scope="col"
                    aria-sort={ariaSort('marca_32')}
                  >
                    MARCA
                  </th>
                  <th
                    onClick={() => handleSort('modelo_31')}
                    className={sortClass('modelo_31')}
                    scope="col"
                    aria-sort={ariaSort('modelo_31')}
                  >
                    MODELO
                  </th>
                  <th
                    onClick={() => handleSort('medida_31')}
                    className={sortClass('medida_31')}
                    scope="col"
                    aria-sort={ariaSort('medida_31')}
                  >
                    MEDIDA
                  </th>
                  <th
                    onClick={() => handleSort('precio_compra_31')}
                    className={sortClass('precio_compra_31')}
                    scope="col"
                    aria-sort={ariaSort('precio_compra_31')}
                  >
                    PRECIO
                  </th>
                  <th
                    onClick={() => handleSort('profundidad_nueva_31')}
                    className={sortClass('profundidad_nueva_31')}
                    scope="col"
                    aria-sort={ariaSort('profundidad_nueva_31')}
                  >
                    mm NUEVO
                  </th>
                  <th
                    onClick={() => handleSort('presion_optima_31')}
                    className={sortClass('presion_optima_31')}
                    scope="col"
                    aria-sort={ariaSort('presion_optima_31')}
                  >
                    PSI
                  </th>
                  <th
                    onClick={() => handleSort('codigo_proveedor_31')}
                    className={sortClass('codigo_proveedor_31')}
                    scope="col"
                    aria-sort={ariaSort('codigo_proveedor_31')}
                  >
                    CÓD. PROV.
                  </th>
                  <th
                    onClick={() => handleSort('fecha_ingreso_31')}
                    className={sortClass('fecha_ingreso_31')}
                    scope="col"
                    aria-sort={ariaSort('fecha_ingreso_31')}
                  >
                    FECHA
                  </th>
                  <th scope="col">ACCIONES</th>
                </tr>
              </thead>
              <tbody>
                {currentItems.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="no-data">
                      {hayFiltros
                        ? '📋 No se encontraron neumáticos con los filtros aplicados'
                        : '📋 No hay neumáticos registrados'}
                    </td>
                  </tr>
                ) : (
                  currentItems.map((n) => (
                    <tr key={n.id_neumatico_31}>
                      <td className="neumatico-id">{n.id_neumatico_31}</td>
                      <td className="codigo-neumatico" title={etiquetaNeumatico(n)}>
                        {n.cod_neumatico_31}
                      </td>
                      <td>{n.estado_33 || '-'}</td>
                      <td className="marca-name">{n.marca_32}</td>
                      <td>{n.modelo_31 || '-'}</td>
                      <td>{n.medida_31 || '-'}</td>
                      <td className="neumatico-precio">{formatPrecio(n.precio_compra_31)}</td>
                      <td className="neumatico-precio">{formatReferencia(n.profundidad_nueva_31, 'mm')}</td>
                      <td className="neumatico-precio">{formatReferencia(n.presion_optima_31, 'PSI')}</td>
                      <td>{n.codigo_proveedor_31 || '-'}</td>
                      <td>{n.fecha_ingreso_31 ? String(n.fecha_ingreso_31).slice(0, 10) : '-'}</td>
                      <td className="actions">
                        <button
                          type="button"
                          className="btn-edit"
                          onClick={() => startEdit(n)}
                          title="Editar neumático"
                          aria-label={`Editar neumático ${n.cod_neumatico_31}`}
                        >
                          ✏️
                        </button>
                        <button
                          type="button"
                          className="btn-delete"
                          onClick={() => handleDelete(n.id_neumatico_31)}
                          title="Eliminar neumático"
                          aria-label={`Eliminar neumático ${n.cod_neumatico_31}`}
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

          {filteredAndSorted.length > 0 && (
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={filteredAndSorted.length}
              itemsPerPage={itemsPerPage}
              onPageChange={setCurrentPage}
            />
          )}
        </>
      )}
    </div>
  );
};

export default NeumaticoView;
