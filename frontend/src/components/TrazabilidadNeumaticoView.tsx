import React, { useEffect, useMemo, useState } from 'react';
import './BodegaView.css';
import './TrazabilidadNeumaticoView.css';
import './shared/phoneHeaderActions.css';
import Pagination from './shared/Pagination';
import SearchableSelect from './shared/SearchableSelect';
import * as XLSX from 'xlsx';
import { exportToExcel } from '../utils/exportUtils';
import { formatEnteroKm, parseEnteroKm } from '../utils/formatKm';
import { showConfirm, showDeleteConfirm, showError, showSuccess } from '../utils/swal';
import { apiFetch, apiUrl, openAuthenticatedBlob } from '../lib/apiClient';
import { reducirFotoLlanta } from '../lib/fotoLlanta';
import { esAppTelefono, tomarFotoTerreno } from '../lib/fotoCamara';
import { etiquetaNeumatico } from '../utils/neumaticoEtiqueta';
import { CAPACIDAD_TREN_DELANTERO, esTrenDelantero } from '../utils/trenNeumatico';
import {
  compararCodigoNeumatico,
  keywordsNeumatico,
  TSN_LEYENDA,
  prefijoTsnDeCodigo,
  permiteRepetirPosicion,
} from '../utils/codigoNeumatico';

interface Maestro {
  idtrazabilidad_76: number;
  folio_76?: string | null;
  idmaquina_76: number;
  idconductor_76: number;
  idtecnico_76: number;
  km_maquina_76: number;
  fecha_76: string;
  hora_76: string;
  observacion_76?: string | null;
  balanceo_76?: boolean;
  maquina_numinterno?: string;
  maquina_ppu?: string;
  conductor_nombre?: string;
  tecnico_nombre?: string;
}

interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

const ControlFoto: React.FC<{
  id: string;
  texto: string;
  onArchivo: (archivo: File) => void;
}> = ({ id, texto, onArchivo }) => {
  if (!esAppTelefono()) {
    return (
      <input
        id={id}
        className="form-input"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        onChange={(e) => {
          const archivo = e.target.files?.[0];
          if (archivo) onArchivo(archivo);
          e.target.value = '';
        }}
      />
    );
  }

  return (
    <button
      id={id}
      type="button"
      className="btn-primary tz-foto-camara"
      onClick={() => {
        void (async () => {
          try {
            const archivo = await tomarFotoTerreno();
            if (archivo) onArchivo(archivo);
          } catch (err) {
            await showError('Cámara', err instanceof Error ? err.message : 'No se pudo abrir la cámara');
          }
        })();
      }}
    >
      {texto}
    </button>
  );
};

const formatApiError = (data: ApiResponse, fallback: string): string => {
  const parts = [data.error, data.message].filter((p): p is string => Boolean(p && String(p).trim()));
  const uniq = [...new Set(parts)];
  return uniq.length ? uniq.join('\n\n') : fallback;
};

type PasoMovil = 'montaje' | 'rotacion' | 'llanta' | 'baja';

const PASOS_MOVIL: Array<{ id: PasoMovil; label: string }> = [
  { id: 'montaje', label: '1. Montaje' },
  { id: 'rotacion', label: '2. Rotación' },
  { id: 'llanta', label: '3. Llanta' },
  { id: 'baja', label: '4. Baja' },
];

