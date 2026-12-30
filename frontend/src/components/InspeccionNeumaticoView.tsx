import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './BodegaView.css';
import './InspeccionNeumaticoView.css';
import './shared/phoneHeaderActions.css';
import SearchableSelect from './shared/SearchableSelect';
import InspeccionBluetoothPanel from './InspeccionBluetoothPanel';
import { apiFetch, apiUrl } from '../lib/apiClient';
import { formatEnteroKm, parseEnteroKm } from '../utils/formatKm';
import { showError, showSuccess } from '../utils/swal';
import { buildPayloadBluetooth, useTlgx2Session } from '../tlgx2';
import type { Lectura, TlgUiEvent } from '../tlgx2';

type Origen = 'bluetooth' | 'manual';

interface SemaforoInfo {
  color: string;
  estado: string;
  lim_min: number;
  lim_max: number;
}

interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

type CubiertaSlot = {
  idposicion_73: number;
  codigo_73: string;
  descripcion_73: string;
  numero_73: number | null;
  ocupada: boolean;
  idneumatico_31: number | null;
  cod_neumatico_31: string | null;
  marca_32: string | null;
  modelo_31: string | null;
  medida_31: string | null;
  estado_33: string | null;
};

type KmAnterior = {
  km: number;
  fecha: string | null;
  hora: string | null;
  fuente: 'acta' | 'profundidad' | 'presion';
};

type HistRow = {
  tipo: 'profundidad' | 'presion';
  id: number;
  fecha: string;
  hora: string;
  maquina: string;
  posicion: string;
  codigo: string;
  origen: string;
  valor: string;
  estandar: string;
  vidaUtil: string;
  semaforo?: SemaforoInfo | null;
};

function textoVidaUtil(
  medicion: unknown,
  estandar: unknown,
  porcentajeGuardado?: unknown
): { estandar: string; vidaUtil: string } {
  const mm = Number(medicion);
  const base = Number(estandar);
  if (!Number.isFinite(mm) || !Number.isFinite(base) || base <= 0) {
    return { estandar: '—', vidaUtil: '—' };
  }
  const guardado = Number(porcentajeGuardado);
  const porcentaje = Number.isFinite(guardado) ? guardado : (mm / base) * 100;
  return {
    estandar: `${base.toFixed(1)} MM`,
    vidaUtil: `${porcentaje.toFixed(1)} %`,
  };
}

function pillClass(color?: string): string {
  const c = (color || '').toLowerCase();
  if (c === 'verde' || c === 'amarillo' || c === 'rojo') return c;
  return 'neutro';
}

function etiquetaFuenteKm(fuente: KmAnterior['fuente']): string {
  if (fuente === 'acta') return 'ACTA';
  if (fuente === 'profundidad') return 'PROFUNDIDAD';
  return 'PRESIÓN';
}

function promedioSurcos(vals: Array<string | number>, n: number): number | null {
  const nums: number[] = [];
  for (let i = 0; i < n; i++) {
    const raw = String(vals[i] ?? '').trim();
    if (!raw) return null;
    const v = Number(raw);
    if (!Number.isFinite(v)) return null;
    nums.push(v);
  }
  if (!nums.length) return null;
  return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10;
}

const InspeccionNeumaticoView: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [savingProf, setSavingProf] = useState(false);
  const [savingPres, setSavingPres] = useState(false);

  const [maquinas, setMaquinas] = useState<
    Array<{ idmaquina_11: number; numinterno_11?: string | null; ppu_11?: string | null; cubiertas_delanteras?: number }>
  >([]);
  const [trabajadores, setTrabajadores] = useState<
    Array<{ idtrabajador_06: number; nombre_06: string; apaterno_06?: string; amaterno_06?: string; ruttrabajador_06?: string }>
  >([]);
  const [tecnicos, setTecnicos] = useState<
    Array<{
      id_tecnico_21: number;
      nombres_21: string;
      a_paterno_21?: string;
      a_materno_21?: string;
      estado_21?: boolean;
    }>
  >([]);
  const [slots, setSlots] = useState<CubiertaSlot[]>([]);

  const [idMaquina, setIdMaquina] = useState('');
  const [idConductor, setIdConductor] = useState('');
  const [idTecnico, setIdTecnico] = useState('');
  const [idNeumatico, setIdNeumatico] = useState('');
  const [idPosicion, setIdPosicion] = useState('');
  const [codigoLeido, setCodigoLeido] = useState('');
  const [km, setKm] = useState('0');
  const [kmAnterior, setKmAnterior] = useState<KmAnterior | null>(null);
  const [fecha, setFecha] = useState(new Date().toISOString().slice(0, 10));
  const [hora, setHora] = useState(new Date().toTimeString().slice(0, 5));
  // Manual por defecto también en APK: evita listar BT al montar (crash si no hay permiso aún)
  const [origen, setOrigen] = useState<Origen>('manual');

  const [cantidadSurcos, setCantidadSurcos] = useState<3 | 4 | 5>(4);
  const [surcos, setSurcos] = useState(['', '', '', '', '']);
  const [presion, setPresion] = useState('');

  const [semaforoProf, setSemaforoProf] = useState<SemaforoInfo | null>(null);
  const [semaforoPres, setSemaforoPres] = useState<SemaforoInfo | null>(null);
  const [historial, setHistorial] = useState<HistRow[]>([]);
  const [lecturasPayload, setLecturasPayload] = useState<Lectura[]>([]);

  const idNeumaticoRef = useRef(idNeumatico);
  const cantidadSurcosRef = useRef(cantidadSurcos);
  const avisoCubiertaRef = useRef(false);
  idNeumaticoRef.current = idNeumatico;
  cantidadSurcosRef.current = cantidadSurcos;
  if (idNeumatico) avisoCubiertaRef.current = false;

  const onLecturaTlg = useCallback((ev: TlgUiEvent) => {
    if (ev.tipo === 'rechazada') {
      console.warn('[TLGX2] lectura rechazada', ev.motivo, ev.lectura.raw);
      return;
    }
    if (!idNeumaticoRef.current) {
      if (!avisoCubiertaRef.current) {
        avisoCubiertaRef.current = true;
        void showError(
          'Cubierta',
          'Seleccione P1/P2 en la grilla antes de recibir lecturas del dispositivo'
        );
      }
      return;
    }
    setOrigen('bluetooth');
    setLecturasPayload((prev) => [...prev, ev.lectura].slice(-80));

    if (ev.tipo === 'presion_psi') {
      setPresion(String(ev.valor));
      return;
    }

    // T → próximo surco vacío (no autoguarda)
    setSurcos((prev) => {
      const n = cantidadSurcosRef.current;
      const next = [...prev];
      const idx = next.findIndex((v, i) => i < n && String(v).trim() === '');
      if (idx === -1) return prev;
      next[idx] = String(ev.valor);
      return next;
    });
  }, []);

  const tlg = useTlgx2Session(onLecturaTlg);

  const reiniciarSurcos = useCallback(() => {
    setSurcos(['', '', '', '', '']);
    setSemaforoProf(null);
  }, []);

  const desecharUltimoSurco = useCallback(() => {
    setSurcos((prev) => {
      const n = cantidadSurcosRef.current;
      const next = [...prev];
      for (let i = n - 1; i >= 0; i--) {
        if (String(next[i]).trim() !== '') {
          next[i] = '';
          break;
        }
      }
      return next;
    });
  }, []);

  const slotSeleccionado = useMemo(
    () => slots.find((s) => String(s.idposicion_73) === idPosicion) || null,
    [slots, idPosicion]
  );

  const maquinaOptions = useMemo(
    () =>
      maquinas.map((m) => ({
        value: String(m.idmaquina_11),
        label: `${m.ppu_11 || ''} — ${m.numinterno_11 || ''} (${m.cubiertas_delanteras || 0} DEL)`.trim().toUpperCase(),
      })),
    [maquinas]
  );

  const conductorOptions = useMemo(
    () =>
      trabajadores.map((t) => {
        const nom = [t.nombre_06, t.apaterno_06, t.amaterno_06].filter(Boolean).join(' ');
        const rut = t.ruttrabajador_06 ? ` (${t.ruttrabajador_06})` : '';
        return { value: String(t.idtrabajador_06), label: `${nom}${rut}`.toUpperCase() };
      }),
    [trabajadores]
  );

  const tecnicoOptions = useMemo(
    () =>
      tecnicos.map((t) => ({
        value: String(t.id_tecnico_21),
        label: [t.nombres_21, t.a_paterno_21, t.a_materno_21].filter(Boolean).join(' ').toUpperCase(),
      })),
    [tecnicos]
  );

  const promedio = useMemo(() => promedioSurcos(surcos, cantidadSurcos), [surcos, cantidadSurcos]);

  const loadCatalogos = useCallback(async () => {
    setLoading(true);
    try {
      const urls = [
        apiUrl('/mediciones-profundidad/maquinas-inspeccionables'),
        apiUrl('/trabajadores'),
        apiUrl('/tecnicos'),
      ];
      const ress = await Promise.all(urls.map((u) => apiFetch(u)));
      const jsons = (await Promise.all(ress.map((r) => r.json()))) as ApiResponse<unknown[]>[];
      const [mq, tr, te] = jsons;
      if (mq.success && Array.isArray(mq.data)) setMaquinas(mq.data as typeof maquinas);
      else setMaquinas([]);
      if (tr.success && Array.isArray(tr.data)) setTrabajadores(tr.data as typeof trabajadores);
      if (te.success && Array.isArray(te.data)) {
        const todos = te.data as typeof tecnicos;
        setTecnicos(todos.filter((t) => t.estado_21 !== false));
      }
    } catch (err) {
      console.error(err);
      await showError('Error', 'No se pudieron cargar catálogos');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSlots = useCallback(async (idMaq: string) => {
    if (!idMaq) {
      setSlots([]);
      setKmAnterior(null);
      setKm('0');
      return;
    }
    setLoadingSlots(true);
    try {
      const res = await apiFetch(apiUrl(`/mediciones-profundidad/cubiertas-maquina/${idMaq}`));
      const data = (await res.json()) as ApiResponse<{
        slots: CubiertaSlot[];
        km_anterior?: KmAnterior | null;
      }>;
      if (data.success && data.data?.slots) {
        setSlots(data.data.slots);
        const ant = data.data.km_anterior ?? null;
        setKmAnterior(ant);
        // Precarga el piso (km anterior); el usuario solo puede igualar o subir
        if (ant && Number.isFinite(ant.km) && ant.km >= 0) {
          setKm(formatEnteroKm(ant.km));
        } else {
          setKm('0');
        }
      } else {
        setSlots([]);
        setKmAnterior(null);
        await showError('Cubiertas', data.error || 'No se pudo cargar el eje delantero');
      }
    } catch (err) {
      console.error(err);
      setSlots([]);
      setKmAnterior(null);
      await showError('Error', 'Error al cargar cubiertas de la máquina');
    } finally {
      setLoadingSlots(false);
    }
  }, []);

  const loadHistorial = useCallback(async () => {
    try {
      const [rp, rs] = await Promise.all([
        apiFetch(apiUrl('/mediciones-profundidad?limit=30')),
        apiFetch(apiUrl('/mediciones-presion?limit=30')),
      ]);
      const jp = (await rp.json()) as ApiResponse<Record<string, unknown>[]>;
      const js = (await rs.json()) as ApiResponse<Record<string, unknown>[]>;
      const rows: HistRow[] = [];

      if (jp.success && Array.isArray(jp.data)) {
        for (const r of jp.data) {
          const vida = textoVidaUtil(
            r.promedio_102,
            r.profundidad_estandar_102 ?? r.profundidad_nueva_31,
            r.vida_util_pct_102
          );
          rows.push({
            tipo: 'profundidad',
            id: Number(r.idmedicion_102),
            fecha: String(r.fecha_102 || '').slice(0, 10),
            hora: String(r.hora_102 || '').slice(0, 8),
            maquina: `${r.maquina_ppu || ''} ${r.maquina_numinterno || ''}`.trim().toUpperCase(),
            posicion: String(r.posicion_codigo || '—').toUpperCase(),
            codigo: String(r.cod_neumatico_31 || r.cod_neumatico_leido_102 || '').toUpperCase(),
            origen: String(r.origen_102 || '').toUpperCase(),
            valor: `${r.promedio_102} MM`,
            estandar: vida.estandar,
            vidaUtil: vida.vidaUtil,
            semaforo: (r.semaforo as SemaforoInfo) || null,
          });
        }
      }
      if (js.success && Array.isArray(js.data)) {
        for (const r of js.data) {
          rows.push({
            tipo: 'presion',
            id: Number(r.idmedicion_103),
            fecha: String(r.fecha_103 || '').slice(0, 10),
            hora: String(r.hora_103 || '').slice(0, 8),
            maquina: `${r.maquina_ppu || ''} ${r.maquina_numinterno || ''}`.trim().toUpperCase(),
            posicion: String(r.posicion_codigo || '—').toUpperCase(),
            codigo: String(r.cod_neumatico_31 || r.cod_neumatico_leido_103 || '').toUpperCase(),
            origen: String(r.origen_103 || '').toUpperCase(),
            valor: `${r.presion_103} PSI`,
            estandar: '—',
            vidaUtil: '—',
            semaforo: (r.semaforo as SemaforoInfo) || null,
          });
        }
      }

      rows.sort((a, b) => `${b.fecha} ${b.hora}`.localeCompare(`${a.fecha} ${a.hora}`));
      setHistorial(rows.slice(0, 40));
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    void loadCatalogos();
    void loadHistorial();
  }, [loadCatalogos, loadHistorial]);

  useEffect(() => {
    setIdNeumatico('');
    setIdPosicion('');
    setCodigoLeido('');
    setSurcos(['', '', '', '', '']);
    setPresion('');
    setLecturasPayload([]);
    setSemaforoProf(null);
    setSemaforoPres(null);
    void loadSlots(idMaquina);
  }, [idMaquina, loadSlots]);

  useEffect(() => {
    if (promedio == null || !idNeumatico) {
      setSemaforoProf(null);
      return;
    }
    const t = window.setTimeout(() => {
      void (async () => {
        try {
          const res = await apiFetch(
            apiUrl(
              `/mediciones-profundidad/evaluar?mm=${encodeURIComponent(String(promedio))}&idneumatico=${encodeURIComponent(idNeumatico)}`
            )
          );
          const data = (await res.json()) as ApiResponse<{ semaforo: SemaforoInfo | null }>;
          if (data.success) setSemaforoProf(data.data?.semaforo ?? null);
        } catch {
          /* ignore */
        }
      })();
    }, 280);
    return () => window.clearTimeout(t);
  }, [promedio, idNeumatico]);

  useEffect(() => {
    const psi = Number(presion);
    if (!Number.isFinite(psi) || presion.trim() === '' || !idNeumatico) {
      setSemaforoPres(null);
      return;
    }
    const t = window.setTimeout(() => {
      void (async () => {
        try {
          const res = await apiFetch(
            apiUrl(
              `/mediciones-presion/evaluar?psi=${encodeURIComponent(String(psi))}&idneumatico=${encodeURIComponent(idNeumatico)}`
            )
          );
          const data = (await res.json()) as ApiResponse<{ semaforo: SemaforoInfo | null }>;
          if (data.success) setSemaforoPres(data.data?.semaforo ?? null);
        } catch {
          /* ignore */
        }
      })();
    }, 280);
    return () => window.clearTimeout(t);
  }, [presion, idNeumatico]);

  const setSurcoAt = (idx: number, value: string) => {
    setSurcos((prev) => {
      const next = [...prev];
      next[idx] = value;
      return next;
    });
  };

  const seleccionarSlot = (slot: CubiertaSlot) => {
    if (!slot.ocupada || !slot.idneumatico_31) {
      void showError('Sin cubierta', `La posición ${slot.codigo_73} no tiene neumático con N° Fuego montado`);
      return;
    }
    const mismo = String(slot.idneumatico_31) === idNeumatico;
    setIdPosicion(String(slot.idposicion_73));
    setIdNeumatico(String(slot.idneumatico_31));
    setCodigoLeido(String(slot.cod_neumatico_31 || '').toUpperCase());
    // Nueva cubierta → no mezclar surcos/PSI de la anterior
    if (!mismo) {
      setSurcos(['', '', '', '', '']);
      setPresion('');
      setLecturasPayload([]);
      setSemaforoProf(null);
      setSemaforoPres(null);
      avisoCubiertaRef.current = false;
    }
  };

  const limpiarPresion = useCallback(() => {
    setPresion('');
    setSemaforoPres(null);
  }, []);

  const surcosLlenos = useMemo(() => {
    let n = 0;
    for (let i = 0; i < cantidadSurcos; i++) {
      if (String(surcos[i]).trim() !== '') n += 1;
    }
    return n;
  }, [surcos, cantidadSurcos]);

  /** Bluetooth = solo receptor; Manual = teclado (papel). */
  const lecturaSoloDispositivo = origen === 'bluetooth';
  const inputsMedicionBloqueados = !idNeumatico || lecturaSoloDispositivo;

  const cambiarOrigen = (nuevo: Origen) => {
    if (nuevo === origen) return;
    setOrigen(nuevo);
    // No mezclar captura de radio con carga desde papel
    setSurcos(['', '', '', '', '']);
    setPresion('');
    setLecturasPayload([]);
    setSemaforoProf(null);
    setSemaforoPres(null);
  };

  const kmNumActual = useMemo(() => parseEnteroKm(km), [km]);
  const kmPiso = useMemo(() => {
    if (kmAnterior == null) return null;
    const n = Number(kmAnterior.km);
    return Number.isFinite(n) ? n : null;
  }, [kmAnterior]);
  const kmMenorAlAnterior =
    kmPiso != null && kmNumActual != null && kmNumActual < kmPiso;

  const validarCabecera = (): string | null => {
    if (!idMaquina) return 'Seleccione máquina';
    if (!idConductor) return 'Seleccione conductor';
    if (!idTecnico) return 'Seleccione técnico';
    if (!idNeumatico || !idPosicion) return 'Seleccione una cubierta en la grilla del eje delantero';
    const kmNum = parseEnteroKm(km);
    if (kmNum == null || kmNum < 0) return 'Kilometraje inválido';
    if (kmPiso != null && kmNum < kmPiso) {
      return `El kilometraje no puede ser menor al km anterior (${formatEnteroKm(kmPiso)})`;
    }
    return null;
  };

  const guardarProfundidad = async () => {
    const err = validarCabecera();
    if (err) {
      await showError('Faltan datos', err);
      return;
    }
    for (let i = 0; i < cantidadSurcos; i++) {
      if (!Number.isFinite(Number(surcos[i]))) {
        await showError('Surcos', `Complete surco ${i + 1}`);
        return;
      }
    }

    setSavingProf(true);
    try {
      const body = {
        idmaquina_102: Number(idMaquina),
        km_maquina_102: parseEnteroKm(km),
        idneumatico_102: Number(idNeumatico),
        idposicion_102: Number(idPosicion),
        idconductor_102: Number(idConductor),
        idtecnico_102: Number(idTecnico),
        fecha_102: fecha,
        hora_102: hora.length === 5 ? `${hora}:00` : hora,
        origen_102: origen,
        cantidad_surcos_102: cantidadSurcos,
        surco1_102: Number(surcos[0]),
        surco2_102: Number(surcos[1]),
        surco3_102: Number(surcos[2]),
        surco4_102: cantidadSurcos >= 4 ? Number(surcos[3]) : null,
        surco5_102: cantidadSurcos >= 5 ? Number(surcos[4]) : null,
        cod_neumatico_leido_102: codigoLeido.trim() || null,
        payload_bluetooth_102:
          origen === 'bluetooth'
            ? buildPayloadBluetooth({
                deviceName: tlg.deviceName,
                transport: tlg.transportKind,
                lecturas: lecturasPayload.filter((l) => String(l.canal).toUpperCase() === 'T'),
              })
            : null,
      };

      const res = await apiFetch(apiUrl('/mediciones-profundidad'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as ApiResponse;
      if (!data.success) {
        await showError('No se guardó', data.error || data.message || 'Error al guardar profundidad');
        return;
      }
      await showSuccess('Guardado', data.message || 'Profundidad registrada');
      setSurcos(['', '', '', '', '']);
      setSemaforoProf(null);
      setLecturasPayload((prev) => prev.filter((l) => String(l.canal).toUpperCase() !== 'T'));
      await loadHistorial();
    } catch (e) {
      console.error(e);
      await showError('Error', 'Error de conexión al guardar profundidad');
    } finally {
      setSavingProf(false);
    }
  };

  const guardarPresion = async () => {
    const err = validarCabecera();
    if (err) {
      await showError('Faltan datos', err);
      return;
    }
    const psi = Number(presion);
    if (!Number.isFinite(psi) || psi < 0) {
      await showError('Presión', 'Ingrese una presión válida (PSI)');
      return;
    }

    setSavingPres(true);
    try {
      const body = {
        idmaquina_103: Number(idMaquina),
        km_maquina_103: parseEnteroKm(km),
        idneumatico_103: Number(idNeumatico),
        idposicion_103: Number(idPosicion),
        idconductor_103: Number(idConductor),
        idtecnico_103: Number(idTecnico),
        fecha_103: fecha,
        hora_103: hora.length === 5 ? `${hora}:00` : hora,
        origen_103: origen,
        presion_103: psi,
        cod_neumatico_leido_103: codigoLeido.trim() || null,
        payload_bluetooth_103:
          origen === 'bluetooth'
            ? buildPayloadBluetooth({
                deviceName: tlg.deviceName,
                transport: tlg.transportKind,
                lecturas: lecturasPayload.filter((l) => String(l.canal).toUpperCase() === 'P'),
              })
            : null,
      };

      const res = await apiFetch(apiUrl('/mediciones-presion'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as ApiResponse;
      if (!data.success) {
        await showError('No se guardó', data.error || data.message || 'Error al guardar presión');
        return;
      }
      await showSuccess('Guardado', data.message || 'Presión registrada');
      setPresion('');
      setSemaforoPres(null);
      setLecturasPayload((prev) => prev.filter((l) => String(l.canal).toUpperCase() !== 'P'));
      await loadHistorial();
    } catch (e) {
      console.error(e);
      await showError('Error', 'Error de conexión al guardar presión');
    } finally {
      setSavingPres(false);
    }
  };

  if (loading) {
    return (
      <div className="inspeccion-neumatico-view">
        <p>Cargando inspección…</p>
      </div>
    );
  }

  return (
    <div className="inspeccion-neumatico-view bodega-view">
      <div className="view-header phone-view-header">
        <h2>Inspección neumáticos</h2>
        <div className="phone-header-actions">
          <button type="button" className="btn btn-secondary" onClick={() => void loadHistorial()}>
            Actualizar historial
          </button>
        </div>
      </div>

      <p className="inspeccion-nota">
        Fase 1: solo tren delantero (P1/P2 o L1/R1) con N° Fuego. Elija máquina → seleccione cubierta en la grilla → mida
        profundidad y/o presión.
      </p>

      <div className="form-container">
        <h3 style={{ marginTop: 0 }}>Datos de la inspección</h3>
        <div className="transaccion-cinco-campos">
          <div className="form-group">
            <label htmlFor="insp-maq">Máquina *</label>
            <SearchableSelect
              id="insp-maq"
              value={idMaquina}
              onChange={setIdMaquina}
              options={maquinaOptions}
              placeholder="Patente o interno..."
              required
              uppercase
              aria-label="Buscar máquina con cubiertas delanteras"
              emptyMessage={
                maquinas.length === 0
                  ? 'No hay máquinas con N° Fuego en eje delantero'
                  : 'Sin coincidencias'
              }
            />
          </div>
          <div className="form-group">
            <label htmlFor="insp-cond">Conductor *</label>
            <SearchableSelect
              id="insp-cond"
              value={idConductor}
              onChange={setIdConductor}
              options={conductorOptions}
              placeholder="Apellido, nombre o RUT..."
              required
              uppercase
              emptyMessage="Sin conductores"
            />
          </div>
          <div className="form-group">
            <label htmlFor="insp-tec">Técnico *</label>
            <SearchableSelect
              id="insp-tec"
              value={idTecnico}
              onChange={setIdTecnico}
              options={tecnicoOptions}
              placeholder="Buscar técnico..."
              required
              uppercase
              emptyMessage="Sin técnicos"
            />
          </div>
          <div className="form-group">
            <label htmlFor="insp-km">Kilometraje</label>
            <input
              id="insp-km"
              className={`form-input${kmMenorAlAnterior ? ' inspeccion-km-invalido' : ''}`}
              value={km}
              onChange={(e) => setKm(formatEnteroKm(e.target.value))}
              onBlur={() => {
                // Al salir del campo, si quedó bajo el piso lo corrige al mínimo
                if (kmPiso != null) {
                  const n = parseEnteroKm(km);
                  if (n == null || n < kmPiso) setKm(formatEnteroKm(kmPiso));
                }
              }}
              inputMode="numeric"
              aria-label="Kilometraje"
              aria-invalid={kmMenorAlAnterior}
              aria-describedby={
                kmAnterior
                  ? kmMenorAlAnterior
                    ? 'insp-km-anterior insp-km-aviso'
                    : 'insp-km-anterior'
                  : undefined
              }
            />
            {idMaquina && (
              <p id="insp-km-anterior" className="inspeccion-km-anterior" role="status">
                {kmAnterior ? (
                  <>
                    Km anterior:{' '}
                    <strong>{formatEnteroKm(kmAnterior.km)}</strong>
                    {' · '}
                    {etiquetaFuenteKm(kmAnterior.fuente)}
                    {kmAnterior.fecha ? ` ${kmAnterior.fecha}` : ''}
                    {kmAnterior.hora ? ` ${String(kmAnterior.hora).slice(0, 5)}` : ''}
                    {' · '}mínimo permitido
                  </>
                ) : loadingSlots ? (
                  'Buscando km anterior…'
                ) : (
                  'Sin km anterior registrado para esta máquina'
                )}
              </p>
            )}
            {kmMenorAlAnterior && kmAnterior && (
              <p id="insp-km-aviso" className="inspeccion-km-aviso" role="alert">
                No puede ser menor a {formatEnteroKm(kmAnterior.km)}
              </p>
            )}
          </div>
          <div className="form-group">
            <label htmlFor="insp-origen">Origen lectura</label>
            <select
              id="insp-origen"
              className="form-input inspeccion-uppercase"
              value={origen}
              onChange={(e) => cambiarOrigen(e.target.value as Origen)}
            >
              <option value="bluetooth">BLUETOOTH (DISPOSITIVO)</option>
              <option value="manual">MANUAL (PLAN B)</option>
            </select>
            <p className="inspeccion-nota" style={{ marginTop: 6 }}>
              {lecturaSoloDispositivo
                ? 'Surcos y PSI solo por el medidor (teclado bloqueado).'
                : 'Surcos y PSI editables para cargar desde papel.'}
            </p>
          </div>
        </div>

        <InspeccionBluetoothPanel
          origen={origen}
          estado={tlg.estado}
          estadoDetalle={tlg.estadoDetalle}
          deviceName={tlg.deviceName}
          ultimaRaw={tlg.ultimaRaw}
          ultimaRechazada={tlg.ultimaRechazada}
          transportKind={tlg.transportKind}
          dispositivos={tlg.dispositivos}
          cubiertaLista={Boolean(idNeumatico)}
          surcosLlenos={surcosLlenos}
          cantidadSurcos={cantidadSurcos}
          presionActual={presion}
          onConectar={tlg.conectar}
          onDesconectar={tlg.desconectar}
          onRefrescarDispositivos={tlg.refrescarDispositivos}
          onInyectar={tlg.inyectar}
          onReiniciarSurcos={reiniciarSurcos}
          onDesecharUltimoSurco={desecharUltimoSurco}
          onLimpiarPresion={limpiarPresion}
        />

        <div className="inspeccion-cabecera-campos" style={{ marginTop: 12 }}>
          <div className="form-group">
            <label htmlFor="insp-fecha">Fecha *</label>
            <input id="insp-fecha" type="date" className="form-input" value={fecha} onChange={(e) => setFecha(e.target.value)} />
          </div>
          <div className="form-group">
            <label htmlFor="insp-hora">Hora *</label>
            <input id="insp-hora" type="time" className="form-input" value={hora} onChange={(e) => setHora(e.target.value)} />
          </div>
          <div className="form-group">
            <label htmlFor="insp-cod">Código (eco)</label>
            <input
              id="insp-cod"
              className="form-input inspeccion-uppercase"
              value={codigoLeido}
              onChange={(e) => setCodigoLeido(e.target.value.toUpperCase())}
              placeholder="Se completa al elegir la grilla"
              readOnly={Boolean(idNeumatico)}
            />
          </div>
        </div>
      </div>

      <div className="form-container">
        <h3 style={{ marginTop: 0 }}>Cubiertas — eje delantero</h3>
        {!idMaquina ? (
          <p className="inspeccion-nota">Seleccione una máquina para ver el eje delantero (P1/P2 o L1/R1).</p>
        ) : loadingSlots ? (
          <p className="inspeccion-nota">Cargando posiciones…</p>
        ) : (
          <div className="inspeccion-slots" role="list" aria-label="Posiciones del tren delantero">
            {slots.map((slot) => {
              const selected = String(slot.idposicion_73) === idPosicion;
              return (
                <button
                  key={slot.idposicion_73}
                  type="button"
                  role="listitem"
                  className={`inspeccion-slot ${slot.ocupada ? 'ocupada' : 'vacia'} ${selected ? 'seleccionada' : ''}`}
                  onClick={() => seleccionarSlot(slot)}
                  disabled={!slot.ocupada}
                  aria-pressed={selected}
                >
                  <span className="inspeccion-slot-pos">{slot.codigo_73}</span>
                  <span className="inspeccion-slot-desc">{slot.descripcion_73}</span>
                  {slot.ocupada ? (
                    <>
                      <span className="inspeccion-slot-cod">{slot.cod_neumatico_31}</span>
                      <span className="inspeccion-slot-marca">
                        {[slot.marca_32, slot.medida_31].filter(Boolean).join(' · ')}
                      </span>
                    </>
                  ) : (
                    <span className="inspeccion-slot-vacia">SIN CUBIERTA / SIN N° FUEGO</span>
                  )}
                </button>
              );
            })}
          </div>
        )}
        {slotSeleccionado?.ocupada && (
          <p className="inspeccion-nota" style={{ marginTop: 12 }}>
            Midiendo: <strong>{slotSeleccionado.codigo_73}</strong> — {slotSeleccionado.cod_neumatico_31}{' '}
            {slotSeleccionado.marca_32 ? `(${slotSeleccionado.marca_32})` : ''}
          </p>
        )}
      </div>

      <div className="inspeccion-paneles">
        <section className="inspeccion-panel" aria-labelledby="insp-prof-title">
          <h3 id="insp-prof-title">Profundidad (mm)</h3>
          {!idNeumatico && (
            <p className="inspeccion-nota" role="status">
              Primero elija máquina y toque una posición ocupada (P1/P2) en la grilla.
            </p>
          )}
          {idNeumatico && lecturaSoloDispositivo && (
            <p className="inspeccion-nota" role="status">
              Lectura Bluetooth: los surcos se llenan solo con el Trans-Logik (T). Use Reiniciar / Desechar si falla una
              medida.
            </p>
          )}
          <div className="form-group">
            <label htmlFor="insp-nsurcos">Cantidad de surcos</label>
            <select
              id="insp-nsurcos"
              className="form-input"
              value={cantidadSurcos}
              onChange={(e) => setCantidadSurcos(Number(e.target.value) as 3 | 4 | 5)}
              disabled={!idNeumatico}
            >
              <option value={3}>3</option>
              <option value={4}>4</option>
              <option value={5}>5</option>
            </select>
          </div>

          <div className={`inspeccion-surcos surcos-${cantidadSurcos}`}>
            {Array.from({ length: cantidadSurcos }, (_, i) => (
              <div className="form-group" key={`surco-${i}`}>
                <label htmlFor={`insp-s${i + 1}`}>Surco {i + 1}</label>
                <input
                  id={`insp-s${i + 1}`}
                  className="form-input"
                  inputMode="decimal"
                  value={surcos[i]}
                  onChange={(e) => setSurcoAt(i, e.target.value)}
                  disabled={inputsMedicionBloqueados}
                  readOnly={lecturaSoloDispositivo}
                  aria-readonly={lecturaSoloDispositivo}
                />
              </div>
            ))}
          </div>

          <div className="inspeccion-semaforo" aria-live="polite">
            <span>
              Promedio: <strong>{promedio != null ? `${promedio} mm` : '—'}</strong>
            </span>
            {semaforoProf ? (
              <span className={`inspeccion-semaforo-pill ${pillClass(semaforoProf.color)}`}>
                {semaforoProf.color} · {semaforoProf.estado}
              </span>
            ) : (
              <span className="inspeccion-semaforo-pill neutro">Sin clasificar</span>
            )}
          </div>

          <div className="inspeccion-acciones">
            <button
              type="button"
              className="btn btn-primary"
              disabled={savingProf || !idNeumatico || kmMenorAlAnterior}
              onClick={() => void guardarProfundidad()}
            >
              {savingProf ? 'Guardando…' : 'Guardar profundidad'}
            </button>
          </div>
        </section>

        <section className="inspeccion-panel" aria-labelledby="insp-pres-title">
          <h3 id="insp-pres-title">Presión (PSI)</h3>
          {!idNeumatico && (
            <p className="inspeccion-nota" role="status">
              Seleccione una cubierta en la grilla para medir presión.
            </p>
          )}
          {idNeumatico && lecturaSoloDispositivo && (
            <p className="inspeccion-nota" role="status">
              Lectura Bluetooth: la PSI solo llega con el medidor (P). Use Limpiar PSI si debe repetir.
            </p>
          )}
          <div className="form-group">
            <label htmlFor="insp-psi">Presión medida</label>
            <input
              id="insp-psi"
              className="form-input"
              inputMode="decimal"
              value={presion}
              onChange={(e) => setPresion(e.target.value)}
              placeholder={lecturaSoloDispositivo ? 'Desde dispositivo…' : 'Ej. 110'}
              disabled={inputsMedicionBloqueados}
              readOnly={lecturaSoloDispositivo}
              aria-readonly={lecturaSoloDispositivo}
            />
          </div>

          <div className="inspeccion-semaforo" aria-live="polite">
            {semaforoPres ? (
              <span className={`inspeccion-semaforo-pill ${pillClass(semaforoPres.color)}`}>
                {semaforoPres.color} · {semaforoPres.estado}
              </span>
            ) : (
              <span className="inspeccion-semaforo-pill neutro">Sin clasificar</span>
            )}
          </div>

          <div className="inspeccion-acciones">
            <button
              type="button"
              className="btn btn-primary"
              disabled={savingPres || !idNeumatico || kmMenorAlAnterior}
              onClick={() => void guardarPresion()}
            >
              {savingPres ? 'Guardando…' : 'Guardar presión'}
            </button>
          </div>
        </section>
      </div>

      <div className="form-container">
        <h3 style={{ marginTop: 0 }}>Historial reciente</h3>
        <div className="inspeccion-historial" role="region" aria-label="Historial de mediciones">
          <table>
            <thead>
              <tr>
                <th>Tipo</th>
                <th>Fecha</th>
                <th>Hora</th>
                <th>Máquina</th>
                <th>Posición</th>
                <th>Código</th>
                <th>Origen</th>
                <th>Valor</th>
                <th>Estándar</th>
                <th>Vida útil</th>
                <th>Semáforo</th>
              </tr>
            </thead>
            <tbody>
              {historial.length === 0 ? (
                <tr>
                  <td colSpan={11}>Sin mediciones aún</td>
                </tr>
              ) : (
                historial.map((h) => (
                  <tr key={`${h.tipo}-${h.id}`}>
                    <td>
                      <span
                        className={`inspeccion-tipo-pill ${h.tipo}`}
                        title={h.tipo === 'profundidad' ? 'Profundidad (mm)' : 'Presión (PSI)'}
                      >
                        {h.tipo === 'profundidad' ? 'PROF' : 'PSI'}
                      </span>
                    </td>
                    <td>{h.fecha}</td>
                    <td>{h.hora}</td>
                    <td>{h.maquina}</td>
                    <td>{h.posicion}</td>
                    <td>{h.codigo}</td>
                    <td>{h.origen}</td>
                    <td className="inspeccion-historial-valor">{h.valor}</td>
                    <td className="inspeccion-historial-valor">{h.estandar}</td>
                    <td className="inspeccion-historial-valor">{h.vidaUtil}</td>
                    <td>
                      {h.semaforo ? (
                        <span className={`inspeccion-semaforo-pill ${pillClass(h.semaforo.color)}`}>
                          {h.semaforo.estado}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default InspeccionNeumaticoView;
