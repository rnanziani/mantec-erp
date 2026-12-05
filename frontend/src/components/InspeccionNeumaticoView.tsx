import React, { useCallback, useEffect, useMemo, useState } from 'react';
import './BodegaView.css';
import './InspeccionNeumaticoView.css';
import SearchableSelect from './shared/SearchableSelect';
import { apiFetch, apiUrl } from '../lib/apiClient';
import { formatEnteroKm, parseEnteroKm } from '../utils/formatKm';
import { etiquetaNeumatico } from '../utils/neumaticoEtiqueta';
import { showError, showSuccess } from '../utils/swal';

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

type HistRow = {
  tipo: 'profundidad' | 'presion';
  id: number;
  fecha: string;
  hora: string;
  maquina: string;
  codigo: string;
  origen: string;
  valor: string;
  semaforo?: SemaforoInfo | null;
};

function pillClass(color?: string): string {
  const c = (color || '').toLowerCase();
  if (c === 'verde' || c === 'amarillo' || c === 'rojo') return c;
  return 'neutro';
}

function promedioSurcos(vals: Array<string | number>, n: number): number | null {
  const nums: number[] = [];
  for (let i = 0; i < n; i++) {
    const raw = String(vals[i] ?? '').trim();
    if (!raw) return null; // no promediar surcos vacíos (Number('') === 0)
    const v = Number(raw);
    if (!Number.isFinite(v)) return null;
    nums.push(v);
  }
  if (!nums.length) return null;
  return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10;
}