const TrazabilidadNeumaticoView: React.FC = () => {
  const formRef = React.useRef<HTMLFormElement>(null);
  const [registros, setRegistros] = useState<Maestro[]>([]);
  const [maquinas, setMaquinas] = useState<
    Array<{ idmaquina_11: number; numinterno_11?: string; ppu_11?: string; estado_11?: boolean }>
  >([]);
  const [trabajadores, setTrabajadores] = useState<Array<{ idtrabajador_06: number; nombre_06: string; apaterno_06?: string; amaterno_06?: string; ruttrabajador_06?: string }>>([]);
  const [tecnicos, setTecnicos] = useState<Array<{ id_tecnico_21: number; nombres_21: string; a_paterno_21?: string; a_materno_21?: string }>>([]);
  const [tecnicoEdicion, setTecnicoEdicion] = useState<{ id: string; nombre: string } | null>(null);
  const [neumaticos, setNeumaticos] = useState<Array<{
    id_neumatico_31: number;
    cod_neumatico_31: string;
    marca_32?: string;
    modelo_31?: string | null;
    medida_31?: string | null;
    estado_33?: string | null;
    observaciones_31?: string | null;
    bloquea_ocupacion_31?: boolean;
  }>>([]);
  const [posiciones, setPosiciones] = useState<Array<{ idposicion_73: number; codigo_73: string; numero_73?: number | null }>>([]);
  const [patrones, setPatrones] = useState<Array<{ id_patron_35: number; codigo_patron_35: string }>>([]);
  const [llantas, setLlantas] = useState<Array<{ id_llanta_36: number; descripcion_llanta_36: string; codigo_36?: string }>>([]);
  const [danosNeu, setDanosNeu] = useState<Array<{ iddano_neumatico_74: number; codigo_74: string; orden_74?: number }>>([]);
  const [danosLla, setDanosLla] = useState<Array<{ iddano_llanta_75: number; codigo_75: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [pasoMovil, setPasoMovil] = useState<PasoMovil>('montaje');
  const [cabeceraAbierta, setCabeceraAbierta] = useState(true);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  const [idMaquina, setIdMaquina] = useState('');
  const [filtroMaquina, setFiltroMaquina] = useState<'todas' | 'sin' | 'con'>('todas');
  const [cubiertasPorMaquina, setCubiertasPorMaquina] = useState<Record<number, number>>({});
  const [idConductor, setIdConductor] = useState('');
  const [idTecnico, setIdTecnico] = useState('');
  const [km, setKm] = useState('0');
  const [fecha, setFecha] = useState(new Date().toISOString().slice(0, 10));
  const [hora, setHora] = useState(new Date().toTimeString().slice(0, 5));
  const [obs, setObs] = useState('');
  const [balanceo, setBalanceo] = useState(false);
  const [montajes, setMontajes] = useState<Array<{ idneumatico_77: number; idposicion_77: number; observacion_77: string }>>([]);
  const [rotaciones, setRotaciones] = useState<Array<{ idneumatico_78: number; idposicion_origen_78: number; idposicion_destino_78: number; idpatron_78: string; observacion_78: string }>>([]);
  const [detLlantas, setDetLlantas] = useState<
    Array<{
      idllanta_79: number;
      idposicion_79: number;
      iddano_llanta_79: string;
      observacion_79: string;
      fotoGuardada?: boolean;
      fotoBlob?: Blob;
      fotoBytes?: number;
      previewUrl?: string;
    }>
  >([]);
  const [bajas, setBajas] = useState<Array<{ idneumatico_80: number; iddano_neumatico_80: number; idposicion_80: number; observacion_80: string }>>([]);
  const [fotosBaja, setFotosBaja] = useState<Array<{
    iddano: number;
    fotoBlob?: Blob;
    fotoBytes?: number;
    previewUrl?: string;
    fotoGuardada?: boolean;
    confirmada: boolean;
  }>>([]);

  const [selNeuM, setSelNeuM] = useState('');
  const [selPosM, setSelPosM] = useState('');
  const [ocupacion, setOcupacion] = useState<{
    neumaticos: number[];
    posiciones: number[];
    enMaquina: number[];
    ubicaciones: Array<{ idneu: number; idpos: number | null; idmaq: number }>;
  }>({
    neumaticos: [],
    posiciones: [],
    enMaquina: [],
    ubicaciones: [],
  });
  const [selNeuR, setSelNeuR] = useState('');
  const [selOri, setSelOri] = useState('');
  const [selDes, setSelDes] = useState('');
  const [selPat, setSelPat] = useState('');
  const [selLla, setSelLla] = useState('');
  const [selPosL, setSelPosL] = useState('');
  const [selDanoL, setSelDanoL] = useState('');
  const [fotoBorrador, setFotoBorrador] = useState<Blob | null>(null);
  const [previewBorrador, setPreviewBorrador] = useState('');
  const [fotoConfirmada, setFotoConfirmada] = useState(false);
  const [planoAbierto, setPlanoAbierto] = useState(false);
  const [cambioFotoPos, setCambioFotoPos] = useState<number | null>(null);
  const [selNeuB, setSelNeuB] = useState('');
  const [selDanoN, setSelDanoN] = useState('');
  const [selPosB, setSelPosB] = useState('');

  const API = apiUrl('/trazabilidad-neumatico');

  const fetchAll = async () => {
    try {
      setLoading(true);
      setError('');
      const urls = [
        API,
        apiUrl('/maquinas?activo=1'),
        apiUrl('/trazabilidad-neumatico/maquinas-cubiertas'),
        apiUrl('/trabajadores'),
        apiUrl('/tecnicos?activo=1'),
        apiUrl('/neumaticos'),
        apiUrl('/posiciones-neumatico?activo=true'),
        apiUrl('/patrones-rotacion'),
        apiUrl('/llantas'),
        apiUrl('/tipos-dano-neumatico?activo=true'),
        apiUrl('/tipos-dano-llanta?activo=true'),
      ];
      const ress = await Promise.all(urls.map((u) => apiFetch(u)));
      const jsons = await Promise.all(ress.map((r) => r.json()));
      const [t, mq, cub, tr, te, ne, po, pa, ll, dn, dl] = jsons as ApiResponse<unknown[]>[];
      if (t.success && Array.isArray(t.data)) setRegistros(t.data as Maestro[]);
      else setError(t.error || 'Error al cargar intervenciones');
      if (mq.success && Array.isArray(mq.data)) setMaquinas(mq.data as typeof maquinas);
      if (cub.success && Array.isArray(cub.data)) {
        const mapa: Record<number, number> = {};
        (cub.data as Array<{ idmaquina_11: number; cubiertas: number }>).forEach((row) => {
          mapa[Number(row.idmaquina_11)] = Number(row.cubiertas) || 0;
        });
        setCubiertasPorMaquina(mapa);
      } else {
        setCubiertasPorMaquina({});
      }
      if (tr.success && Array.isArray(tr.data)) setTrabajadores(tr.data as typeof trabajadores);
      if (te.success && Array.isArray(te.data)) setTecnicos(te.data as typeof tecnicos);
      if (ne.success && Array.isArray(ne.data)) setNeumaticos(ne.data as typeof neumaticos);
      else setNeumaticos([]);
      if (po.success && Array.isArray(po.data)) setPosiciones(po.data as typeof posiciones);
      if (pa.success && Array.isArray(pa.data)) setPatrones(pa.data as typeof patrones);
      if (ll.success && Array.isArray(ll.data)) setLlantas(ll.data as typeof llantas);
      if (dn.success && Array.isArray(dn.data)) setDanosNeu(dn.data as typeof danosNeu);
      if (dl.success && Array.isArray(dl.data)) setDanosLla(dl.data as typeof danosLla);
    } catch {
      setError('Error de conexión con el servidor');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  useEffect(() => {
    if (!planoAbierto) return;
    const cerrarConEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPlanoAbierto(false);
    };
    document.addEventListener('keydown', cerrarConEscape);
    return () => document.removeEventListener('keydown', cerrarConEscape);
  }, [planoAbierto]);

  useEffect(() => {
    const loadOcupacion = async () => {
      if (!idMaquina) {
        setOcupacion({ neumaticos: [], posiciones: [], enMaquina: [], ubicaciones: [] });
        return;
      }
      try {
        const qs = new URLSearchParams({ idmaquina: idMaquina });
        if (editingId) qs.set('excluir', String(editingId));
        const res = await apiFetch(apiUrl(`/trazabilidad-neumatico/disponibilidad?${qs.toString()}`));
        const data: ApiResponse<{
          neumaticos: number[];
          posiciones: number[];
          enMaquina?: number[];
          ubicaciones?: Array<{ idneu: number; idpos: number | null; idmaq: number }>;
        }> = await res.json();
        if (data.success && data.data) {
          setOcupacion({
            neumaticos: (data.data.neumaticos || []).map(Number),
            posiciones: (data.data.posiciones || []).map(Number),
            enMaquina: (data.data.enMaquina || []).map(Number),
            ubicaciones: (data.data.ubicaciones || []).map((u) => ({
              idneu: Number(u.idneu),
              idpos: u.idpos == null ? null : Number(u.idpos),
              idmaq: Number(u.idmaq),
            })),
          });
        } else {
          console.error('Disponibilidad de montaje:', data.error || data.message);
          setOcupacion({ neumaticos: [], posiciones: [], enMaquina: [], ubicaciones: [] });
        }
      } catch (err) {
        console.error('Disponibilidad de montaje:', err);
        setOcupacion({ neumaticos: [], posiciones: [], enMaquina: [], ubicaciones: [] });
      }
    };
    void loadOcupacion();
  }, [idMaquina, editingId]);

  const pasoMovilRef = React.useRef(pasoMovil);
  const showFormRef = React.useRef(showForm);
  const cabeceraRef = React.useRef(cabeceraAbierta);
  const resetFormRef = React.useRef<() => void>(() => undefined);
  pasoMovilRef.current = pasoMovil;
  showFormRef.current = showForm;
  cabeceraRef.current = cabeceraAbierta;

  useEffect(() => {
    if (!showForm || !window.matchMedia('(max-width: 767px)').matches) return;
    window.history.pushState({ tzIntervencion: true }, '');
    const alVolver = () => {
      if (!showFormRef.current || !window.matchMedia('(max-width: 767px)').matches) return;
      if (cabeceraRef.current) {
        setCabeceraAbierta(false);
        window.history.pushState({ tzIntervencion: true }, '');
        return;
      }
      const orden: PasoMovil[] = ['montaje', 'rotacion', 'llanta', 'baja'];
      const indice = orden.indexOf(pasoMovilRef.current);
      if (indice > 0) {
        setPasoMovil(orden[indice - 1]);
        window.history.pushState({ tzIntervencion: true }, '');
        return;
      }
      void showConfirm(
        'Salir de la intervención',
        'La carga todavía no está guardada. Si sale, se pierde.',
        'Salir',
        'Seguir aquí'
      ).then((salir) => {
        if (salir) resetFormRef.current();
        else window.history.pushState({ tzIntervencion: true }, '');
      });
    };
    window.addEventListener('popstate', alVolver);
    return () => {
      window.removeEventListener('popstate', alVolver);
      if (window.history.state?.tzIntervencion) window.history.replaceState({}, '');
    };
  }, [showForm]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return registros.filter((r) =>
      [r.folio_76, r.maquina_ppu, r.maquina_numinterno, r.conductor_nombre, r.tecnico_nombre]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [registros, searchTerm]);

  const pageItems = filtered.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  const totalPages = Math.ceil(filtered.length / itemsPerPage) || 1;

  const maquinaOptions = useMemo(
    () =>
      maquinas
        .filter((m) => m.estado_11 !== false)
        .filter((m) => {
          const id = Number(m.idmaquina_11);
          if (editingId && String(id) === idMaquina) return true;
          const n = cubiertasPorMaquina[id] ?? 0;
          if (filtroMaquina === 'sin') return n === 0;
          if (filtroMaquina === 'con') return n > 0;
          return true;
        })
        .map((m) => {
          const n = cubiertasPorMaquina[Number(m.idmaquina_11)] ?? 0;
          const base = `${m.numinterno_11 || ''} ${m.ppu_11 || ''}`.trim();
          return {
            value: String(m.idmaquina_11),
            label: `${base} · ${n} ${n === 1 ? 'cubierta' : 'cubiertas'}`,
            keywords: `${m.numinterno_11 || ''} ${m.ppu_11 || ''} ${n}`,
          };
        }),
    [maquinas, filtroMaquina, cubiertasPorMaquina, editingId, idMaquina]
  );

  const cambiarFiltroMaquina = (valor: 'todas' | 'sin' | 'con') => {
    setFiltroMaquina(valor);
    if (!idMaquina || editingId) return;
    const n = cubiertasPorMaquina[Number(idMaquina)] ?? 0;
    const sigue =
      valor === 'todas' || (valor === 'sin' && n === 0) || (valor === 'con' && n > 0);
    if (!sigue) {
      setIdMaquina('');
      setSelNeuR('');
      setSelNeuB('');
      setSelPosL('');
    }
  };
  const tecnicoOptions = useMemo(() => {
    const opciones = tecnicos.map((t) => ({
      value: String(t.id_tecnico_21),
      label: `${t.nombres_21} ${t.a_paterno_21 || ''} ${t.a_materno_21 || ''}`.replace(/\s+/g, ' ').trim(),
    }));
    if (tecnicoEdicion?.nombre && !opciones.some((opcion) => opcion.value === tecnicoEdicion.id)) {
      opciones.unshift({
        value: tecnicoEdicion.id,
        label: `${tecnicoEdicion.nombre} (inactivo)`,
      });
    }
    return opciones;
  }, [tecnicos, tecnicoEdicion]);
  const conductorOptions = useMemo(
    () =>
      trabajadores.map((t) => {
        const nombre = `${t.apaterno_06 || ''} ${t.amaterno_06 || ''} ${t.nombre_06 || ''}`.replace(/\s+/g, ' ').trim();
        return {
          value: String(t.idtrabajador_06),
          label: t.ruttrabajador_06 ? `${nombre} - ${t.ruttrabajador_06}` : nombre,
        };
      }),
    [trabajadores]
  );
  const neuOptions = useMemo(
    () =>
      [...neumaticos]
        .sort((a, b) => compararCodigoNeumatico(a.cod_neumatico_31, b.cod_neumatico_31))
        .map((n) => ({
          value: String(n.id_neumatico_31),
          label: etiquetaNeumatico(n) || n.cod_neumatico_31,
          keywords: keywordsNeumatico(n),
        })),
    [neumaticos]
  );
  const posOptions = useMemo(
    () =>
      posiciones.map((p) => ({
        value: String(p.idposicion_73),
        label: `${p.numero_73 ? `(${p.numero_73}) ` : ''}${p.codigo_73}`,
      })),
    [posiciones]
  );
  const idsNeuEnCarga = useMemo(() => new Set(montajes.map((m) => m.idneumatico_77)), [montajes]);
  const idsPosEnCarga = useMemo(() => new Set(montajes.map((m) => m.idposicion_77)), [montajes]);
  const idsNeuOcupados = useMemo(() => new Set(ocupacion.neumaticos), [ocupacion.neumaticos]);
  const idsNeuEnMaquina = useMemo(() => {
    const ids = new Set(ocupacion.enMaquina);
    montajes.forEach((m) => ids.add(m.idneumatico_77));
    return ids;
  }, [ocupacion.enMaquina, montajes]);
  const idsPosOcupadas = useMemo(() => new Set(ocupacion.posiciones), [ocupacion.posiciones]);
  const idsPosDelanteras = useMemo(
    () =>
      new Set(
        posiciones
          .filter((p) => esTrenDelantero(p.codigo_73, p.numero_73))
          .map((p) => p.idposicion_73)
      ),
    [posiciones]
  );
  const countTrenDelantero =
    [...idsPosOcupadas].filter((id) => idsPosDelanteras.has(id)).length +
    [...idsPosEnCarga].filter((id) => idsPosDelanteras.has(id)).length;
  const trenDelanteroCompleto = countTrenDelantero >= CAPACIDAD_TREN_DELANTERO;

  const neuOptionsMontaje = useMemo(
    () =>
      neuOptions.filter((o) => {
        const id = Number(o.value);
        const neu = neumaticos.find((n) => n.id_neumatico_31 === id);
        if (permiteRepetirPosicion(neu)) return true;
        if (idsNeuEnCarga.has(id) || idsNeuOcupados.has(id)) return false;
        const est = String(neu?.estado_33 || '')
          .trim()
          .toUpperCase();
        if (est === 'USADO' || est === 'BAJA') return false;
        return true;
      }),
    [neuOptions, idsNeuEnCarga, idsNeuOcupados, neumaticos]
  );
  const neuOptionsEnMaquina = useMemo(
    () => neuOptions.filter((o) => idsNeuEnMaquina.has(Number(o.value))),
    [neuOptions, idsNeuEnMaquina]
  );
  const idsNeuEnOtraMaquina = useMemo(() => {
    const ids = new Set<number>();
    const idmaq = Number(idMaquina);
    ocupacion.ubicaciones.forEach((u) => {
      if (u.idmaq !== idmaq) ids.add(u.idneu);
    });
    return ids;
  }, [ocupacion.ubicaciones, idMaquina]);
  const patenteSinCubiertas = Boolean(idMaquina) && idsNeuEnMaquina.size === 0;
  const cubiertasMaquinaSel = idMaquina ? idsNeuEnMaquina.size : null;
  const leyendaCubiertas = (() => {
    if (cubiertasMaquinaSel != null) {
      if (cubiertasMaquinaSel === 0) {
        return {
          tono: 'sin' as const,
          texto:
            'Esta patente no tiene neumáticos asignados. Úsela para la primera carga, o si el bus es nuevo o usado y todavía no tiene cubiertas en el sistema.',
        };
      }
      const unidad = cubiertasMaquinaSel === 1 ? 'cubierta montada' : 'cubiertas montadas';
      return {
        tono: 'con' as const,
        texto: `Esta patente tiene ${cubiertasMaquinaSel} ${unidad} hoy. Puede rotar, dar de baja o montar sobre esas posiciones.`,
      };
    }
    if (filtroMaquina === 'sin') {
      return {
        tono: 'sin' as const,
        texto:
          'Sin neumáticos asignados: primera carga, o bus nuevo o usado que aún no tiene cubiertas en el sistema. En la lista, esas patentes aparecen con 0 cubiertas.',
      };
    }
    if (filtroMaquina === 'con') {
      return {
        tono: 'con' as const,
        texto:
          'Con neumáticos asignados: la patente ya tiene cubiertas montadas. El número junto a la patente indica cuántas tiene hoy.',
      };
    }
    return {
      tono: 'todas' as const,
      texto:
        'Todas las máquinas: el número junto a la patente indica cuántas cubiertas tiene montadas hoy. Si dice 0, es primera carga o un bus que aún no tiene cubiertas en el sistema.',
    };
  })();
  const posicionDerivadaBaja = (idNeu: number): number | null => {
    const rot = rotaciones.find((r) => r.idneumatico_78 === idNeu);
    if (rot) return rot.idposicion_destino_78;
    const mon = montajes.find((m) => m.idneumatico_77 === idNeu);
    if (mon) return mon.idposicion_77;
    const ub = ocupacion.ubicaciones.find((u) => u.idneu === idNeu && u.idmaq === Number(idMaquina));
    return ub?.idpos ?? null;
  };
  const neuOptionsBaja = useMemo(() => {
    const ya = new Set(bajas.map((b) => b.idneumatico_80));
    if (!patenteSinCubiertas) {
      return neuOptionsEnMaquina.filter((o) => !ya.has(Number(o.value)));
    }
    return neuOptions.filter((o) => {
      const id = Number(o.value);
      if (ya.has(id) || idsNeuEnOtraMaquina.has(id)) return false;
      const est = String(neumaticos.find((n) => n.id_neumatico_31 === id)?.estado_33 || '').trim().toUpperCase();
      return est !== 'BAJA' && est !== 'USADO';
    });
  }, [bajas, patenteSinCubiertas, neuOptionsEnMaquina, neuOptions, idsNeuEnOtraMaquina, neumaticos]);
  const posicionFijaBaja = selNeuB && !patenteSinCubiertas ? posicionDerivadaBaja(Number(selNeuB)) : null;
  const posOptionsBaja = useMemo(() => {
    const usadas = new Set(bajas.map((b) => b.idposicion_80));
    return posOptions.filter((o) => !usadas.has(Number(o.value)));
  }, [posOptions, bajas]);
  const danosBajaPresentes = useMemo(() => {
    const ids = [...new Set(bajas.map((b) => b.iddano_neumatico_80))];
    return ids
      .map((id) => danosNeu.find((d) => d.iddano_neumatico_74 === id))
      .filter((d): d is { iddano_neumatico_74: number; codigo_74: string; orden_74?: number } => Boolean(d))
      .sort((a, b) => (Number(a.orden_74) || 9999) - (Number(b.orden_74) || 9999));
  }, [bajas, danosNeu]);
  const mensajeNeuMaquina = !idMaquina
    ? 'Seleccione la patente en la cabecera'
    : neuOptionsEnMaquina.length === 0
      ? 'Esta patente no tiene cubiertas montadas. Si otra unidad prestó un neumático, informe a jefatura'
      : 'Ninguna cubierta de esta patente coincide';
  const mensajeNeuBaja = !idMaquina
    ? 'Seleccione la patente en la cabecera'
    : patenteSinCubiertas
      ? neuOptionsBaja.length === 0
        ? 'No hay cubiertas libres. Una cubierta montada en otra máquina se informa a jefatura'
        : 'Ninguna cubierta libre coincide'
      : mensajeNeuMaquina;
  const posOptionsLlanta = useMemo(() => {
    if (!idMaquina) return [];
    return posOptions.filter((o) => !detLlantas.some((l) => String(l.idposicion_79) === o.value));
  }, [idMaquina, posOptions, detLlantas]);
  const posOptionsMontaje = useMemo(
    () =>
      posOptions.filter((o) => {
        const id = Number(o.value);
        if (idsPosEnCarga.has(id) || idsPosOcupadas.has(id)) return false;
        if (trenDelanteroCompleto && idsPosDelanteras.has(id)) return false;
        return true;
      }),
    [posOptions, idsPosEnCarga, idsPosOcupadas, trenDelanteroCompleto, idsPosDelanteras]
  );
  const llantaOptions = useMemo(
    () =>
      llantas.map((l) => ({
        value: String(l.id_llanta_36),
        label: `${l.codigo_36 || ''} ${l.descripcion_llanta_36 || ''}`.trim(),
      })),
    [llantas]
  );
  const danoLlantaOptions = useMemo(
    () => danosLla.map((d) => ({ value: String(d.iddano_llanta_75), label: d.codigo_75 })),
    [danosLla]
  );
  const danosNeuOrdenados = useMemo(
    () =>
      [...danosNeu].sort(
        (a, b) => (Number(a.orden_74) || 9999) - (Number(b.orden_74) || 9999) || a.codigo_74.localeCompare(b.codigo_74, 'es')
      ),
    [danosNeu]
  );
  const danoNeuOptions = useMemo(
    () => danosNeuOrdenados.map((d) => ({ value: String(d.iddano_neumatico_74), label: d.codigo_74 })),
    [danosNeuOrdenados]
  );
  const bajasVista = useMemo(() => {
    const ordenDe = (idDano: number) =>
      Number(danosNeu.find((d) => d.iddano_neumatico_74 === idDano)?.orden_74) || 9999;
    return bajas
      .map((linea, indice) => ({ linea, indice }))
      .sort(
        (a, b) =>
          ordenDe(a.linea.iddano_neumatico_80) - ordenDe(b.linea.iddano_neumatico_80) || a.indice - b.indice
      );
  }, [bajas, danosNeu]);
  const patronOptions = useMemo(
    () => patrones.map((p) => ({ value: String(p.id_patron_35), label: p.codigo_patron_35 })),
    [patrones]
  );

  const resetForm = () => {
    setEditingId(null);
    setShowForm(false);
    setPasoMovil('montaje');
    setCabeceraAbierta(true);
    setIdMaquina('');
    setIdConductor('');
    setIdTecnico('');
    setTecnicoEdicion(null);
    setKm('0');
    setFecha(new Date().toISOString().slice(0, 10));
    setHora(new Date().toTimeString().slice(0, 5));
    setObs('');
    setBalanceo(false);
    setMontajes([]);
    setRotaciones([]);
    setDetLlantas([]);
    setBajas([]);
    setSelNeuM('');
    setSelPosM('');
    setSelNeuR('');
    setSelOri('');
    setSelDes('');
    setSelPat('');
    setSelLla('');
    setSelPosL('');
    setSelDanoL('');
    setFotoBorrador(null);
    setPreviewBorrador((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return '';
    });
    setFotoConfirmada(false);
    setCambioFotoPos(null);
    setSelNeuB('');
    setSelDanoN('');
    setSelPosB('');
    setFotosBaja((prev) => {
      prev.forEach((f) => {
        if (f.previewUrl && f.fotoBlob) URL.revokeObjectURL(f.previewUrl);
      });
      return [];
    });
    setError('');
  };
  resetFormRef.current = resetForm;

  const startEdit = async (id: number) => {
    const res = await apiFetch(`${API}/${id}`);
    const data: ApiResponse<{
      maestro: Maestro;
      montajes: typeof montajes;
      rotaciones: Array<typeof rotaciones[number] & { idpatron_78?: number | null }>;
      llantas: Array<typeof detLlantas[number] & { iddano_llanta_79?: number | null; foto_archivo_79?: string | null; foto_bytes_79?: number | null }>;
      bajas: Array<typeof bajas[number] & { foto_archivo_81?: string | null; foto_bytes_81?: number | null }>;
    }> = await res.json();
    if (!data.success || !data.data) {
      await showError('Error', data.error || 'No se pudo cargar');
      return;
    }
    const { maestro } = data.data;
    setEditingId(id);
    setPasoMovil('montaje');
    setCabeceraAbierta(true);
    setFiltroMaquina('todas');
    setIdMaquina(String(maestro.idmaquina_76));
    setIdConductor(String(maestro.idconductor_76));
    setIdTecnico(String(maestro.idtecnico_76));
    setTecnicoEdicion({
      id: String(maestro.idtecnico_76),
      nombre: maestro.tecnico_nombre || '',
    });
    setKm(formatEnteroKm(maestro.km_maquina_76));
    setFecha(String(maestro.fecha_76).slice(0, 10));
    setHora(String(maestro.hora_76 || '').slice(0, 5));
    setObs(maestro.observacion_76 || '');
    setBalanceo(maestro.balanceo_76 === true);
    setMontajes(
      (data.data.montajes || []).map((x) => ({
        idneumatico_77: x.idneumatico_77,
        idposicion_77: x.idposicion_77,
        observacion_77: x.observacion_77 || '',
      }))
    );
    setRotaciones(
      (data.data.rotaciones || []).map((x) => ({
        idneumatico_78: x.idneumatico_78,
        idposicion_origen_78: x.idposicion_origen_78,
        idposicion_destino_78: x.idposicion_destino_78,
        idpatron_78: x.idpatron_78 ? String(x.idpatron_78) : '',
        observacion_78: x.observacion_78 || '',
      }))
    );
    setDetLlantas(
      (data.data.llantas || []).map((x) => ({
        idllanta_79: x.idllanta_79,
        idposicion_79: Number(x.idposicion_79) || 0,
        iddano_llanta_79: x.iddano_llanta_79 ? String(x.iddano_llanta_79) : '',
        observacion_79: x.observacion_79 || '',
        fotoGuardada: Boolean(x.foto_archivo_79),
        fotoBytes: x.foto_bytes_79 ? Number(x.foto_bytes_79) : undefined,
      }))
    );
    const bajasCargadas = (data.data.bajas || []).map((x) => ({
      idneumatico_80: x.idneumatico_80,
      iddano_neumatico_80: x.iddano_neumatico_80,
      idposicion_80: Number(x.idposicion_80) || 0,
      observacion_80: x.observacion_80 || '',
    }));
    setBajas(bajasCargadas);
    const fotosPorDano = new Map<number, { foto_archivo_81?: string | null; foto_bytes_81?: number | null }>();
    (data.data.bajas || []).forEach((x) => {
      if (!fotosPorDano.has(x.iddano_neumatico_80)) {
        fotosPorDano.set(x.iddano_neumatico_80, { foto_archivo_81: x.foto_archivo_81, foto_bytes_81: x.foto_bytes_81 });
      }
    });
    setFotosBaja(
      [...fotosPorDano.entries()].map(([iddano, foto]) => ({
        iddano,
        fotoGuardada: Boolean(foto.foto_archivo_81),
        fotoBytes: foto.foto_bytes_81 ? Number(foto.foto_bytes_81) : undefined,
        confirmada: Boolean(foto.foto_archivo_81),
      }))
    );
    setShowForm(true);
    const conFoto = (data.data.llantas || []).filter((x) => x.foto_archivo_79 && x.idposicion_79);
    for (const linea of conFoto) {
      const resFoto = await apiFetch(`${API}/${id}/llantas/${linea.idposicion_79}/foto-mini`);
      if (!resFoto.ok) continue;
      const blob = await resFoto.blob();
      const url = URL.createObjectURL(blob);
      setDetLlantas((prev) =>
        prev.map((l) => (l.idposicion_79 === Number(linea.idposicion_79) ? { ...l, previewUrl: url, fotoGuardada: true } : l))
      );
    }
    for (const [iddano, foto] of fotosPorDano) {
      if (!foto.foto_archivo_81) continue;
      const resFoto = await apiFetch(`${API}/${id}/bajas/${iddano}/foto-mini`);
      if (!resFoto.ok) continue;
      const blob = await resFoto.blob();
      const url = URL.createObjectURL(blob);
      setFotosBaja((prev) => prev.map((f) => (f.iddano === iddano ? { ...f, previewUrl: url, fotoGuardada: true } : f)));
    }
  };

  const prepararFoto = async (archivo: File | undefined, posicionCambio?: number) => {
    if (!archivo) return;
    try {
      const blob = await reducirFotoLlanta(archivo);
      const url = URL.createObjectURL(blob);
      if (posicionCambio) {
        setDetLlantas((prev) =>
          prev.map((l) => {
            if (l.idposicion_79 !== posicionCambio) return l;
            if (l.previewUrl && l.fotoBlob) URL.revokeObjectURL(l.previewUrl);
            return { ...l, fotoBlob: blob, fotoBytes: blob.size, previewUrl: url, fotoGuardada: false };
          })
        );
        setCambioFotoPos(null);
        return;
      }
      setPreviewBorrador((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
      setFotoBorrador(blob);
      setFotoConfirmada(false);
    } catch (err) {
      await showError('Foto', err instanceof Error ? err.message : 'No se pudo preparar la foto');
    }
  };

  const subirFotosPendientes = async (idActa: number): Promise<string[]> => {
    const fallidas: string[] = [];
    for (const linea of detLlantas) {
      if (!linea.iddano_llanta_79 || !linea.fotoBlob) continue;
      const datos = new FormData();
      datos.append('foto', linea.fotoBlob, `${posLabel(linea.idposicion_79)}.jpg`);
      try {
        const res = await apiFetch(`${API}/${idActa}/llantas/${linea.idposicion_79}/foto`, {
          method: 'POST',
          body: datos,
        });
        const data: ApiResponse = await res.json();
        if (!data.success) fallidas.push(posLabel(linea.idposicion_79));
        else {
          setDetLlantas((prev) =>
            prev.map((l) =>
              l.idposicion_79 === linea.idposicion_79
                ? { ...l, fotoGuardada: true, fotoBytes: l.fotoBytes || l.fotoBlob?.size, fotoBlob: undefined }
                : l
            )
          );
        }
      } catch {
        fallidas.push(posLabel(linea.idposicion_79));
      }
    }
    for (const foto of fotosBaja) {
      if (!foto.fotoBlob) continue;
      const datos = new FormData();
      const codigo = danosNeu.find((d) => d.iddano_neumatico_74 === foto.iddano)?.codigo_74 || String(foto.iddano);
      datos.append('foto', foto.fotoBlob, `${codigo}.jpg`);
      try {
        const res = await apiFetch(`${API}/${idActa}/bajas/${foto.iddano}/foto`, { method: 'POST', body: datos });
        const data: ApiResponse = await res.json();
        if (!data.success) fallidas.push(codigo);
        else {
          setFotosBaja((prev) =>
            prev.map((f) =>
              f.iddano === foto.iddano
                ? { ...f, fotoGuardada: true, fotoBytes: f.fotoBytes || f.fotoBlob?.size, fotoBlob: undefined, confirmada: true }
                : f
            )
          );
        }
      } catch {
        fallidas.push(codigo);
      }
    }
    return fallidas;
  };

  const prepararFotoBaja = async (iddano: number, archivo: File | undefined) => {
    if (!archivo) return;
    try {
      const blob = await reducirFotoLlanta(archivo);
      const url = URL.createObjectURL(blob);
      setFotosBaja((prev) => {
        const actual = prev.find((f) => f.iddano === iddano);
        if (actual?.previewUrl && actual.fotoBlob) URL.revokeObjectURL(actual.previewUrl);
        const siguiente = {
          iddano,
          fotoBlob: blob,
          fotoBytes: blob.size,
          previewUrl: url,
          fotoGuardada: false,
          confirmada: false,
        };
        if (!actual) return [...prev, siguiente];
        return prev.map((f) => (f.iddano === iddano ? siguiente : f));
      });
    } catch (err) {
      await showError('Foto', err instanceof Error ? err.message : 'No se pudo preparar la foto');
    }
  };

  const reintentarLinea = async () => {
    if (!editingId) {
      await showError('Foto', 'Guarde el acta y luego reintente la foto.');
      return;
    }
    const fallidas = await subirFotosPendientes(editingId);
    if (fallidas.length) await showError('Foto pendiente', `Todavía no se pudo subir: ${fallidas.join(', ')}`);
    else await showSuccess('Foto', 'La foto quedó guardada');
  };

  const payload = () => ({
    idmaquina_76: Number(idMaquina),
    idconductor_76: Number(idConductor),
    idtecnico_76: Number(idTecnico),
    km_maquina_76: parseEnteroKm(km) ?? 0,
    fecha_76: fecha,
    hora_76: hora.length === 5 ? `${hora}:00` : hora,
    observacion_76: obs.trim() || null,
    balanceo_76: balanceo,
    montajes,
    rotaciones: rotaciones.map((r) => ({
      ...r,
      idpatron_78: r.idpatron_78 ? Number(r.idpatron_78) : null,
    })),
    llantas: detLlantas.map((l) => ({
      idllanta_79: l.idllanta_79,
      idposicion_79: l.idposicion_79,
      iddano_llanta_79: l.iddano_llanta_79 ? Number(l.iddano_llanta_79) : null,
      observacion_79: l.observacion_79,
    })),
    bajas,
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idMaquina || !idConductor || !idTecnico) {
      setCabeceraAbierta(true);
      await showError('Validación', 'Máquina, conductor y técnico son requeridos');
      return;
    }
    if (parseEnteroKm(km) == null) {
      setCabeceraAbierta(true);
      await showError('Validación', 'El odómetro es requerido');
      return;
    }
    if (montajes.length + rotaciones.length + detLlantas.length + bajas.length < 1) {
      setPasoMovil('montaje');
      await showError('Validación', 'Cargue al menos una línea en algún detalle');
      return;
    }
    if (montajes.some((m) => !m.idneumatico_77 || !m.idposicion_77)) {
      setPasoMovil('montaje');
      await showError('Montaje', 'Cada línea debe tener N° Fuego y posición (ej. T2612 en L1 IZQ y T260 en el otro lado)');
      return;
    }
    if (detLlantas.some((l) => !l.idposicion_79)) {
      setPasoMovil('llanta');
      await showError('Llanta', 'Cada línea de llanta debe indicar la posición del bus. Quite la línea antigua y vuelva a agregarla con posición.');
      return;
    }
    if (detLlantas.some((l) => l.iddano_llanta_79 && !l.fotoGuardada && !l.fotoBlob)) {
      setPasoMovil('llanta');
      await showError('Llanta', 'Cada llanta con daño necesita la foto. Tómela, revise la vista previa y vuelva a guardar.');
      return;
    }
    if (bajas.some((b) => !b.idposicion_80)) {
      setPasoMovil('baja');
      await showError('Baja', 'Cada baja debe indicar la posición. Quite la línea antigua y vuelva a agregarla con posición.');
      return;
    }
    const fotoPendiente = danosBajaPresentes.find((d) => {
      const foto = fotosBaja.find((f) => f.iddano === d.iddano_neumatico_74);
      return !foto?.fotoGuardada && !foto?.fotoBlob;
    });
    if (fotoPendiente) {
      setPasoMovil('baja');
      await showError('Baja', `El daño ${fotoPendiente.codigo_74} necesita una foto. Dos cubiertas con el mismo daño comparten esa foto.`);
      return;
    }
    const fotoSinConfirmar = danosBajaPresentes.find((d) => {
      const foto = fotosBaja.find((f) => f.iddano === d.iddano_neumatico_74);
      return Boolean(foto?.fotoBlob) && !foto?.confirmada;
    });
    if (fotoSinConfirmar) {
      setPasoMovil('baja');
      await showError('Baja', `Confirme que el daño ${fotoSinConfirmar.codigo_74} se ve en la foto.`);
      return;
    }
    const montajesDel = montajes.filter((m) => idsPosDelanteras.has(m.idposicion_77)).length;
    const ocupadasDel = [...idsPosOcupadas].filter((id) => idsPosDelanteras.has(id)).length;
    if (ocupadasDel + montajesDel > CAPACIDAD_TREN_DELANTERO) {
      setPasoMovil('montaje');
      await showError(
        'Tren delantero',
        'El tren delantero solo admite 2 neumáticos; no se puede cargar un tercero'
      );
      return;
    }
    try {
      setSaving(true);
      const res = await apiFetch(editingId ? `${API}/${editingId}` : API, {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload()),
      });
      const data: ApiResponse<Maestro> = await res.json();
      if (data.success) {
        const idActa = editingId || data.data?.idtrazabilidad_76;
        const fallidas = idActa ? await subirFotosPendientes(idActa) : [];
        await fetchAll();
        if (fallidas.length) {
          if (idActa) {
            setEditingId(idActa);
            setShowForm(true);
          }
          await showError(
            'Foto pendiente',
            `El acta quedó guardada. No se pudo subir la foto de ${fallidas.join(', ')}. Use Reintentar en esa línea.`
          );
          return;
        }
        resetForm();
        await showSuccess('Listo', data.message || 'Intervención guardada');
      } else {
        await showError('Error', formatApiError(data, 'No se pudo guardar'));
      }
    } catch {
      await showError('Error', 'Error de conexión');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!(await showDeleteConfirm('esta intervención'))) return;
    const res = await apiFetch(`${API}/${id}`, { method: 'DELETE' });
    const data: ApiResponse = await res.json();
    if (data.success) {
      await fetchAll();
      await showSuccess('Listo', 'Eliminada');
    } else await showError('Error', data.error || 'No se pudo eliminar');
  };

  const neuById = (id: number) => neumaticos.find((n) => n.id_neumatico_31 === id);
  const neuLabel = (id: number) => {
    const n = neuById(id);
    return n ? etiquetaNeumatico(n) : String(id);
  };
  const neuMarca = (id: number) => {
    const n = neuById(id);
    if (!n) return '—';
    const marca = [n.marca_32, n.modelo_31, n.medida_31].filter(Boolean).join(' ');
    if (marca) return marca;
    const prefijo = prefijoTsnDeCodigo(n.cod_neumatico_31);
    return (prefijo && TSN_LEYENDA[prefijo]) || n.observaciones_31 || '—';
  };
  const posLabel = (id: number) => posiciones.find((p) => p.idposicion_73 === id)?.codigo_73 || String(id);
  const llantaLabel = (id: number) => {
    const l = llantas.find((x) => x.id_llanta_36 === id);
    return l ? `${l.codigo_36 || ''} ${l.descripcion_llanta_36 || ''}`.trim() : String(id);
  };
  const pesoFoto = (bytes?: number) => {
    if (!bytes || bytes <= 0) return '';
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  };
  const danoLlaLabel = (id: string) =>
    id ? danosLla.find((d) => String(d.iddano_llanta_75) === id)?.codigo_75 || id : 'Nueva';
  const danoNeuLabel = (id: number) =>
    danosNeu.find((d) => d.iddano_neumatico_74 === id)?.codigo_74 || String(id);
  const patronLabel = (id: string) =>
    id ? patrones.find((p) => String(p.id_patron_35) === id)?.codigo_patron_35 || id : '—';

  const addMontaje = async () => {
    if (!selNeuM || !selPosM) {
      await showError('Detalle montaje', 'Seleccione neumático y posición');
      return;
    }
    const idNeu = Number(selNeuM);
    const idPos = Number(selPosM);
    const repetible = permiteRepetirPosicion(neuById(idNeu));
    if (!repetible && idsNeuEnCarga.has(idNeu)) {
      await showError('N° Fuego', `${neuLabel(idNeu)} ya está en esta carga. Un neumático no puede ir a dos posiciones.`);
      return;
    }
    if (idsPosEnCarga.has(idPos)) {
      await showError('Posición', `${posLabel(idPos)} ya tiene una cubierta en esta carga. No se puede repetir.`);
      return;
    }
    if (!repetible && idsNeuOcupados.has(idNeu)) {
      await showError('N° Fuego', `${neuLabel(idNeu)} ya está montado o dado de baja. No está disponible.`);
      return;
    }
    if (idsPosOcupadas.has(idPos)) {
      await showError('Posición', `${posLabel(idPos)} ya está ocupada en esta máquina.`);
      return;
    }
    if (idsPosDelanteras.has(idPos) && countTrenDelantero >= CAPACIDAD_TREN_DELANTERO) {
      await showError(
        'Tren delantero',
        'El tren delantero ya tiene 2 neumáticos. No se puede cargar un tercero en ese eje.'
      );
      return;
    }
    setMontajes((p) => [...p, { idneumatico_77: idNeu, idposicion_77: idPos, observacion_77: '' }]);
    setSelNeuM('');
    setSelPosM('');
  };

  const addRotacion = async () => {
    if (!idMaquina) {
      await showError('Rotación', 'Seleccione la patente en la cabecera');
      return;
    }
    if (!selNeuR || !selOri || !selDes) {
      await showError('Detalle rotación', 'Seleccione neumático, origen y destino');
      return;
    }
    if (!idsNeuEnMaquina.has(Number(selNeuR))) {
      await showError(
        'Rotación',
        'Esa cubierta no está montada en esta patente. Si otra unidad la prestó, informe a jefatura.'
      );
      return;
    }
    if (selOri === selDes) {
      await showError('Detalle rotación', 'Origen y destino deben ser distintos');
      return;
    }
    setRotaciones((p) => [
      ...p,
      {
        idneumatico_78: Number(selNeuR),
        idposicion_origen_78: Number(selOri),
        idposicion_destino_78: Number(selDes),
        idpatron_78: selPat,
        observacion_78: '',
      },
    ]);
    setSelNeuR('');
    setSelOri('');
    setSelDes('');
    setSelPat('');
  };

  const addLlanta = async () => {
    if (!idMaquina) {
      await showError('Llanta', 'Seleccione la patente en la cabecera');
      return;
    }
    if (!selLla || !selPosL) {
      await showError('Detalle llanta', 'Seleccione la llanta y la posición del bus');
      return;
    }
    if (detLlantas.some((l) => l.idposicion_79 === Number(selPosL))) {
      await showError('Llanta', `${posLabel(Number(selPosL))} ya tiene una línea de llanta en esta acta.`);
      return;
    }
    if (!posOptionsLlanta.some((o) => o.value === selPosL)) {
      await showError('Llanta', 'Elija una posición del plano de esta patente.');
      return;
    }
    if (selDanoL && (!fotoBorrador || !fotoConfirmada)) {
      await showError('Foto', 'La llanta con daño necesita la foto. Revise la vista previa y confirme que el daño se ve.');
      return;
    }
    setDetLlantas((p) => [
      ...p,
      {
        idllanta_79: Number(selLla),
        idposicion_79: Number(selPosL),
        iddano_llanta_79: selDanoL,
        observacion_79: '',
        fotoBlob: selDanoL ? fotoBorrador || undefined : undefined,
        fotoBytes: selDanoL ? fotoBorrador?.size : undefined,
        previewUrl: selDanoL ? previewBorrador || undefined : undefined,
        fotoGuardada: false,
      },
    ]);
    setSelLla('');
    setSelPosL('');
    setSelDanoL('');
    setFotoBorrador(null);
    setPreviewBorrador('');
    setFotoConfirmada(false);
  };

  const addBaja = async () => {
    if (!idMaquina) {
      await showError('Baja', 'Seleccione la patente en la cabecera');
      return;
    }
    if (!selNeuB || !selDanoN) {
      await showError('Detalle baja', 'Seleccione neumático y tipo de daño');
      return;
    }
    const idNeu = Number(selNeuB);
    const idDano = Number(selDanoN);
    if (bajas.some((b) => b.idneumatico_80 === idNeu)) {
      await showError('Baja', 'Esa cubierta ya está en esta baja');
      return;
    }
    if (!patenteSinCubiertas && !idsNeuEnMaquina.has(idNeu)) {
      await showError(
        'Baja',
        'Esa cubierta no está montada en esta patente. Si otra unidad la prestó, informe a jefatura.'
      );
      return;
    }
    if (patenteSinCubiertas && !neuOptionsBaja.some((o) => Number(o.value) === idNeu)) {
      await showError(
        'Baja',
        'Esa cubierta no está libre. Si está montada en otra máquina, informe a jefatura.'
      );
      return;
    }
    const idPos = posicionFijaBaja || Number(selPosB);
    if (!idPos) {
      await showError('Baja', 'Indique la posición del plano, P1 a P9');
      return;
    }
    if (bajas.some((b) => b.idposicion_80 === idPos)) {
      await showError('Baja', 'Esa posición ya está en otra línea de baja');
      return;
    }
    setBajas((p) => [
      ...p,
      { idneumatico_80: idNeu, iddano_neumatico_80: idDano, idposicion_80: idPos, observacion_80: '' },
    ]);
    setFotosBaja((prev) => (prev.some((f) => f.iddano === idDano) ? prev : [...prev, { iddano: idDano, confirmada: false }]));
    setSelNeuB('');
    setSelDanoN('');
    setSelPosB('');
  };

  const quitarBaja = (indice: number) => {
    setBajas((prev) => {
      const siguiente = prev.filter((_, j) => j !== indice);
      const quedan = new Set(siguiente.map((b) => b.iddano_neumatico_80));
      setFotosBaja((fotos) => {
        fotos.forEach((f) => {
          if (!quedan.has(f.iddano) && f.previewUrl && f.fotoBlob) URL.revokeObjectURL(f.previewUrl);
        });
        return fotos.filter((f) => quedan.has(f.iddano));
      });
      return siguiente;
    });
  };

  const abrirActaPdf = async (id: number) => {
    try {
      await openAuthenticatedBlob(`/trazabilidad-neumatico/${id}/acta-pdf`);
    } catch (err) {
      await showError('Acta PDF', err instanceof Error ? err.message : 'No se pudo generar el acta');
    }
  };

  const exportarActaExcel = async (id: number, folio?: string | null) => {
    try {
      const res = await apiFetch(`${API}/${id}`);
      const data: ApiResponse<{
        maestro: Maestro;
        montajes: Array<{ neumatico_codigo?: string; neumatico_marca?: string; posicion_codigo?: string }>;
        rotaciones: Array<{
          neumatico_codigo?: string;
          neumatico_marca?: string;
          posicion_origen_codigo?: string;
          posicion_destino_codigo?: string;
          patron_codigo?: string;
        }>;
        llantas: Array<{
          llanta_codigo?: string;
          llanta_descripcion?: string;
          posicion_codigo?: string;
          dano_codigo?: string;
          foto_archivo_79?: string | null;
        }>;
        bajas: Array<{
          neumatico_codigo?: string;
          neumatico_marca?: string;
          dano_codigo?: string;
          posicion_codigo?: string;
          foto_archivo_81?: string | null;
        }>;
      }> = await res.json();
      if (!data.success || !data.data) {
        await showError('Acta Excel', data.error || 'No se pudo cargar la intervención');
        return;
      }
      const { maestro, montajes, rotaciones, llantas, bajas } = data.data;
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet([
          {
            Folio: maestro.folio_76,
            Fecha: String(maestro.fecha_76).slice(0, 10),
            Hora: String(maestro.hora_76 || '').slice(0, 5),
            Máquina: `${maestro.maquina_numinterno || ''} ${maestro.maquina_ppu || ''}`.trim(),
            Odómetro: formatEnteroKm(maestro.km_maquina_76),
            Conductor: maestro.conductor_nombre,
            Técnico: maestro.tecnico_nombre,
            Balanceo: maestro.balanceo_76 ? 'SÍ' : 'NO',
            Observación: maestro.observacion_76 || '',
          },
        ]),
        'Cabecera'
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          montajes.length
            ? montajes.map((x) => ({
                Neumático: x.neumatico_codigo,
                Marca: x.neumatico_marca,
                Posición: x.posicion_codigo,
              }))
            : [{ Neumático: 'Sin líneas' }]
        ),
        'Montaje'
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          rotaciones.length
            ? rotaciones.map((x) => ({
                Neumático: x.neumatico_codigo,
                Marca: x.neumatico_marca,
                Origen: x.posicion_origen_codigo,
                Destino: x.posicion_destino_codigo,
                Patrón: x.patron_codigo || '',
              }))
            : [{ Neumático: 'Sin líneas' }]
        ),
        'Rotación'
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          llantas.length
            ? llantas.map((x) => ({
                Llanta: x.llanta_codigo || x.llanta_descripcion,
                Posición: x.posicion_codigo || '',
                Daño: x.dano_codigo || '',
                Foto: x.foto_archivo_79 ? 'Sí' : 'No',
              }))
            : [{ Llanta: 'Sin líneas' }]
        ),
        'Llanta'
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          bajas.length
            ? bajas.map((x) => ({
                Neumático: x.neumatico_codigo,
                Marca: x.neumatico_marca,
                Posición: x.posicion_codigo || '',
                Daño: x.dano_codigo,
                Foto: x.foto_archivo_81 ? 'Sí' : 'No',
              }))
            : [{ Neumático: 'Sin líneas' }]
        ),
        'Baja'
      );
      XLSX.writeFile(wb, `acta_${(folio || maestro.folio_76 || id).toString().replace(/[^\w-]/g, '_')}.xlsx`);
      await showSuccess('Acta Excel', 'Se descargó el archivo con cabecera y las 4 grillas.');
    } catch (err) {
      await showError('Acta Excel', err instanceof Error ? err.message : 'No se pudo exportar el acta');
    }
  };

  return (
    <div className="bodega-view">
      <div className="view-header phone-view-header">
        <h2>📝 Trazabilidad de neumáticos</h2>
        <div className="phone-header-actions">
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              resetForm();
              setShowForm(true);
              setPasoMovil('montaje');
              setCabeceraAbierta(true);
              void (async () => {
                try {
                  const res = await apiFetch(apiUrl('/neumaticos'));
                  const ne: ApiResponse<typeof neumaticos> = await res.json();
                  if (ne.success && Array.isArray(ne.data)) setNeumaticos(ne.data as typeof neumaticos);
                } catch {
                  /* el combo queda vacío y el emptyMessage lo explica */
                }
              })();
            }}
          >
            Nueva intervención
          </button>
          <button type="button" className="btn-primary" style={{ backgroundColor: '#28a745' }} disabled={!showForm || saving} onClick={() => formRef.current?.requestSubmit()}>
            {saving ? 'Guardando...' : 'Guardar'}
          </button>
          <button
            type="button"
            className="btn-primary"
            style={{ backgroundColor: '#17a2b8' }}
            onClick={() =>
              exportToExcel(
                filtered.map((r) => ({
                  Folio: r.folio_76,
                  PPU: r.maquina_ppu,
                  Interno: r.maquina_numinterno,
                  KM: formatEnteroKm(r.km_maquina_76),
                  Balanceo: r.balanceo_76 ? 'SÍ' : 'NO',
                  Fecha: r.fecha_76,
                  Conductor: r.conductor_nombre,
                  Técnico: r.tecnico_nombre,
                })),
                'trazabilidad_neumatico',
                'Trazabilidad'
              )
            }
          >
            Exportar
          </button>
          <button type="button" className="btn-secondary" onClick={resetForm}>Cancelar</button>
        </div>
      </div>

      {error && <div role="alert" style={{ padding: '1rem', marginBottom: '1rem', background: '#FEE2E2', color: '#991B1B', borderRadius: 8 }}>{error}</div>}

      {showForm && (
        <form ref={formRef} className="form-container" onSubmit={handleSave}>
          <h3>{editingId ? 'Editar intervención' : 'Nueva intervención'}</h3>
          <p style={{ marginTop: 0, color: '#555' }}>
            Complete la cabecera y agregue al menos una línea en alguna de las 4 grillas de detalle.
          </p>

          <div className="tz-movil-barra">
            <p className="tz-movil-resumen">
              <strong>
                {(() => {
                  const maq = maquinas.find((m) => String(m.idmaquina_11) === idMaquina);
                  return maq ? `${maq.numinterno_11 || ''} ${maq.ppu_11 || ''}`.trim() : 'Sin patente';
                })()}
              </strong>
              <span>{km || '0'} km</span>
              <span>{fecha}</span>
            </p>
            <button
              type="button"
              className="btn-secondary"
              aria-expanded={cabeceraAbierta}
              onClick={() => setCabeceraAbierta((abierta) => !abierta)}
            >
              {cabeceraAbierta ? 'Ocultar cabecera' : 'Editar cabecera'}
            </button>
          </div>

          <div className={`tz-cabecera-campos${cabeceraAbierta ? ' is-open' : ''}`}>
          <div className="tz-maestro-row">
            <div className="form-group">
              <label htmlFor="tz-filtro-maq">Cubiertas asignadas</label>
              <select
                id="tz-filtro-maq"
                className="form-input"
                value={filtroMaquina}
                onChange={(e) => cambiarFiltroMaquina(e.target.value as 'todas' | 'sin' | 'con')}
                aria-describedby="tz-filtro-maq-hint"
              >
                <option value="todas">Todas las máquinas</option>
                <option value="sin">Sin neumáticos asignados</option>
                <option value="con">Con neumáticos asignados</option>
              </select>
            </div>
            <div className="form-group">
              <label htmlFor="tz-maq">Máquina *</label>
              <SearchableSelect
                id="tz-maq"
                value={idMaquina}
                onChange={(v) => {
                  setIdMaquina(v);
                  setSelNeuR('');
                  setSelNeuB('');
                  setSelPosL('');
                }}
                options={maquinaOptions}
                placeholder="Buscar patente o interno..."
                required
                emptyMessage="Sin máquinas"
              />
            </div>
            <div className="form-group">
              <label htmlFor="tz-cond">Conductor *</label>
              <SearchableSelect id="tz-cond" value={idConductor} onChange={setIdConductor} options={conductorOptions} placeholder="Buscar apellido o RUT..." required emptyMessage="Sin conductores" />
            </div>
            <div className="form-group">
              <label htmlFor="tz-tec">Técnico *</label>
              <SearchableSelect id="tz-tec" value={idTecnico} onChange={setIdTecnico} options={tecnicoOptions} placeholder="Buscar técnico..." required emptyMessage="Sin técnicos" />
            </div>
          </div>
          <p
            id="tz-filtro-maq-hint"
            className={`tz-filtro-hint tz-filtro-hint--${leyendaCubiertas.tono}`}
            role="status"
            aria-live="polite"
          >
            {leyendaCubiertas.texto}
          </p>

          <div className="tz-maestro-meta">
            <div className="form-group">
              <label htmlFor="tz-km">Odómetro *</label>
              <input
                id="tz-km"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                className="form-input"
                value={km}
                onChange={(e) => setKm(formatEnteroKm(e.target.value))}
                placeholder="1.563.639"
                required
                title="Se muestra con puntos; se guarda el entero"
              />
            </div>
            <div className="form-group">
              <label htmlFor="tz-fecha">Fecha *</label>
              <input id="tz-fecha" type="date" className="form-input" value={fecha} onChange={(e) => setFecha(e.target.value)} required />
            </div>
            <div className="form-group">
              <label htmlFor="tz-hora">Hora *</label>
              <input id="tz-hora" type="time" className="form-input" value={hora} onChange={(e) => setHora(e.target.value)} required />
            </div>
            <div className="form-group">
              <label htmlFor="tz-obs">Observación</label>
              <input id="tz-obs" className="form-input" value={obs} onChange={(e) => setObs(e.target.value)} maxLength={500} />
            </div>
            <label className="tz-balanceo" htmlFor="tz-balanceo">
              <input
                id="tz-balanceo"
                type="checkbox"
                checked={balanceo}
                onChange={(e) => setBalanceo(e.target.checked)}
              />
              Balanceo
            </label>
          </div>
          </div>

          <div className="tz-paso-menu" role="tablist" aria-label="Secciones de la intervención">
            {PASOS_MOVIL.map((paso) => {
              const cantidad =
                paso.id === 'montaje'
                  ? montajes.length
                  : paso.id === 'rotacion'
                    ? rotaciones.length
                    : paso.id === 'llanta'
                      ? detLlantas.length
                      : bajas.length;
              return (
                <button
                  key={paso.id}
                  type="button"
                  role="tab"
                  id={`tz-tab-${paso.id}`}
                  aria-selected={pasoMovil === paso.id}
                  aria-controls={`tz-panel-${paso.id}`}
                  className={pasoMovil === paso.id ? 'is-activa' : ''}
                  onClick={() => {
                    setPasoMovil(paso.id);
                    setCabeceraAbierta(false);
                  }}
                >
                  <span>{paso.label}</span>
                  <span>{cantidad}</span>
                </button>
              );
            })}
          </div>

          <div className="tz-detalles-grid">
            <section className={`tz-detalle${pasoMovil === 'montaje' ? ' is-activa' : ''}`} id="tz-panel-montaje" role="tabpanel" aria-labelledby="tz-montaje-title">
              <div className="tz-detalle-head">
                <h4 id="tz-montaje-title">1. Montaje (neumático nuevo)</h4>
                <div className="tz-detalle-head-acciones">
                  <button
                    type="button"
                    className="btn-secondary tz-plano-btn"
                    onClick={() => setPlanoAbierto(true)}
                    aria-haspopup="dialog"
                  >
                    Ver plano de posiciones
                  </button>
                  <span className="tz-detalle-count">{montajes.length} {montajes.length === 1 ? 'línea' : 'líneas'}</span>
                </div>
              </div>
              <div className="tz-detalle-add">
                <div className="form-group">
                  <label htmlFor="tz-nm">Neumático</label>
                  <SearchableSelect
                    id="tz-nm"
                    value={selNeuM}
                    onChange={setSelNeuM}
                    options={neuOptionsMontaje}
                    placeholder="T261 o TSNAU1..."
                    emptyMessage={
                      neumaticos.length === 0
                        ? 'No hay N° Fuego. Cárguelos en Gestión de Neumáticos'
                        : 'No hay cubiertas disponibles para montaje. Pruebe TSN o sin número'
                    }
                    aria-label="N° Fuego para montaje"
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="tz-pm">Posición</label>
                  <SearchableSelect
                    id="tz-pm"
                    value={selPosM}
                    onChange={setSelPosM}
                    options={posOptionsMontaje}
                    placeholder="L1, R2i..."
                    emptyMessage={
                      trenDelanteroCompleto && posOptionsMontaje.length === 0
                        ? 'El tren delantero ya tiene 2 cubiertas'
                        : 'No hay posiciones libres en esta máquina'
                    }
                    aria-label="Posición de montaje"
                  />
                </div>
                <button type="button" className="btn-primary" onClick={addMontaje}>+ Agregar</button>
              </div>
              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr><th>Neumático</th><th>Marca</th><th>Posición</th><th>Acciones</th></tr>
                  </thead>
                  <tbody>
                    {montajes.length === 0 ? (
                      <tr><td colSpan={4} className="no-data">Sin líneas de montaje</td></tr>
                    ) : montajes.map((x, i) => (
                      <tr key={`m-${i}`}>
                        <td>{neuLabel(x.idneumatico_77)}</td>
                        <td>{neuMarca(x.idneumatico_77)}</td>
                        <td>{posLabel(x.idposicion_77)}</td>
                        <td className="actions">
                          <button type="button" className="btn-delete" onClick={() => setMontajes((p) => p.filter((_, j) => j !== i))} aria-label={`Quitar montaje ${neuLabel(x.idneumatico_77)}`}>🚫</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className={`tz-detalle${pasoMovil === 'rotacion' ? ' is-activa' : ''}`} id="tz-panel-rotacion" role="tabpanel" aria-labelledby="tz-rotacion-title">
              <div className="tz-detalle-head">
                <h4 id="tz-rotacion-title">2. Rotación (usado)</h4>
                <span className="tz-detalle-count">{rotaciones.length} {rotaciones.length === 1 ? 'línea' : 'líneas'}</span>
              </div>
              <p className="tz-detalle-hint">
                Solo cubiertas montadas en la patente de la cabecera. Un préstamo en ruta se informa a jefatura; el administrador regulariza la trazabilidad.
              </p>
              <div className="tz-detalle-add tz-detalle-add--5">
                <div className="form-group">
                  <label htmlFor="tz-nr">Neumático</label>
                  <SearchableSelect
                    id="tz-nr"
                    value={selNeuR}
                    onChange={setSelNeuR}
                    options={neuOptionsEnMaquina}
                    placeholder="T261 o TSNAU1..."
                    emptyMessage={mensajeNeuMaquina}
                    aria-label="N° Fuego montado en esta patente para rotación"
                    disabled={!idMaquina}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="tz-ori">Origen</label>
                  <SearchableSelect id="tz-ori" value={selOri} onChange={setSelOri} options={posOptions} placeholder="Origen..." emptyMessage="Sin posiciones" />
                </div>
                <div className="form-group">
                  <label htmlFor="tz-des">Destino</label>
                  <SearchableSelect id="tz-des" value={selDes} onChange={setSelDes} options={posOptions} placeholder="Destino..." emptyMessage="Sin posiciones" />
                </div>
                <div className="form-group">
                  <label htmlFor="tz-pat">Patrón</label>
                  <SearchableSelect id="tz-pat" value={selPat} onChange={setSelPat} options={patronOptions} placeholder="Opcional..." emptyMessage="Sin patrones" />
                </div>
                <button type="button" className="btn-primary" onClick={addRotacion}>+ Agregar</button>
              </div>
              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr><th>Neumático</th><th>Marca</th><th>Origen</th><th>Destino</th><th>Patrón</th><th>Acciones</th></tr>
                  </thead>
                  <tbody>
                    {rotaciones.length === 0 ? (
                      <tr><td colSpan={6} className="no-data">Sin líneas de rotación</td></tr>
                    ) : rotaciones.map((x, i) => (
                      <tr key={`r-${i}`}>
                        <td>{neuLabel(x.idneumatico_78)}</td>
                        <td>{neuMarca(x.idneumatico_78)}</td>
                        <td>{posLabel(x.idposicion_origen_78)}</td>
                        <td>{posLabel(x.idposicion_destino_78)}</td>
                        <td>{patronLabel(x.idpatron_78)}</td>
                        <td className="actions">
                          <button type="button" className="btn-delete" onClick={() => setRotaciones((p) => p.filter((_, j) => j !== i))} aria-label={`Quitar rotación ${neuLabel(x.idneumatico_78)}`}>🚫</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className={`tz-detalle${pasoMovil === 'llanta' ? ' is-activa' : ''}`} id="tz-panel-llanta" role="tabpanel" aria-labelledby="tz-llanta-title">
              <div className="tz-detalle-head">
                <h4 id="tz-llanta-title">3. Llanta</h4>
                <span className="tz-detalle-count">{detLlantas.length} {detLlantas.length === 1 ? 'línea' : 'líneas'}</span>
              </div>
              <div className="tz-detalle-add tz-detalle-add--llanta">
                <div className="form-group">
                  <label htmlFor="tz-lla">Llanta</label>
                  <SearchableSelect id="tz-lla" value={selLla} onChange={setSelLla} options={llantaOptions} placeholder="Tipo llanta..." emptyMessage="Sin llantas" />
                </div>
                <div className="form-group">
                  <label htmlFor="tz-pos-l">Posición *</label>
                  <SearchableSelect
                    id="tz-pos-l"
                    value={selPosL}
                    onChange={setSelPosL}
                    options={posOptionsLlanta}
                    placeholder="P1, P4, P9..."
                    emptyMessage={!idMaquina ? 'Seleccione la patente en la cabecera' : 'No hay posiciones disponibles'}
                    disabled={!idMaquina}
                    aria-label="Posición de la llanta en esta patente"
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="tz-dano-l">Daño (vacío = nueva)</label>
                  <SearchableSelect id="tz-dano-l" value={selDanoL} onChange={setSelDanoL} options={danoLlantaOptions} placeholder="Sin daño..." emptyMessage="Sin tipos de daño" />
                </div>
                <button type="button" className="btn-primary" onClick={addLlanta}>+ Agregar</button>
              </div>
              {selDanoL ? (
                <div className="tz-foto-box">
                  <label htmlFor="tz-foto-l">Foto del daño *</label>
                  <ControlFoto id="tz-foto-l" texto="Tomar foto" onArchivo={(archivo) => void prepararFoto(archivo)} />
                  {previewBorrador ? (
                    <img className="tz-foto-preview" src={previewBorrador} alt="Vista previa de la llanta dañada" />
                  ) : null}
                  {fotoBorrador ? <p className="tz-foto-peso">Peso de la foto: {pesoFoto(fotoBorrador.size)}</p> : null}
                  <label className="tz-foto-confirm">
                    <input
                      type="checkbox"
                      checked={fotoConfirmada}
                      disabled={!fotoBorrador}
                      onChange={(e) => setFotoConfirmada(e.target.checked)}
                    />
                    Confirmo que el daño se ve en la foto
                  </label>
                </div>
              ) : null}
              <p className="tz-detalle-hint">
                Puede elegir cualquier posición del plano, P1 a P9, tenga o no un neumático asignado. La foto se pide solo si hay daño, y se sube después de guardar el acta.
              </p>
              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr><th>Llanta</th><th>Posición</th><th>Daño</th><th>Foto</th><th>Acciones</th></tr>
                  </thead>
                  <tbody>
                    {detLlantas.length === 0 ? (
                      <tr><td colSpan={5} className="no-data">Sin líneas de llanta</td></tr>
                    ) : detLlantas.map((x, i) => (
                      <tr key={`l-${i}`}>
                        <td>{llantaLabel(x.idllanta_79)}</td>
                        <td>{x.idposicion_79 ? posLabel(x.idposicion_79) : 'Sin posición'}</td>
                        <td>{danoLlaLabel(x.iddano_llanta_79)}</td>
                        <td>
                          <div className="tz-foto-celda">
                            {x.previewUrl ? (
                              <button
                                type="button"
                                className="tz-foto-mini-btn"
                                onClick={() => window.open(x.previewUrl, '_blank', 'noopener')}
                                aria-label={`Ver foto de ${posLabel(x.idposicion_79)}`}
                              >
                                <img className="tz-foto-mini" src={x.previewUrl} alt="" />
                              </button>
                            ) : x.iddano_llanta_79 ? (
                              <span>Pendiente</span>
                            ) : (
                              <span>—</span>
                            )}
                            {x.fotoBytes ? <span className="tz-foto-peso">{pesoFoto(x.fotoBytes)}</span> : null}
                          </div>
                        </td>
                        <td className="actions">
                          {x.iddano_llanta_79 ? (
                            <button
                              type="button"
                              className="btn-edit"
                              onClick={() => {
                                if (x.fotoBlob && !x.fotoGuardada && editingId) void reintentarLinea();
                                else setCambioFotoPos(x.idposicion_79);
                              }}
                              aria-label={
                                x.fotoBlob && !x.fotoGuardada && editingId
                                  ? `Reintentar foto de ${posLabel(x.idposicion_79)}`
                                  : `Cambiar foto de ${posLabel(x.idposicion_79)}`
                              }
                              title={x.fotoBlob && !x.fotoGuardada && editingId ? 'Reintentar foto' : 'Cambiar foto'}
                            >
                              {x.fotoBlob && !x.fotoGuardada && editingId ? '↻' : '📷'}
                            </button>
                          ) : null}
                          <button type="button" className="btn-delete" onClick={() => setDetLlantas((p) => p.filter((_, j) => j !== i))} aria-label={`Quitar llanta ${llantaLabel(x.idllanta_79)}`}>🚫</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {cambioFotoPos ? (
                <div className="tz-foto-box">
                  <label htmlFor="tz-foto-cambio">Nueva foto para {posLabel(cambioFotoPos)}</label>
                  <ControlFoto
                    id="tz-foto-cambio"
                    texto="Tomar foto"
                    onArchivo={(archivo) => void prepararFoto(archivo, cambioFotoPos)}
                  />
                </div>
              ) : null}
            </section>

            <section className={`tz-detalle${pasoMovil === 'baja' ? ' is-activa' : ''}`} id="tz-panel-baja" role="tabpanel" aria-labelledby="tz-baja-title">
              <div className="tz-detalle-head">
                <h4 id="tz-baja-title">4. Baja</h4>
                <span className="tz-detalle-count">{bajas.length} {bajas.length === 1 ? 'línea' : 'líneas'}</span>
              </div>
              <p className="tz-detalle-hint">
                {patenteSinCubiertas
                  ? 'Esta patente no tiene cubiertas asignadas. Puede elegir una cubierta libre y la posición P1 a P9. Una cubierta montada en otra máquina se informa a jefatura.'
                  : 'Use las cubiertas de esta patente. La posición sale del montaje o de la rotación. Un préstamo en ruta se informa a jefatura.'}
                {' '}Cada tipo de daño lleva una foto. El daño mayor es el de menor orden en el catálogo.
              </p>
              <div className="tz-detalle-add tz-detalle-add--baja">
                <div className="form-group">
                  <label htmlFor="tz-nb">Neumático</label>
                  <SearchableSelect
                    id="tz-nb"
                    value={selNeuB}
                    onChange={(v) => {
                      setSelNeuB(v);
                      const fija = v && !patenteSinCubiertas ? posicionDerivadaBaja(Number(v)) : null;
                      setSelPosB(fija ? String(fija) : '');
                    }}
                    options={neuOptionsBaja}
                    placeholder="T261 o TSNAU1..."
                    emptyMessage={mensajeNeuBaja}
                    aria-label="N° Fuego para baja"
                    disabled={!idMaquina}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="tz-dano-n">Tipo de daño *</label>
                  <SearchableSelect id="tz-dano-n" value={selDanoN} onChange={setSelDanoN} options={danoNeuOptions} placeholder="Daño..." emptyMessage="Sin tipos de daño" />
                </div>
                <div className="form-group">
                  <label htmlFor="tz-pos-b">Posición *</label>
                  {posicionFijaBaja ? (
                    <p id="tz-pos-b" className="tz-pos-fija">{posLabel(posicionFijaBaja)}</p>
                  ) : (
                    <SearchableSelect
                      id="tz-pos-b"
                      value={selPosB}
                      onChange={setSelPosB}
                      options={posOptionsBaja}
                      placeholder="P1, P4, P9..."
                      emptyMessage={!idMaquina ? 'Seleccione la patente en la cabecera' : 'No quedan posiciones libres en esta baja'}
                      disabled={!idMaquina}
                      aria-label="Posición de la cubierta dada de baja"
                    />
                  )}
                </div>
                <button type="button" className="btn-primary" onClick={addBaja}>+ Agregar</button>
              </div>
              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr><th>Neumático</th><th>Marca</th><th>Posición</th><th>Daño</th><th>Acciones</th></tr>
                  </thead>
                  <tbody>
                    {bajasVista.length === 0 ? (
                      <tr><td colSpan={5} className="no-data">Sin líneas de baja</td></tr>
                    ) : bajasVista.map(({ linea: x, indice }) => (
                      <tr key={`b-${x.idneumatico_80}-${indice}`}>
                        <td>{neuLabel(x.idneumatico_80)}</td>
                        <td>{neuMarca(x.idneumatico_80)}</td>
                        <td>{x.idposicion_80 ? posLabel(x.idposicion_80) : 'Sin posición'}</td>
                        <td>{danoNeuLabel(x.iddano_neumatico_80)}</td>
                        <td className="actions">
                          <button type="button" className="btn-delete" onClick={() => quitarBaja(indice)} aria-label={`Quitar baja ${neuLabel(x.idneumatico_80)}`}>🚫</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {danosBajaPresentes.map((d, i) => {
                const foto = fotosBaja.find((f) => f.iddano === d.iddano_neumatico_74);
                const mayor = i === 0;
                return (
                  <div className="tz-foto-box" key={`foto-baja-${d.iddano_neumatico_74}`}>
                    <label htmlFor={`tz-foto-baja-${d.iddano_neumatico_74}`}>
                      Foto de {d.codigo_74} *{mayor ? ' · daño mayor de esta baja' : ''}
                    </label>
                    <ControlFoto
                      id={`tz-foto-baja-${d.iddano_neumatico_74}`}
                      texto="Tomar foto"
                      onArchivo={(archivo) => void prepararFotoBaja(d.iddano_neumatico_74, archivo)}
                    />
                    {foto?.previewUrl ? (
                      <img className="tz-foto-preview" src={foto.previewUrl} alt={`Vista previa del daño ${d.codigo_74}`} />
                    ) : null}
                    {foto?.fotoBytes ? <p className="tz-foto-peso">Peso de la foto: {pesoFoto(foto.fotoBytes)}</p> : null}
                    <label className="tz-foto-confirm">
                      <input
                        type="checkbox"
                        checked={Boolean(foto?.confirmada)}
                        disabled={!foto?.fotoBlob && !foto?.fotoGuardada}
                        onChange={(e) =>
                          setFotosBaja((prev) =>
                            prev.map((f) => (f.iddano === d.iddano_neumatico_74 ? { ...f, confirmada: e.target.checked } : f))
                          )
                        }
                      />
                      Confirmo que el daño se ve en la foto
                    </label>
                    {foto?.fotoBlob && !foto.fotoGuardada && editingId ? (
                      <button type="button" className="btn-primary" onClick={() => void reintentarLinea()}>
                        Reintentar foto de {d.codigo_74}
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </section>
          </div>
        </form>
      )}

      <div className="form-container">
        <input className="form-input" placeholder="Buscar folio, PPU, conductor..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} aria-label="Buscar intervenciones" />
      </div>

      {loading ? <p>Cargando...</p> : (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Folio</th><th>PPU / MAQ</th><th>KM</th><th>Conductor</th><th>Fecha</th><th>Hora</th><th>Técnico</th><th>Balanceo</th><th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {pageItems.length === 0 ? (
                <tr><td colSpan={9} className="no-data">Sin intervenciones</td></tr>
              ) : pageItems.map((r) => (
                <tr key={r.idtrazabilidad_76}>
                  <td><strong>{r.folio_76}</strong></td>
                  <td>{r.maquina_numinterno} {r.maquina_ppu}</td>
                  <td>{formatEnteroKm(r.km_maquina_76)}</td>
                  <td>{r.conductor_nombre}</td>
                  <td>{String(r.fecha_76).slice(0, 10)}</td>
                  <td>{String(r.hora_76 || '').slice(0, 8)}</td>
                  <td>{r.tecnico_nombre}</td>
                  <td>{r.balanceo_76 ? 'SÍ' : 'NO'}</td>
                  <td className="actions">
                    <button type="button" className="btn-edit" onClick={() => void abrirActaPdf(r.idtrazabilidad_76)} aria-label={`Acta PDF ${r.folio_76}`}>📄</button>
                    <button type="button" className="btn-edit" onClick={() => void exportarActaExcel(r.idtrazabilidad_76, r.folio_76)} aria-label={`Acta Excel ${r.folio_76}`}>📊</button>
                    <button type="button" className="btn-edit" onClick={() => startEdit(r.idtrazabilidad_76)} aria-label={`Editar ${r.folio_76}`}>✏️</button>
                    <button type="button" className="btn-delete" onClick={() => handleDelete(r.idtrazabilidad_76)} aria-label={`Eliminar ${r.folio_76}`}>🚫</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination currentPage={currentPage} totalPages={totalPages} totalItems={filtered.length} itemsPerPage={itemsPerPage} onPageChange={setCurrentPage} />

      {planoAbierto && (
        <div
          className="tz-plano-overlay"
          onClick={() => setPlanoAbierto(false)}
        >
          <div
            className="tz-plano-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tz-plano-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="tz-plano-head">
              <h3 id="tz-plano-title">Plano de posiciones</h3>
              <button type="button" className="btn-secondary" onClick={() => setPlanoAbierto(false)}>
                Cerrar
              </button>
            </div>
            <p className="tz-plano-ayuda">
              Bus de 2 ejes: P1 y P2 adelante, P3 a P6 en tracción, P9 el repuesto.
              Bus de 3 ejes: P1 y P2 adelante, P3 a P6 en tracción, P7 y P8 en el puente de apoyo, P9 el repuesto.
              El sentido de marcha apunta hacia arriba.
            </p>
            <div className="tz-plano-imagen">
              <img
                src="/neumaticos/plano-posiciones.png"
                alt="Plano de posiciones de neumáticos. Bus de 2 ejes: P1 y P2 en el tren delantero, P3 a P6 en tracción y P9 de repuesto. Bus de 3 ejes: P1 y P2 adelante, P3 a P6 en tracción, P7 y P8 en el puente de apoyo y P9 de repuesto."
              />
            </div>
            <div className="tz-plano-acciones">
              <a
                className="btn-primary"
                href="/neumaticos/plano-posiciones.png"
                download="plano-posiciones-neumaticos.png"
              >
                Descargar imagen
              </a>
              <button type="button" className="btn-secondary" onClick={() => setPlanoAbierto(false)}>
                Cerrar y continuar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TrazabilidadNeumaticoView;
