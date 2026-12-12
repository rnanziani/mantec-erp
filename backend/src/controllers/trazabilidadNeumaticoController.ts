import { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import PdfPrinter from 'pdfmake';
import { pool } from '../db.js';
import type { PdfDocumentDefinition } from '../utils/pdfTypes.js';
import { CAPACIDAD_TREN_DELANTERO, esTrenDelantero } from '../utils/trenNeumatico.js';
import {
  borrarFotosActa,
  rutaAbsolutaFoto,
  type FotoGuardada,
} from '../utils/fotoLlanta.js';
import { limpiarFotosSinDano } from './fotoLlantaController.js';
import { limpiarFotosBaja } from './fotoBajaController.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadDiagramaPosicionesDataUrl(): string | null {
  try {
    const fullPath = path.join(__dirname, '../../assets/acta-neumaticos', 'diagrama-posiciones.png');
    const base64 = fs.readFileSync(fullPath).toString('base64');
    return `data:image/png;base64,${base64}`;
  } catch {
    return null;
  }
}

const MAESTRO = 'tbl_76_m_trazabilidad_neumatico';

function pgErr(error: unknown): { code: string; constraint: string; detail: string; message: string } {
  const o = error && typeof error === 'object' ? (error as Record<string, unknown>) : {};
  return {
    code: o.code != null ? String(o.code) : '',
    constraint: o.constraint != null ? String(o.constraint) : '',
    detail: o.detail != null ? String(o.detail) : '',
    message: error instanceof Error ? error.message : 'Error desconocido',
  };
}

function errorAlGrabarIntervencion(
  error: unknown,
  accion: 'crear' | 'actualizar'
): { status: number; error: string; message: string } {
  const e = pgErr(error);
  const extra = [e.detail, e.message].filter((x, i, a) => x && a.indexOf(x) === i).join(' — ');
  if (e.code === '23505' && (e.constraint === 'uk_tbl_77_acta_posicion' || e.constraint === 'uk_tbl_77_pos')) {
    return { status: 400, error: 'La misma posición no se puede repetir en el montaje', message: extra };
  }
  if (e.code === '23505' && e.constraint === 'uk_tbl_77_neu') {
    return {
      status: 400,
      error: 'El mismo N° Fuego no puede montarse dos veces en esta intervención',
      message: extra,
    };
  }
  if (e.code === '23505' && e.constraint === 'uk_tbl_76_folio') {
    return { status: 400, error: 'El folio de esta intervención ya existe. Intente grabar de nuevo.', message: extra };
  }
  if (e.code === '23505') {
    return {
      status: 400,
      error: 'Ya existe un registro que choca con esta intervención (neumático, posición o folio).',
      message: extra,
    };
  }
  if (e.code === '23503') {
    return {
      status: 400,
      error: 'Máquina, conductor, técnico, neumático o posición no es válido.',
      message: extra,
    };
  }
  if (e.code === '23502') {
    const hist = /id_historial_34/i.test(`${e.message} ${e.detail}`);
    return {
      status: 400,
      error: hist
        ? 'El historial de neumáticos no tiene correlativo. En DBeaver ejecute database/fix_tbl_34_historial_id_default.sql con Alt+X.'
        : 'Falta un dato obligatorio para grabar la intervención.',
      message: extra,
    };
  }
  if (e.code === '22P02') {
    return {
      status: 400,
      error: 'Hay un dato con formato inválido (fecha, hora, odómetro o identificador).',
      message: extra,
    };
  }
  if ((e.code === '42703' || e.code === '42P01') && /idposicion_80|tbl_81_foto_baja_dano|foto_(archivo|mini|bytes|tipo|en)_81/i.test(extra)) {
    return {
      status: 500,
      error: 'Falta la posición o la foto de la baja. En DBeaver ejecute database/alter_tbl_80_baja_posicion_foto.sql con Alt+X.',
      message: extra,
    };
  }
  if (e.code === '42703' && /idposicion_79/i.test(extra)) {
    return {
      status: 500,
      error: 'Falta la posición de la llanta. En DBeaver ejecute database/alter_tbl_79_posicion_llanta.sql con Alt+X.',
      message: extra,
    };
  }
  if (e.code === '42703' && /foto_(archivo|mini|bytes|tipo|en)_79/i.test(extra)) {
    return {
      status: 500,
      error: 'Falta la ficha de la foto. En DBeaver ejecute database/alter_tbl_79_foto_llanta.sql con Alt+X.',
      message: extra,
    };
  }
  if (e.code === '42703') {
    return {
      status: 500,
      error: 'Falta una columna en la base. En DBeaver ejecute database/alter_tbl_31_bloquea_ocupacion.sql con Alt+X.',
      message: extra,
    };
  }
  return {
    status: 500,
    error: accion === 'crear' ? 'Error al crear la intervención' : 'Error al actualizar la intervención',
    message: extra || 'Error desconocido',
  };
}

const MAESTRO_SELECT = `
  SELECT
    m.idtrazabilidad_76,
    m.folio_76,
    m.idmaquina_76,
    m.idconductor_76,
    m.idtecnico_76,
    m.km_maquina_76,
    m.fecha_76,
    m.hora_76,
    m.observacion_76,
    m.balanceo_76,
    m.creado_en,
    m.actualizado_en,
    mq.numinterno_11 AS maquina_numinterno,
    mq.ppu_11 AS maquina_ppu,
    CONCAT(t.nombre_06, ' ', COALESCE(t.apaterno_06, ''), ' ', COALESCE(t.amaterno_06, '')) AS conductor_nombre,
    CONCAT(tec.nombres_21, ' ', COALESCE(tec.a_paterno_21, ''), ' ', COALESCE(tec.a_materno_21, '')) AS tecnico_nombre
  FROM ${MAESTRO} m
  INNER JOIN tbl_11_maquina mq ON mq.idmaquina_11 = m.idmaquina_76
  INNER JOIN tbl_06_trabajador t ON t.idtrabajador_06 = m.idconductor_76
  INNER JOIN tbl_21_tecnico tec ON tec.id_tecnico_21 = m.idtecnico_76
`;

type DetallesBody = {
  montajes?: Array<{ idneumatico_77: number; idposicion_77: number; observacion_77?: string | null }>;
  rotaciones?: Array<{
    idneumatico_78: number;
    idposicion_origen_78: number;
    idposicion_destino_78: number;
    idpatron_78?: number | null;
    observacion_78?: string | null;
  }>;
  llantas?: Array<{
    idllanta_79: number;
    idposicion_79?: number | null;
    iddano_llanta_79?: number | null;
    observacion_79?: string | null;
  }>;
  bajas?: Array<{
    idneumatico_80: number;
    iddano_neumatico_80: number;
    idposicion_80?: number | null;
    observacion_80?: string | null;
  }>;
};