const InspeccionNeumaticoView: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [savingProf, setSavingProf] = useState(false);
  const [savingPres, setSavingPres] = useState(false);

  const [maquinas, setMaquinas] = useState<Array<{ idmaquina_11: number; numinterno_11?: string; ppu_11?: string }>>([]);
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
  const [neumaticos, setNeumaticos] = useState<
    Array<{
      id_neumatico_31: number;
      cod_neumatico_31: string;
      marca_32?: string;
      modelo_31?: string | null;
      medida_31?: string | null;
    }>
  >([]);

  const [idMaquina, setIdMaquina] = useState('');
  const [idConductor, setIdConductor] = useState('');
  const [idTecnico, setIdTecnico] = useState('');
  const [idNeumatico, setIdNeumatico] = useState('');
  const [codigoLeido, setCodigoLeido] = useState('');
  const [km, setKm] = useState('0');
  const [fecha, setFecha] = useState(new Date().toISOString().slice(0, 10));
  const [hora, setHora] = useState(new Date().toTimeString().slice(0, 5));
  const [origen, setOrigen] = useState<Origen>('manual');

  const [cantidadSurcos, setCantidadSurcos] = useState<3 | 4 | 5>(4);
  const [surcos, setSurcos] = useState(['', '', '', '', '']);
  const [presion, setPresion] = useState('');

  const [semaforoProf, setSemaforoProf] = useState<SemaforoInfo | null>(null);
  const [semaforoPres, setSemaforoPres] = useState<SemaforoInfo | null>(null);
  const [historial, setHistorial] = useState<HistRow[]>([]);

  const maquinaOptions = useMemo(
    () =>
      maquinas.map((m) => ({
        value: String(m.idmaquina_11),
        label: `${m.ppu_11 || ''} — ${m.numinterno_11 || ''}`.trim().toUpperCase(),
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

  const neumaticoOptions = useMemo(
    () =>
      neumaticos.map((n) => ({
        value: String(n.id_neumatico_31),
        label: etiquetaNeumatico(n).toUpperCase(),
      })),
    [neumaticos]
  );

  const promedio = useMemo(
    () => promedioSurcos(surcos, cantidadSurcos),
    [surcos, cantidadSurcos]
  );

  const loadCatalogos = useCallback(async () => {
    setLoading(true);
    try {
      const urls = [apiUrl('/maquinas'), apiUrl('/trabajadores'), apiUrl('/tecnicos'), apiUrl('/neumaticos')];
      const ress = await Promise.all(urls.map((u) => apiFetch(u)));
      const jsons = (await Promise.all(ress.map((r) => r.json()))) as ApiResponse<unknown[]>[];
      const [mq, tr, te, ne] = jsons;
      if (mq.success && Array.isArray(mq.data)) setMaquinas(mq.data as typeof maquinas);
      if (tr.success && Array.isArray(tr.data)) setTrabajadores(tr.data as typeof trabajadores);
      if (te.success && Array.isArray(te.data)) {
        // Solo técnicos activos (estado_21 = true), mismo criterio que recepción/expediente
        const todos = te.data as typeof tecnicos;
        setTecnicos(todos.filter((t) => t.estado_21 !== false));
      }
      if (ne.success && Array.isArray(ne.data)) setNeumaticos(ne.data as typeof neumaticos);
    } catch (err) {
      console.error(err);
      await showError('Error', 'No se pudieron cargar catálogos');
    } finally {
      setLoading(false);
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
          rows.push({
            tipo: 'profundidad',
            id: Number(r.idmedicion_102),
            fecha: String(r.fecha_102 || '').slice(0, 10),
            hora: String(r.hora_102 || '').slice(0, 8),
            maquina: `${r.maquina_ppu || ''} ${r.maquina_numinterno || ''}`.trim().toUpperCase(),
            codigo: String(r.cod_neumatico_31 || r.cod_neumatico_leido_102 || '').toUpperCase(),
            origen: String(r.origen_102 || '').toUpperCase(),
            valor: `${r.promedio_102} MM`,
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
            codigo: String(r.cod_neumatico_31 || r.cod_neumatico_leido_103 || '').toUpperCase(),
            origen: String(r.origen_103 || '').toUpperCase(),
            valor: `${r.presion_103} PSI`,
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
    if (promedio == null) {
      setSemaforoProf(null);
      return;
    }
    const t = window.setTimeout(() => {
      void (async () => {
        try {
          const res = await apiFetch(apiUrl(`/mediciones-profundidad/evaluar?mm=${encodeURIComponent(String(promedio))}`));
          const data = (await res.json()) as ApiResponse<{ semaforo: SemaforoInfo | null }>;
          if (data.success) setSemaforoProf(data.data?.semaforo ?? null);
        } catch {
          /* ignore live eval errors */
        }
      })();
    }, 280);
    return () => window.clearTimeout(t);
  }, [promedio]);

  useEffect(() => {
    const psi = Number(presion);
    if (!Number.isFinite(psi) || presion.trim() === '') {
      setSemaforoPres(null);
      return;
    }
    const t = window.setTimeout(() => {
      void (async () => {
        try {
          const res = await apiFetch(apiUrl(`/mediciones-presion/evaluar?psi=${encodeURIComponent(String(psi))}`));
          const data = (await res.json()) as ApiResponse<{ semaforo: SemaforoInfo | null }>;
          if (data.success) setSemaforoPres(data.data?.semaforo ?? null);
        } catch {
          /* ignore */
        }
      })();
    }, 280);
    return () => window.clearTimeout(t);
  }, [presion]);

  const setSurcoAt = (idx: number, value: string) => {
    setSurcos((prev) => {
      const next = [...prev];
      next[idx] = value;
      return next;
    });
  };

  const validarCabecera = (): string | null => {
    if (!idMaquina) return 'Seleccione máquina';
    if (!idConductor) return 'Seleccione conductor';
    if (!idTecnico) return 'Seleccione técnico';
    if (!idNeumatico && !codigoLeido.trim()) return 'Seleccione neumático o ingrese código leído';
    const kmNum = parseEnteroKm(km);
    if (kmNum == null || kmNum < 0) return 'Kilometraje inválido';
    return null;
  };

  const resolverCodigo = async () => {
    const cod = codigoLeido.trim();
    if (!cod) {
      await showError('Código', 'Escriba el código leído por el dispositivo');
      return;
    }
    try {
      const res = await apiFetch(apiUrl(`/mediciones-profundidad/resolver-codigo/${encodeURIComponent(cod)}`));
      const data = (await res.json()) as ApiResponse<{ idneumatico_102: number; cod_neumatico_leido_102: string }>;
      if (!data.success || !data.data) {
        await showError('No encontrado', data.error || 'El código no está en el padrón');
        return;
      }
      setIdNeumatico(String(data.data.idneumatico_102));
      setCodigoLeido(data.data.cod_neumatico_leido_102 || cod);
      await showSuccess('OK', 'Neumático resuelto desde el padrón');
    } catch (err) {
      console.error(err);
      await showError('Error', 'No se pudo resolver el código');
    }
  };

  const onNeumaticoChange = (val: string) => {
    setIdNeumatico(val);
    const n = neumaticos.find((x) => String(x.id_neumatico_31) === val);
    if (n && !codigoLeido.trim()) setCodigoLeido(n.cod_neumatico_31);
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
      const body: Record<string, unknown> = {
        idmaquina_102: Number(idMaquina),
        km_maquina_102: parseEnteroKm(km),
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
      };
      if (idNeumatico) body.idneumatico_102 = Number(idNeumatico);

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
      const body: Record<string, unknown> = {
        idmaquina_103: Number(idMaquina),
        km_maquina_103: parseEnteroKm(km),
        idconductor_103: Number(idConductor),
        idtecnico_103: Number(idTecnico),
        fecha_103: fecha,
        hora_103: hora.length === 5 ? `${hora}:00` : hora,
        origen_103: origen,
        presion_103: psi,
        cod_neumatico_leido_103: codigoLeido.trim() || null,
      };
      if (idNeumatico) body.idneumatico_103 = Number(idNeumatico);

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
      <div className="view-header">
        <h2>Inspección neumáticos</h2>
        <div className="view-header-actions">
          <button type="button" className="btn btn-secondary" onClick={() => void loadHistorial()}>
            Actualizar historial
          </button>
        </div>
      </div>

      <p className="inspeccion-nota">
        Plan A: dispositivo (Bluetooth). Plan B: origen Manual. Misma pantalla; el semáforo usa los rangos de
        profundidad/presión.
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
              aria-label="Buscar o seleccionar máquina"
              emptyMessage="Sin máquinas"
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
              aria-label="Buscar o seleccionar conductor"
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
              aria-label="Buscar o seleccionar técnico"
              emptyMessage="Sin técnicos"
            />
          </div>
          <div className="form-group">
            <label htmlFor="insp-neu">Neumático</label>
            <SearchableSelect
              id="insp-neu"
              value={idNeumatico}
              onChange={onNeumaticoChange}
              options={neumaticoOptions}
              placeholder="Código / marca..."
              uppercase
              aria-label="Buscar o seleccionar neumático"
              emptyMessage="Sin neumáticos"
            />
          </div>
          <div className="form-group">
            <label htmlFor="insp-km">Kilometraje</label>
            <input
              id="insp-km"
              className="form-input"
              value={km}
              onChange={(e) => setKm(formatEnteroKm(e.target.value))}
              inputMode="numeric"
              aria-label="Kilometraje"
            />
          </div>
        </div>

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
            <label htmlFor="insp-origen">Origen lectura</label>
            <select
              id="insp-origen"
              className="form-input inspeccion-uppercase"
              value={origen}
              onChange={(e) => setOrigen(e.target.value as Origen)}
            >
              <option value="bluetooth">BLUETOOTH (DISPOSITIVO)</option>
              <option value="manual">MANUAL (PLAN B)</option>
            </select>
          </div>
        </div>

        <div className="inspeccion-codigo-row">
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label htmlFor="insp-cod">Código leído (eco Bluetooth)</label>
            <input
              id="insp-cod"
              className="form-input inspeccion-uppercase"
              value={codigoLeido}
              onChange={(e) => setCodigoLeido(e.target.value.toUpperCase())}
              placeholder="Ej. T26GY0123"
              aria-describedby="insp-cod-help"
              autoCapitalize="characters"
            />
            <small id="insp-cod-help" className="inspeccion-nota">
              SI VIENE DEL DISPOSITIVO, RESUÉLVELO CONTRA EL PADRÓN.
            </small>
          </div>
          <button type="button" className="btn btn-secondary" onClick={() => void resolverCodigo()}>
            Resolver código
          </button>
        </div>
      </div>

      <div className="inspeccion-paneles">
        <section className="inspeccion-panel" aria-labelledby="insp-prof-title">
          <h3 id="insp-prof-title">Profundidad (mm)</h3>
          <div className="form-group">
            <label htmlFor="insp-nsurcos">Cantidad de surcos</label>
            <select
              id="insp-nsurcos"
              className="form-input"
              value={cantidadSurcos}
              onChange={(e) => setCantidadSurcos(Number(e.target.value) as 3 | 4 | 5)}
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
                />
              </div>
            ))}
          </div>

          <div className="inspeccion-semaforo" aria-live="polite">
            <span>Promedio: <strong>{promedio != null ? `${promedio} mm` : '—'}</strong></span>
            {semaforoProf ? (
              <span className={`inspeccion-semaforo-pill ${pillClass(semaforoProf.color)}`}>
                {semaforoProf.color} · {semaforoProf.estado}
              </span>
            ) : (
              <span className="inspeccion-semaforo-pill neutro">Sin clasificar</span>
            )}
          </div>

          <div className="inspeccion-acciones">
            <button type="button" className="btn btn-primary" disabled={savingProf} onClick={() => void guardarProfundidad()}>
              {savingProf ? 'Guardando…' : 'Guardar profundidad'}
            </button>
          </div>
        </section>

        <section className="inspeccion-panel" aria-labelledby="insp-pres-title">
          <h3 id="insp-pres-title">Presión (PSI)</h3>
          <div className="form-group">
            <label htmlFor="insp-psi">Presión medida</label>
            <input
              id="insp-psi"
              className="form-input"
              inputMode="decimal"
              value={presion}
              onChange={(e) => setPresion(e.target.value)}
              placeholder="Ej. 110"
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
            <button type="button" className="btn btn-primary" disabled={savingPres} onClick={() => void guardarPresion()}>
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
                <th>Código</th>
                <th>Origen</th>
                <th>Valor</th>
                <th>Semáforo</th>
              </tr>
            </thead>
            <tbody>
              {historial.length === 0 ? (
                <tr>
                  <td colSpan={8}>Sin mediciones aún</td>
                </tr>
              ) : (
                historial.map((h) => (
                  <tr key={`${h.tipo}-${h.id}`}>
                    <td>{h.tipo === 'profundidad' ? 'Profundidad' : 'Presión'}</td>
                    <td>{h.fecha}</td>
                    <td>{h.hora}</td>
                    <td>{h.maquina}</td>
                    <td>{h.codigo}</td>
                    <td>{h.origen}</td>
                    <td>{h.valor}</td>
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