function validarCabecera(body: {
  idmaquina_76?: number;
  idconductor_76?: number;
  idtecnico_76?: number;
  km_maquina_76?: number;
}): string | null {
  if (!body.idmaquina_76) return 'Máquina es requerida';
  if (!body.idconductor_76) return 'Conductor es requerido';
  if (!body.idtecnico_76) return 'Técnico es requerido';
  if (body.km_maquina_76 == null || Number(body.km_maquina_76) < 0) return 'Odómetro / km inválido';
  return null;
}

function validarDetalles(d: DetallesBody): string | null {
  const n =
    (d.montajes?.length || 0) +
    (d.rotaciones?.length || 0) +
    (d.llantas?.length || 0) +
    (d.bajas?.length || 0);
  if (n < 1) return 'Debe cargar al menos una línea en algún detalle';
  const montajes = d.montajes || [];
  const neus = montajes.map((x) => Number(x.idneumatico_77));
  const poss = montajes.map((x) => Number(x.idposicion_77));
  if (neus.some((id) => !Number.isFinite(id) || id <= 0) || poss.some((id) => !Number.isFinite(id) || id <= 0)) {
    return 'En montaje debe indicar neumático y posición';
  }
  if (new Set(poss).size !== poss.length) {
    return 'La misma posición no se puede repetir en el montaje de cubiertas nuevas';
  }
  for (const r of d.rotaciones || []) {
    if (Number(r.idposicion_origen_78) === Number(r.idposicion_destino_78)) {
      return 'En rotación el origen y el destino deben ser distintos';
    }
  }
  const posBaja = (d.bajas || []).map((x) => Number(x.idposicion_80));
  for (const b of d.bajas || []) {
    if (!b.iddano_neumatico_80) return 'En baja debe indicar el tipo de daño';
    if (!Number.isFinite(Number(b.idposicion_80)) || Number(b.idposicion_80) <= 0) {
      return 'En baja debe indicar la posición del plano, P1 a P9';
    }
  }
  if (new Set(posBaja).size !== posBaja.length) {
    return 'La misma posición no se puede repetir en las líneas de baja';
  }
  const posLlanta = (d.llantas || []).map((x) => Number(x.idposicion_79));
  if (posLlanta.some((id) => !Number.isFinite(id) || id <= 0)) {
    return 'En llanta debe indicar la posición del bus de donde sale o donde se instala';
  }
  if (new Set(posLlanta).size !== posLlanta.length) {
    return 'La misma posición no se puede repetir en las líneas de llanta';
  }
  return null;
}

type Ubicacion = { idneu: number; idpos: number | null; idmaq: number };
type Ocupacion = { neumaticos: number[]; posiciones: number[]; enMaquina: number[]; ubicaciones: Ubicacion[] };

function bloqueaPorCodigo(codigo: string | null | undefined): boolean {
  return !/^TSN/i.test(String(codigo || '').trim());
}

async function mapaBloqueo(ids: number[]): Promise<Map<number, boolean>> {
  const uniq = [...new Set(ids.map(Number).filter((id) => id > 0))];
  const map = new Map<number, boolean>();
  if (uniq.length === 0) return map;
  const r = await pool.query<{ id_neumatico_31: number; cod_neumatico_31: string | null }>(
    `SELECT id_neumatico_31, cod_neumatico_31
       FROM tbl_31_neumatico
      WHERE id_neumatico_31 = ANY($1::int[])`,
    [uniq]
  );
  for (const row of r.rows) {
    map.set(Number(row.id_neumatico_31), bloqueaPorCodigo(row.cod_neumatico_31));
  }
  return map;
}

async function ocupacionMaquina(
  client: { query: typeof pool.query },
  idMaquina: number,
  excluirActa?: number | null
): Promise<Ocupacion> {
  const excluir = excluirActa && Number(excluirActa) > 0 ? Number(excluirActa) : 0;
  const ultimo = await client.query<{
    idneu: number;
    idpos: number | null;
    idmaq: number;
    tipo: number;
    bloquea: boolean | null;
  }>(
    `WITH ev AS (
        SELECT d.idneumatico_77 AS idneu,
               d.idposicion_77 AS idpos,
               m.idmaquina_76 AS idmaq,
               (m.fecha_76 + COALESCE(m.hora_76, time '00:00')) AS ts,
               m.idtrazabilidad_76 AS idacta,
               1 AS tipo
          FROM tbl_77_d_montaje_neumatico d
          JOIN tbl_76_m_trazabilidad_neumatico m ON m.idtrazabilidad_76 = d.idtrazabilidad_77
        UNION ALL
        SELECT d.idneumatico_78,
               d.idposicion_destino_78,
               m.idmaquina_76,
               (m.fecha_76 + COALESCE(m.hora_76, time '00:00')),
               m.idtrazabilidad_76,
               2
          FROM tbl_78_d_rotacion_neumatico d
          JOIN tbl_76_m_trazabilidad_neumatico m ON m.idtrazabilidad_76 = d.idtrazabilidad_78
        UNION ALL
        SELECT d.idneumatico_80,
               NULL::int4,
               m.idmaquina_76,
               (m.fecha_76 + COALESCE(m.hora_76, time '00:00')),
               m.idtrazabilidad_76,
               3
          FROM tbl_80_d_baja_neumatico d
          JOIN tbl_76_m_trazabilidad_neumatico m ON m.idtrazabilidad_76 = d.idtrazabilidad_80
      ),
      ult AS (
        SELECT DISTINCT ON (idneu) idneu, idpos, idmaq, tipo
          FROM ev
         WHERE ($1::int = 0 OR idacta <> $1::int)
         ORDER BY idneu, ts DESC, idacta DESC, tipo DESC
      )
      SELECT ult.idneu, ult.idpos, ult.idmaq, ult.tipo,
             (n.cod_neumatico_31 IS NULL OR UPPER(BTRIM(n.cod_neumatico_31)) NOT LIKE 'TSN%') AS bloquea
        FROM ult
        LEFT JOIN tbl_31_neumatico n ON n.id_neumatico_31 = ult.idneu
       WHERE ult.tipo <> 3`,
    [excluir]
  );
  const montados = await client.query<{ id_neumatico_31: number }>(
    `SELECT n.id_neumatico_31
       FROM tbl_31_neumatico n
       JOIN tbl_33_estado_neumatico e ON e.id_estado_33 = n.id_estado_31
      WHERE UPPER(TRIM(e.estado_33)) IN ('MONTADO', 'BAJA')
        AND UPPER(BTRIM(n.cod_neumatico_31)) NOT LIKE 'TSN%'`
  );
  const neumaticos = new Set<number>([
    ...ultimo.rows.filter((r) => r.bloquea !== false).map((r) => Number(r.idneu)),
    ...montados.rows.map((r) => Number(r.id_neumatico_31)),
  ]);
  const posiciones = new Set<number>(
    ultimo.rows
      .filter((r) => Number(r.idmaq) === Number(idMaquina) && r.idpos != null)
      .map((r) => Number(r.idpos))
  );
  const enMaquina = [
    ...new Set(
      ultimo.rows
        .filter((r) => Number(r.idmaq) === Number(idMaquina))
        .map((r) => Number(r.idneu))
    ),
  ];
  const ubicaciones = ultimo.rows.map((r) => ({
    idneu: Number(r.idneu),
    idpos: r.idpos == null ? null : Number(r.idpos),
    idmaq: Number(r.idmaq),
  }));
  return { neumaticos: [...neumaticos], posiciones: [...posiciones], enMaquina, ubicaciones };
}

async function idsTrenDelantero(): Promise<Set<number>> {
  const pos = await pool.query<{ idposicion_73: number; codigo_73: string; numero_73: number | null }>(
    `SELECT idposicion_73, codigo_73, numero_73 FROM tbl_73_posicion_neumatico`
  );
  return new Set(
    pos.rows
      .filter((r) => esTrenDelantero(r.codigo_73, r.numero_73))
      .map((r) => Number(r.idposicion_73))
  );
}

async function validarOcupacionMontaje(
  idMaquina: number,
  d: DetallesBody,
  excluirActa?: number | null
): Promise<string | null> {
  const oc = await ocupacionMaquina(pool, idMaquina, excluirActa);
  const ocupNeu = new Set(oc.neumaticos);
  const ocupPos = new Set(oc.posiciones);
  const idsMontaje = (d.montajes || []).map((x) => Number(x.idneumatico_77));
  const bloqueo = await mapaBloqueo(idsMontaje);
  const bloqueadosEnCarga = idsMontaje.filter((id) => bloqueo.get(id) !== false);
  if (new Set(bloqueadosEnCarga).size !== bloqueadosEnCarga.length) {
    return 'El mismo N° Fuego no puede montarse en dos posiciones';
  }
  for (const x of d.montajes || []) {
    const idNeu = Number(x.idneumatico_77);
    const bloquea = bloqueo.get(idNeu) !== false;
    if (bloquea && ocupNeu.has(idNeu)) {
      return 'Hay un N° Fuego que ya está montado o dado de baja; no está disponible';
    }
    if (ocupPos.has(Number(x.idposicion_77))) {
      return 'Hay una posición que ya está ocupada en esta máquina';
    }
  }
  const idsDel = await idsTrenDelantero();
  const ocupadasDel = oc.posiciones.filter((id) => idsDel.has(id)).length;
  const nuevasDel = (d.montajes || []).filter((x) => idsDel.has(Number(x.idposicion_77))).length;
  if (ocupadasDel + nuevasDel > CAPACIDAD_TREN_DELANTERO) {
    return 'El tren delantero solo admite 2 neumáticos; no se puede cargar un tercero';
  }
  return null;
}

function posicionEnActa(idNeu: number, d: DetallesBody, oc: Ocupacion, idMaquina: number): number | null {
  const rot = (d.rotaciones || []).find((r) => Number(r.idneumatico_78) === idNeu);
  if (rot) return Number(rot.idposicion_destino_78) || null;
  const mon = (d.montajes || []).find((m) => Number(m.idneumatico_77) === idNeu);
  if (mon) return Number(mon.idposicion_77) || null;
  const ub = oc.ubicaciones.find((u) => u.idneu === idNeu && u.idmaq === Number(idMaquina));
  return ub?.idpos ?? null;
}

/** Rotación solo con cubiertas de esta patente. La baja admite cubiertas libres si la patente no tiene ninguna asignada. */
async function validarNeumaticosDeLaMaquina(
  idMaquina: number,
  d: DetallesBody,
  excluirActa?: number | null
): Promise<string | null> {
  const oc = await ocupacionMaquina(pool, idMaquina, excluirActa);
  const enMaquina = new Set(oc.enMaquina);
  for (const x of d.montajes || []) {
    enMaquina.add(Number(x.idneumatico_77));
  }
  for (const r of d.rotaciones || []) {
    const idNeu = Number(r.idneumatico_78);
    if (!enMaquina.has(idNeu)) {
      return 'En rotación solo puede usar neumáticos montados en la patente de la cabecera. Si otra unidad prestó una cubierta, informe a jefatura para que el administrador regularice la trazabilidad.';
    }
  }
  const idsBaja = (d.bajas || []).map((b) => Number(b.idneumatico_80));
  const estados = idsBaja.length
    ? await pool.query<{ id_neumatico_31: number; estado_33: string | null }>(
        `SELECT n.id_neumatico_31, e.estado_33
         FROM tbl_31_neumatico n
         LEFT JOIN tbl_33_estado_neumatico e ON e.id_estado_33 = n.id_estado_31
         WHERE n.id_neumatico_31 = ANY($1::int[])`,
        [idsBaja]
      )
    : { rows: [] as Array<{ id_neumatico_31: number; estado_33: string | null }> };
  const estadoDe = new Map(estados.rows.map((r) => [Number(r.id_neumatico_31), String(r.estado_33 || '').trim().toUpperCase()]));
  const yaEnActa = new Set<number>();
  if (excluirActa && Number(excluirActa) > 0) {
    const prev = await pool.query<{ idneumatico_80: number }>(
      `SELECT idneumatico_80 FROM tbl_80_d_baja_neumatico WHERE idtrazabilidad_80 = $1`,
      [excluirActa]
    );
    prev.rows.forEach((r) => yaEnActa.add(Number(r.idneumatico_80)));
  }
  const posiciones = await pool.query<{ idposicion_73: number }>(
    `SELECT idposicion_73 FROM tbl_73_posicion_neumatico WHERE activo_73 = true`
  );
  const posActivas = new Set(posiciones.rows.map((r) => Number(r.idposicion_73)));

  for (const b of d.bajas || []) {
    const idNeu = Number(b.idneumatico_80);
    const idPos = Number(b.idposicion_80);
    if (!posActivas.has(idPos)) return 'La posición de la baja debe ser una del plano activo, P1 a P9';
    const enOtra = oc.ubicaciones.some((u) => u.idneu === idNeu && u.idmaq !== Number(idMaquina));
    if (enOtra) {
      return 'Esa cubierta está montada en otra máquina. Informe a jefatura para que el administrador regularice la trazabilidad.';
    }
    const estado = estadoDe.get(idNeu) || '';
    if (estado === 'BAJA' && !yaEnActa.has(idNeu)) {
      return 'Esa cubierta ya está dada de baja';
    }
    if (enMaquina.size > 0) {
      if (!enMaquina.has(idNeu)) {
        return 'Esta patente tiene cubiertas asignadas. En baja use esas cubiertas. Si otra unidad prestó una, informe a jefatura.';
      }
      const esperada = posicionEnActa(idNeu, d, oc, idMaquina);
      if (esperada && esperada !== idPos) {
        return 'La posición de la baja debe ser la del último montaje o de la rotación de esta acta';
      }
    } else if (estado === 'MONTADO' && !yaEnActa.has(idNeu)) {
      return 'Esa cubierta figura montada. No se puede dar de baja desde una patente sin cubiertas asignadas.';
    }
  }
  return null;
}

async function idEstado(client: { query: typeof pool.query }, nombre: string): Promise<number | null> {
  const r = await client.query<{ id_estado_33: number }>(
    `SELECT id_estado_33 FROM tbl_33_estado_neumatico WHERE UPPER(TRIM(estado_33)) = $1 LIMIT 1`,
    [nombre]
  );
  return r.rows[0]?.id_estado_33 ?? null;
}

async function insertarDetalles(
  client: { query: typeof pool.query },
  idMaestro: number,
  d: DetallesBody,
  fotosPrevias?: Map<number, FotoGuardada>
): Promise<void> {
  for (const x of d.montajes || []) {
    await client.query(
      `INSERT INTO tbl_77_d_montaje_neumatico (idtrazabilidad_77, idneumatico_77, idposicion_77, observacion_77)
       VALUES ($1::int, $2::int, $3::int, $4::text)`,
      [idMaestro, x.idneumatico_77, x.idposicion_77, x.observacion_77?.trim() || null]
    );
  }
  for (const x of d.rotaciones || []) {
    await client.query(
      `INSERT INTO tbl_78_d_rotacion_neumatico
        (idtrazabilidad_78, idneumatico_78, idposicion_origen_78, idposicion_destino_78, idpatron_78, observacion_78)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        idMaestro,
        x.idneumatico_78,
        x.idposicion_origen_78,
        x.idposicion_destino_78,
        x.idpatron_78 || null,
        x.observacion_78?.trim() || null,
      ]
    );
  }
  for (const x of d.llantas || []) {
    const previa = x.iddano_llanta_79 ? fotosPrevias?.get(Number(x.idposicion_79)) : undefined;
    const conservar = Boolean(previa?.foto_archivo_79);
    await client.query(
      `INSERT INTO tbl_79_d_llanta_trazabilidad
        (idtrazabilidad_79, idllanta_79, idposicion_79, iddano_llanta_79, observacion_79,
         foto_archivo_79, foto_mini_79, foto_bytes_79, foto_tipo_79, foto_en_79)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        idMaestro,
        x.idllanta_79,
        x.idposicion_79,
        x.iddano_llanta_79 || null,
        x.observacion_79?.trim() || null,
        conservar ? previa?.foto_archivo_79 : null,
        conservar ? previa?.foto_mini_79 : null,
        conservar ? previa?.foto_bytes_79 : null,
        conservar ? previa?.foto_tipo_79 : null,
        conservar ? previa?.foto_en_79 : null,
      ]
    );
  }
  for (const x of d.bajas || []) {
    await client.query(
      `INSERT INTO tbl_80_d_baja_neumatico (idtrazabilidad_80, idneumatico_80, iddano_neumatico_80, idposicion_80, observacion_80)
       VALUES ($1, $2, $3, $4, $5)`,
      [idMaestro, x.idneumatico_80, x.iddano_neumatico_80, x.idposicion_80, x.observacion_80?.trim() || null]
    );
  }
}

async function aplicarEfectos(
  client: { query: typeof pool.query },
  cab: {
    idconductor_76: number;
    idmaquina_76: number;
    idtecnico_76: number;
    km_maquina_76: number;
    fecha_76?: string | null;
    hora_76?: string | null;
    balanceo_76?: boolean;
  },
  d: DetallesBody
): Promise<void> {
  const idMontado = await idEstado(client, 'MONTADO');
  const idBaja = await idEstado(client, 'BAJA');
  const fechaMov = cab.fecha_76
    ? `${cab.fecha_76} ${cab.hora_76 || '00:00:00'}`
    : null;

  const registrar = async (idNeu: number, obs: string) => {
    const cod = await client.query<{ cod_neumatico_31: string }>(
      `SELECT cod_neumatico_31 FROM tbl_31_neumatico WHERE id_neumatico_31 = $1`,
      [idNeu]
    );
    const codigo = cod.rows[0]?.cod_neumatico_31;
    if (!codigo) return;
    const histVals = [
      codigo,
      cab.idconductor_76,
      cab.idmaquina_76,
      cab.km_maquina_76,
      cab.idtecnico_76,
      cab.balanceo_76 === true,
      fechaMov,
      obs,
    ];
    try {
      await client.query(
        `INSERT INTO tbl_34_historial_neumatico
          (cod_neumatico_34, id_conductor_34, id_maquina_34, kilometraje_34, id_tecnico_34, balanceo_34, fecha_movimiento_34, observaciones_34)
         VALUES ($1::varchar, $2::int, $3::int, $4::numeric, $5::int, $6::boolean, COALESCE($7::timestamptz, NOW()), $8::text)`,
        histVals
      );
    } catch (err) {
      const e = pgErr(err);
      if (e.code !== '23502' || !/id_historial_34/i.test(`${e.message} ${e.detail}`)) {
        throw err;
      }
      await client.query(
        `INSERT INTO tbl_34_historial_neumatico
          (id_historial_34, cod_neumatico_34, id_conductor_34, id_maquina_34, kilometraje_34, id_tecnico_34, balanceo_34, fecha_movimiento_34, observaciones_34)
         SELECT COALESCE(MAX(id_historial_34), 0) + 1,
                $1::varchar, $2::int, $3::int, $4::numeric, $5::int, $6::boolean,
                COALESCE($7::timestamptz, NOW()), $8::text
           FROM tbl_34_historial_neumatico`,
        histVals
      );
    }
  };

  for (const x of d.montajes || []) {
    if (idMontado) {
      await client.query(
        `UPDATE tbl_31_neumatico SET id_estado_31 = $1
          WHERE id_neumatico_31 = $2 AND UPPER(BTRIM(cod_neumatico_31)) NOT LIKE 'TSN%'`,
        [idMontado, x.idneumatico_77]
      );
    }
    await registrar(x.idneumatico_77, 'Montaje (trazabilidad)');
  }
  for (const x of d.rotaciones || []) {
    if (idMontado) {
      await client.query(
        `UPDATE tbl_31_neumatico SET id_estado_31 = $1
          WHERE id_neumatico_31 = $2 AND UPPER(BTRIM(cod_neumatico_31)) NOT LIKE 'TSN%'`,
        [idMontado, x.idneumatico_78]
      );
    }
    await registrar(x.idneumatico_78, 'Rotación (trazabilidad)');
  }
  for (const x of d.bajas || []) {
    if (idBaja) {
      await client.query(
        `UPDATE tbl_31_neumatico SET id_estado_31 = $1
          WHERE id_neumatico_31 = $2 AND UPPER(BTRIM(cod_neumatico_31)) NOT LIKE 'TSN%'`,
        [idBaja, x.idneumatico_80]
      );
    }
    await registrar(x.idneumatico_80, 'Baja (trazabilidad)');
  }
}

async function cargarDetalles(id: number) {
  const montajes = await pool.query(
    `SELECT d.*, n.cod_neumatico_31 AS neumatico_codigo, mk.marca_32 AS neumatico_marca,
            p.codigo_73 AS posicion_codigo
     FROM tbl_77_d_montaje_neumatico d
     JOIN tbl_31_neumatico n ON n.id_neumatico_31 = d.idneumatico_77
     LEFT JOIN tbl_32_marca_neumatico mk ON mk.id_marca_32 = n.id_marca_31
     JOIN tbl_73_posicion_neumatico p ON p.idposicion_73 = d.idposicion_77
     WHERE d.idtrazabilidad_77 = $1 ORDER BY d.iddetalle_77`,
    [id]
  );
  const rotaciones = await pool.query(
    `SELECT d.*, n.cod_neumatico_31 AS neumatico_codigo, mk.marca_32 AS neumatico_marca,
            po.codigo_73 AS posicion_origen_codigo, pd.codigo_73 AS posicion_destino_codigo,
            pat.codigo_patron_35 AS patron_codigo
     FROM tbl_78_d_rotacion_neumatico d
     JOIN tbl_31_neumatico n ON n.id_neumatico_31 = d.idneumatico_78
     LEFT JOIN tbl_32_marca_neumatico mk ON mk.id_marca_32 = n.id_marca_31
     JOIN tbl_73_posicion_neumatico po ON po.idposicion_73 = d.idposicion_origen_78
     JOIN tbl_73_posicion_neumatico pd ON pd.idposicion_73 = d.idposicion_destino_78
     LEFT JOIN tbl_35_patron_rotacion pat ON pat.id_patron_35 = d.idpatron_78
     WHERE d.idtrazabilidad_78 = $1 ORDER BY d.iddetalle_78`,
    [id]
  );
  const llantas = await pool.query(
    `SELECT d.*, l.descripcion_llanta_36 AS llanta_descripcion, l.codigo_36 AS llanta_codigo,
            p.codigo_73 AS posicion_codigo, p.descripcion_73 AS posicion_descripcion,
            dn.codigo_75 AS dano_codigo, dn.descripcion_75 AS dano_descripcion
     FROM tbl_79_d_llanta_trazabilidad d
     JOIN tbl_36_llanta l ON l.id_llanta_36 = d.idllanta_79
     LEFT JOIN tbl_73_posicion_neumatico p ON p.idposicion_73 = d.idposicion_79
     LEFT JOIN tbl_75_tipo_dano_llanta dn ON dn.iddano_llanta_75 = d.iddano_llanta_79
     WHERE d.idtrazabilidad_79 = $1 ORDER BY d.iddetalle_79`,
    [id]
  );
  const bajas = await pool.query(
    `SELECT d.*, n.cod_neumatico_31 AS neumatico_codigo, mk.marca_32 AS neumatico_marca,
            dn.codigo_74 AS dano_codigo, dn.descripcion_74 AS dano_descripcion, dn.orden_74 AS dano_orden,
            d.idposicion_80, p.codigo_73 AS posicion_codigo,
            f.foto_archivo_81, f.foto_mini_81, f.foto_bytes_81
     FROM tbl_80_d_baja_neumatico d
     JOIN tbl_31_neumatico n ON n.id_neumatico_31 = d.idneumatico_80
     LEFT JOIN tbl_32_marca_neumatico mk ON mk.id_marca_32 = n.id_marca_31
     JOIN tbl_74_tipo_dano_neumatico dn ON dn.iddano_neumatico_74 = d.iddano_neumatico_80
     LEFT JOIN tbl_73_posicion_neumatico p ON p.idposicion_73 = d.idposicion_80
     LEFT JOIN tbl_81_foto_baja_dano f
       ON f.idtrazabilidad_81 = d.idtrazabilidad_80
      AND f.iddano_neumatico_81 = d.iddano_neumatico_80
     WHERE d.idtrazabilidad_80 = $1
     ORDER BY COALESCE(dn.orden_74, 9999) ASC, d.iddetalle_80 ASC`,
    [id]
  );
  return {
    montajes: montajes.rows,
    rotaciones: rotaciones.rows,
    llantas: llantas.rows,
    bajas: bajas.rows,
  };
}

/** Cubiertas montadas hoy por máquina activa. 0 = sin asignar en el ERP. */
export const getMaquinasCubiertas = async (_req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query<{ idmaquina_11: number; cubiertas: number }>(
      `WITH ev AS (
          SELECT d.idneumatico_77 AS idneu,
                 d.idposicion_77 AS idpos,
                 m.idmaquina_76 AS idmaq,
                 (m.fecha_76 + COALESCE(m.hora_76, time '00:00')) AS ts,
                 m.idtrazabilidad_76 AS idacta,
                 1 AS tipo
            FROM tbl_77_d_montaje_neumatico d
            JOIN tbl_76_m_trazabilidad_neumatico m ON m.idtrazabilidad_76 = d.idtrazabilidad_77
          UNION ALL
          SELECT d.idneumatico_78,
                 d.idposicion_destino_78,
                 m.idmaquina_76,
                 (m.fecha_76 + COALESCE(m.hora_76, time '00:00')),
                 m.idtrazabilidad_76,
                 2
            FROM tbl_78_d_rotacion_neumatico d
            JOIN tbl_76_m_trazabilidad_neumatico m ON m.idtrazabilidad_76 = d.idtrazabilidad_78
          UNION ALL
          SELECT d.idneumatico_80,
                 NULL::int4,
                 m.idmaquina_76,
                 (m.fecha_76 + COALESCE(m.hora_76, time '00:00')),
                 m.idtrazabilidad_76,
                 3
            FROM tbl_80_d_baja_neumatico d
            JOIN tbl_76_m_trazabilidad_neumatico m ON m.idtrazabilidad_76 = d.idtrazabilidad_80
        ),
        ult AS (
          SELECT DISTINCT ON (idneu) idneu, idpos, idmaq, tipo
            FROM ev
           ORDER BY idneu, ts DESC, idacta DESC, tipo DESC
        ),
        montadas AS (
          SELECT idmaq, COUNT(*)::int AS cubiertas
            FROM ult
           WHERE tipo <> 3
             AND idpos IS NOT NULL
           GROUP BY idmaq
        )
        SELECT m.idmaquina_11,
               COALESCE(montadas.cubiertas, 0)::int AS cubiertas
          FROM tbl_11_maquina m
          LEFT JOIN montadas ON montadas.idmaq = m.idmaquina_11
         WHERE m.estado_11 = true
         ORDER BY m.numinterno_11 ASC`
    );
    res.json({ success: true, data: result.rows, count: result.rowCount });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Error al consultar máquinas con cubiertas',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

export const getDisponibilidadMontaje = async (req: Request, res: Response): Promise<void> => {
  try {
    const idMaquina = Number(req.query.idmaquina);
    if (!idMaquina) {
      res.json({ success: true, data: { neumaticos: [], posiciones: [], enMaquina: [], ubicaciones: [] } });
      return;
    }
    const excluir = req.query.excluir ? Number(req.query.excluir) : null;
    const data = await ocupacionMaquina(pool, idMaquina, excluir);
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Error al consultar disponibilidad de montaje',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

export const getAllTrazabilidadNeumatico = async (_req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query(`${MAESTRO_SELECT} ORDER BY m.fecha_76 DESC, m.idtrazabilidad_76 DESC`);
    res.json({ success: true, data: result.rows, count: result.rowCount });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Error al obtener intervenciones',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

export const getTrazabilidadNeumaticoById = async (req: Request, res: Response): Promise<void> => {
  try {
    const maestro = await pool.query(`${MAESTRO_SELECT} WHERE m.idtrazabilidad_76 = $1`, [req.params.id]);
    if (maestro.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Intervención no encontrada' });
      return;
    }
    const detalles = await cargarDetalles(Number(req.params.id));
    res.json({ success: true, data: { maestro: maestro.rows[0], ...detalles } });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Error al obtener la intervención',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

export const createTrazabilidadNeumatico = async (req: Request, res: Response): Promise<void> => {
  const client = await pool.connect();
  try {
    const body = req.body as DetallesBody & {
      idmaquina_76: number;
      idconductor_76: number;
      idtecnico_76: number;
      km_maquina_76: number;
      fecha_76?: string;
      hora_76?: string;
      observacion_76?: string;
      balanceo_76?: boolean;
    };
    const cabErr = validarCabecera(body);
    if (cabErr) {
      res.status(400).json({ success: false, error: cabErr });
      return;
    }
    const detErr = validarDetalles(body);
    if (detErr) {
      res.status(400).json({ success: false, error: detErr });
      return;
    }
    try {
      const ocErr = await validarOcupacionMontaje(body.idmaquina_76, body, null);
      if (ocErr) {
        res.status(400).json({ success: false, error: ocErr });
        return;
      }
    } catch (ocEx) {
      console.error('Ocupación no consultada (se continúa el grabado):', pgErr(ocEx), ocEx);
    }
    try {
      const maqErr = await validarNeumaticosDeLaMaquina(body.idmaquina_76, body, null);
      if (maqErr) {
        res.status(400).json({ success: false, error: maqErr });
        return;
      }
    } catch (maqEx) {
      console.error('No se pudo validar cubiertas de la máquina:', pgErr(maqEx), maqEx);
      res.status(500).json({
        success: false,
        error: 'No se pudo validar que las cubiertas pertenezcan a esta patente',
      });
      return;
    }

    await client.query('BEGIN');
    const ins = await client.query<{ idtrazabilidad_76: number }>(
      `INSERT INTO ${MAESTRO} (
         idmaquina_76, idconductor_76, idtecnico_76, km_maquina_76, fecha_76, hora_76, observacion_76, balanceo_76
       ) VALUES ($1::int, $2::int, $3::int, $4::numeric, COALESCE($5::date, CURRENT_DATE), COALESCE($6::time, CURRENT_TIME), $7::text, $8::boolean)
       RETURNING idtrazabilidad_76`,
      [
        body.idmaquina_76,
        body.idconductor_76,
        body.idtecnico_76,
        body.km_maquina_76,
        body.fecha_76 || null,
        body.hora_76 || null,
        body.observacion_76?.trim() || null,
        body.balanceo_76 === true,
      ]
    );
    const id = ins.rows[0].idtrazabilidad_76;
    await insertarDetalles(client, id, body);
    let avisoEfectos = '';
    try {
      await client.query('SAVEPOINT efectos');
      await aplicarEfectos(client, body, body);
    } catch (efErr) {
      await client.query('ROLLBACK TO SAVEPOINT efectos');
      console.error('Historial/estado no aplicado:', pgErr(efErr), efErr);
      avisoEfectos = errorAlGrabarIntervencion(efErr, 'crear').error;
    }
    await client.query('COMMIT');

    const maestro = await pool.query(`${MAESTRO_SELECT} WHERE m.idtrazabilidad_76 = $1`, [id]);
    const folio = maestro.rows[0]?.folio_76 || id;
    res.status(201).json({
      success: true,
      data: maestro.rows[0],
      message: avisoEfectos
        ? `Intervención ${folio} creada. El historial no se actualizó: ${avisoEfectos}`
        : `Intervención ${folio} creada`,
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error al crear intervención:', pgErr(error), error);
    const mapped = errorAlGrabarIntervencion(error, 'crear');
    res.status(mapped.status).json({
      success: false,
      error: mapped.error,
      message: mapped.message,
    });
  } finally {
    client.release();
  }
};

export const updateTrazabilidadNeumatico = async (req: Request, res: Response): Promise<void> => {
  const client = await pool.connect();
  try {
    const body = req.body as DetallesBody & {
      idmaquina_76: number;
      idconductor_76: number;
      idtecnico_76: number;
      km_maquina_76: number;
      fecha_76?: string;
      hora_76?: string;
      observacion_76?: string;
      balanceo_76?: boolean;
    };
    const cabErr = validarCabecera(body);
    if (cabErr) {
      res.status(400).json({ success: false, error: cabErr });
      return;
    }
    const detErr = validarDetalles(body);
    if (detErr) {
      res.status(400).json({ success: false, error: detErr });
      return;
    }
    try {
      const ocErr = await validarOcupacionMontaje(body.idmaquina_76, body, Number(req.params.id));
      if (ocErr) {
        res.status(400).json({ success: false, error: ocErr });
        return;
      }
    } catch (ocEx) {
      console.error('Ocupación no consultada (se continúa la actualización):', pgErr(ocEx), ocEx);
    }
    try {
      const maqErr = await validarNeumaticosDeLaMaquina(
        body.idmaquina_76,
        body,
        Number(req.params.id)
      );
      if (maqErr) {
        res.status(400).json({ success: false, error: maqErr });
        return;
      }
    } catch (maqEx) {
      console.error('No se pudo validar cubiertas de la máquina:', pgErr(maqEx), maqEx);
      res.status(500).json({
        success: false,
        error: 'No se pudo validar que las cubiertas pertenezcan a esta patente',
      });
      return;
    }

    await client.query('BEGIN');
    const upd = await client.query(
      `UPDATE ${MAESTRO}
       SET idmaquina_76 = $1, idconductor_76 = $2, idtecnico_76 = $3, km_maquina_76 = $4,
           fecha_76 = COALESCE($5::date, fecha_76),
           hora_76 = COALESCE($6::time, hora_76),
           observacion_76 = $7,
           balanceo_76 = $8,
           actualizado_en = CURRENT_TIMESTAMP
       WHERE idtrazabilidad_76 = $9
       RETURNING idtrazabilidad_76`,
      [
        body.idmaquina_76,
        body.idconductor_76,
        body.idtecnico_76,
        body.km_maquina_76,
        body.fecha_76 || null,
        body.hora_76 || null,
        body.observacion_76?.trim() || null,
        body.balanceo_76 === true,
        req.params.id,
      ]
    );
    if (upd.rowCount === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ success: false, error: 'Intervención no encontrada' });
      return;
    }
    const id = Number(req.params.id);
    const fotosPrevias = new Map<number, FotoGuardada>();
    const fotosActuales = await client.query<FotoGuardada & { idposicion_79: number }>(
      `SELECT idposicion_79, foto_archivo_79, foto_mini_79, foto_bytes_79, foto_tipo_79, foto_en_79
       FROM tbl_79_d_llanta_trazabilidad
       WHERE idtrazabilidad_79 = $1`,
      [id]
    );
    for (const fila of fotosActuales.rows) {
      if (fila.idposicion_79) fotosPrevias.set(Number(fila.idposicion_79), fila);
    }
    await client.query(`DELETE FROM tbl_77_d_montaje_neumatico WHERE idtrazabilidad_77 = $1`, [id]);
    await client.query(`DELETE FROM tbl_78_d_rotacion_neumatico WHERE idtrazabilidad_78 = $1`, [id]);
    await client.query(`DELETE FROM tbl_79_d_llanta_trazabilidad WHERE idtrazabilidad_79 = $1`, [id]);
    await client.query(`DELETE FROM tbl_80_d_baja_neumatico WHERE idtrazabilidad_80 = $1`, [id]);
    await insertarDetalles(client, id, body, fotosPrevias);
    // No reaplicar estados/historial: eso solo ocurre al crear.
    await client.query('COMMIT');
    await limpiarFotosSinDano(id, body.llantas || []);
    await limpiarFotosBaja(id, body.bajas || []);

    const maestro = await pool.query(`${MAESTRO_SELECT} WHERE m.idtrazabilidad_76 = $1`, [id]);
    res.json({ success: true, data: maestro.rows[0], message: 'Intervención actualizada' });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error al actualizar intervención:', pgErr(error), error);
    const mapped = errorAlGrabarIntervencion(error, 'actualizar');
    res.status(mapped.status).json({
      success: false,
      error: mapped.error,
      message: mapped.message,
    });
  } finally {
    client.release();
  }
};

export const deleteTrazabilidadNeumatico = async (req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query(
      `DELETE FROM ${MAESTRO} WHERE idtrazabilidad_76 = $1 RETURNING idtrazabilidad_76`,
      [req.params.id]
    );
    if (result.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Intervención no encontrada' });
      return;
    }
    await borrarFotosActa(Number(req.params.id));
    res.json({ success: true, message: 'Intervención eliminada' });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Error al eliminar la intervención',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

function txt(v: unknown): string {
  if (v == null || v === '') return '—';
  return String(v);
}

function formatKmPdf(v: unknown): string {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  return Math.round(n).toLocaleString('es-CL');
}

function formatFechaPdf(v: unknown): string {
  if (!v) return '—';
  const s = String(v);
  return s.slice(0, 10);
}

function formatHoraPdf(v: unknown): string {
  if (!v) return '—';
  return String(v).slice(0, 5);
}

function stampArchivoActa(date = new Date()): string {
  const formatted = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Santiago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  const normalized = formatted.replace('T', ' ');
  const [fechaPart, horaPart = '00:00'] = normalized.split(' ');
  const [anio, mes, dia] = fechaPart.split('-');
  const [hh, mm] = horaPart.split(':');
  return `${anio.slice(-2)}${mes}${dia}_${hh}${mm}`;
}

function headerRow(cols: string[]) {
  return cols.map((c) => ({
    text: c,
    bold: true,
    color: 'white',
    fillColor: '#1e3a5f',
    fontSize: 8,
  }));
}

function emptyRow(colSpan: number) {
  return [{ text: 'Sin líneas', colSpan, alignment: 'center', italics: true, color: '#666' }, ...Array.from({ length: colSpan - 1 }, () => ({}))];
}

function sectionTable(title: string, headers: string[], rows: unknown[][]) {
  const body = [headerRow(headers), ...(rows.length ? rows : [emptyRow(headers.length)])];
  return [
    { text: title, style: 'sectionTitle', margin: [0, 10, 0, 4] },
    {
      table: {
        headerRows: 1,
        widths: headers.map(() => '*'),
        body,
      },
      layout: 'lightHorizontalLines',
    },
  ];
}

export const generarActaTrazabilidadPDF = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ success: false, error: 'Identificador inválido' });
      return;
    }
    const maestroRes = await pool.query(`${MAESTRO_SELECT} WHERE m.idtrazabilidad_76 = $1`, [id]);
    if (maestroRes.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Intervención no encontrada' });
      return;
    }
    const m = maestroRes.rows[0] as Record<string, unknown>;
    const d = await cargarDetalles(id);

    const cabecera = {
      table: {
        widths: [120, '*', 90, '*'],
        body: [
          [
            { text: 'Folio', bold: true, fillColor: '#e8eef5' },
            txt(m.folio_76),
            { text: 'Fecha', bold: true, fillColor: '#e8eef5' },
            `${formatFechaPdf(m.fecha_76)} ${formatHoraPdf(m.hora_76)}`,
          ],
          [
            { text: 'Máquina', bold: true, fillColor: '#e8eef5' },
            `${txt(m.maquina_numinterno)}  ${txt(m.maquina_ppu)}`,
            { text: 'Odómetro', bold: true, fillColor: '#e8eef5' },
            formatKmPdf(m.km_maquina_76),
          ],
          [
            { text: 'Conductor', bold: true, fillColor: '#e8eef5' },
            txt(m.conductor_nombre),
            { text: 'Técnico', bold: true, fillColor: '#e8eef5' },
            txt(m.tecnico_nombre),
          ],
          [
            { text: 'Balanceo', bold: true, fillColor: '#e8eef5' },
            m.balanceo_76 === true ? 'SÍ' : 'NO',
            { text: 'Observación', bold: true, fillColor: '#e8eef5' },
            txt(m.observacion_76),
          ],
        ],
      },
      layout: 'lightHorizontalLines',
    };

    const montajes = (d.montajes as Array<Record<string, unknown>>).map((x) => [
      txt(x.neumatico_codigo),
      txt(x.neumatico_marca),
      txt(x.posicion_codigo),
    ]);
    const rotaciones = (d.rotaciones as Array<Record<string, unknown>>).map((x) => [
      txt(x.neumatico_codigo),
      txt(x.neumatico_marca),
      txt(x.posicion_origen_codigo),
      txt(x.posicion_destino_codigo),
      txt(x.patron_codigo),
    ]);
    const llantas = (d.llantas as Array<Record<string, unknown>>).map((x) => [
      txt(x.llanta_codigo || x.llanta_descripcion),
      txt(x.posicion_codigo),
      txt(x.dano_codigo),
      x.foto_archivo_79 ? 'Sí' : x.iddano_llanta_79 ? 'Pendiente' : '—',
    ]);
    const fotosLlanta = (d.llantas as Array<Record<string, unknown>>)
      .map((x) => {
        const absoluta = rutaAbsolutaFoto(typeof x.foto_mini_79 === 'string' ? x.foto_mini_79 : null);
        if (!absoluta || !fs.existsSync(absoluta)) return null;
        return {
          posicion: txt(x.posicion_codigo),
          dano: txt(x.dano_codigo),
          image: `data:image/jpeg;base64,${fs.readFileSync(absoluta).toString('base64')}`,
        };
      })
      .filter((x): x is { posicion: string; dano: string; image: string } => Boolean(x));
    const bajas = (d.bajas as Array<Record<string, unknown>>).map((x) => [
      txt(x.neumatico_codigo),
      txt(x.neumatico_marca),
      txt(x.posicion_codigo),
      txt(x.dano_codigo),
      x.foto_archivo_81 ? 'Sí' : 'Pendiente',
    ]);
    const fotosBaja = [...new Map(
      (d.bajas as Array<Record<string, unknown>>)
        .filter((x) => x.foto_mini_81)
        .map((x) => [Number(x.iddano_neumatico_80), x])
    ).values()]
      .map((x) => {
        const absoluta = rutaAbsolutaFoto(typeof x.foto_mini_81 === 'string' ? x.foto_mini_81 : null);
        if (!absoluta || !fs.existsSync(absoluta)) return null;
        return {
          dano: txt(x.dano_codigo),
          image: `data:image/jpeg;base64,${fs.readFileSync(absoluta).toString('base64')}`,
        };
      })
      .filter((x): x is { dano: string; image: string } => Boolean(x));

    const fonts = {
      Roboto: {
        normal: 'Helvetica',
        bold: 'Helvetica-Bold',
        italics: 'Helvetica-Oblique',
        bolditalics: 'Helvetica-BoldOblique',
      },
    };
    const printer = new PdfPrinter(fonts);
    const folio = txt(m.folio_76).replace(/[^\w-]/g, '_');
    const diagrama = loadDiagramaPosicionesDataUrl();
    const bloqueDiagrama = diagrama
      ? [
          { text: 'Esquema de posiciones', style: 'sectionTitle', margin: [0, 10, 0, 4] },
          {
            image: diagrama,
            // 25% más chico que el tamaño inicial (210 → 158).
            width: 158,
            alignment: 'center',
            margin: [0, 0, 0, 4],
          },
          {
            text: 'P1–P2 tren delantero · P3–P6 tren central · P7–P8 tren trasero',
            style: 'nota',
            alignment: 'center',
            margin: [0, 0, 0, 6],
          },
        ]
      : [];
    const docDefinition: PdfDocumentDefinition = {
      pageSize: 'LETTER',
      pageMargins: [36, 36, 36, 40],
      content: [
        { text: 'ACTA DE INTERVENCIÓN — TRAZABILIDAD DE NEUMÁTICOS', style: 'title' },
        { text: 'Cabecera', style: 'sectionTitle', margin: [0, 8, 0, 4] },
        cabecera,
        ...bloqueDiagrama,
        ...sectionTable('1. Montaje (neumático nuevo)', ['Neumático', 'Marca', 'Posición'], montajes),
        ...sectionTable('2. Rotación (usado)', ['Neumático', 'Marca', 'Origen', 'Destino', 'Patrón'], rotaciones),
        ...sectionTable('3. Llanta', ['Llanta', 'Posición', 'Daño', 'Foto'], llantas),
        ...(fotosLlanta.length
          ? [
              { text: 'Fotos de llantas dañadas', style: 'sectionTitle', margin: [0, 8, 0, 4] },
              {
                columns: fotosLlanta.map((f) => ({
                  width: 90,
                  stack: [
                    { image: f.image, width: 72, margin: [0, 0, 0, 2] },
                    { text: `${f.posicion} · ${f.dano}`, fontSize: 7, alignment: 'center' },
                  ],
                })),
                columnGap: 8,
              },
            ]
          : []),
        ...sectionTable('4. Baja', ['Neumático', 'Marca', 'Posición', 'Daño', 'Foto'], bajas),
        ...(fotosBaja.length
          ? [
              { text: 'Fotos de la baja, una por tipo de daño', style: 'sectionTitle', margin: [0, 8, 0, 4] },
              {
                columns: fotosBaja.map((f) => ({
                  width: 90,
                  stack: [
                    { image: f.image, width: 72, margin: [0, 0, 0, 2] },
                    { text: f.dano, fontSize: 7, alignment: 'center' },
                  ],
                })),
                columnGap: 8,
              },
            ]
          : []),
        {
          text: 'El conductor corresponde a quien conducía en esta intervención, no necesariamente al responsable del daño.',
          style: 'nota',
          margin: [0, 14, 0, 0],
        },
      ],
      styles: {
        title: { fontSize: 13, bold: true, color: '#1e3a5f', alignment: 'center' },
        sectionTitle: { fontSize: 10, bold: true, color: '#1e3a5f' },
        nota: { fontSize: 8, italics: true, color: '#555' },
      },
      defaultStyle: { font: 'Roboto', fontSize: 9 },
      footer: (currentPage: number, pageCount: number) => ({
        text: `Página ${currentPage} de ${pageCount}`,
        alignment: 'center',
        fontSize: 8,
        color: '#666',
        margin: [0, 8, 0, 0],
      }),
    };

    const pdfDoc = printer.createPdfKitDocument(docDefinition);
    const filename = `ACTA_${folio}_${stampArchivoActa()}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`
    );
    pdfDoc.pipe(res);
    pdfDoc.end();
  } catch (error) {
    console.error('Error al generar acta de trazabilidad:', error);
    res.status(500).json({
      success: false,
      error: 'Error al generar el acta',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};
