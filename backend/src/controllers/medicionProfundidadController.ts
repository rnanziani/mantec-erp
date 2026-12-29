import { Request, Response } from 'express';
import { pool } from '../db.js';
import { ApiResponse } from '../types.js';
import {
  estandarProfundidadNeumatico,
  evaluarProfundidadMm,
} from '../utils/semaforoNeumatico.js';
import {
  cubiertasDelanterasMaquina,
  listMaquinasInspeccionables,
  ultimoKmMaquina,
} from '../utils/cubiertasMaquinaInspeccion.js';

const SELECT_BASE = `
  SELECT
    m.idmedicion_102,
    m.idmaquina_102,
    m.km_maquina_102,
    m.idneumatico_102,
    m.idposicion_102,
    m.cod_neumatico_leido_102,
    m.payload_bluetooth_102,
    m.idconductor_102,
    m.idtecnico_102,
    m.fecha_102,
    m.hora_102,
    m.origen_102,
    m.cantidad_surcos_102,
    m.surco1_102,
    m.surco2_102,
    m.surco3_102,
    m.surco4_102,
    m.surco5_102,
    m.promedio_102,
    m.profundidad_estandar_102,
    m.vida_util_pct_102,
    m.creado_en,
    m.actualizado_en,
    mq.numinterno_11 AS maquina_numinterno,
    mq.ppu_11 AS maquina_ppu,
    n.cod_neumatico_31,
    n.profundidad_nueva_31,
    p.codigo_73 AS posicion_codigo,
    CONCAT(t.nombre_06, ' ', COALESCE(t.apaterno_06, ''), ' ', COALESCE(t.amaterno_06, '')) AS conductor_nombre,
    CONCAT(tec.nombres_21, ' ', COALESCE(tec.a_paterno_21, ''), ' ', COALESCE(tec.a_materno_21, '')) AS tecnico_nombre
  FROM tbl_102_medicion_profundidad m
  INNER JOIN tbl_11_maquina mq ON mq.idmaquina_11 = m.idmaquina_102
  INNER JOIN tbl_31_neumatico n ON n.id_neumatico_31 = m.idneumatico_102
  INNER JOIN tbl_06_trabajador t ON t.idtrabajador_06 = m.idconductor_102
  INNER JOIN tbl_21_tecnico tec ON tec.id_tecnico_21 = m.idtecnico_102
  LEFT JOIN tbl_73_posicion_neumatico p ON p.idposicion_73 = m.idposicion_102
`;

type CreateBody = {
  idmaquina_102: number;
  km_maquina_102?: number;
  idneumatico_102?: number;
  idposicion_102?: number | null;
  cod_neumatico_leido_102?: string | null;
  payload_bluetooth_102?: unknown;
  idconductor_102: number;
  idtecnico_102: number;
  fecha_102?: string;
  hora_102?: string;
  origen_102?: string;
  cantidad_surcos_102?: number;
  surco1_102?: number | null;
  surco2_102?: number | null;
  surco3_102?: number | null;
  surco4_102?: number | null;
  surco5_102?: number | null;
};

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

function promedioSurcos(cantidad: number, surcos: Array<number | null>): number {
  const suma = surcos.slice(0, cantidad).reduce<number>((acc, valor) => acc + Number(valor), 0);
  return Math.round((suma / cantidad) * 10) / 10;
}

function validarSurcos(cantidad: number, s: Array<number | null>): string | null {
  if (![3, 4, 5].includes(cantidad)) return 'cantidad_surcos_102 debe ser 3, 4 o 5';
  for (let i = 0; i < cantidad; i++) {
    if (s[i] === null || Number.isNaN(s[i] as number)) {
      return `Falta surco${i + 1}_102 (lectura de ${cantidad} surcos)`;
    }
    if ((s[i] as number) < 0) return `surco${i + 1}_102 no puede ser negativo`;
  }
  for (let i = cantidad; i < 5; i++) {
    if (s[i] !== null) return `surco${i + 1}_102 debe ser null cuando cantidad_surcos_102 = ${cantidad}`;
  }
  return null;
}

async function resolverNeumaticoId(
  idneumatico: number | undefined,
  codigoLeido: string | null | undefined
): Promise<{ ok: true; id: number; codigo: string | null } | { ok: false; error: string }> {
  if (idneumatico != null && Number.isFinite(Number(idneumatico))) {
    const id = Number(idneumatico);
    const r = await pool.query<{ id_neumatico_31: number; cod_neumatico_31: string }>(
      `SELECT id_neumatico_31, cod_neumatico_31 FROM tbl_31_neumatico WHERE id_neumatico_31 = $1`,
      [id]
    );
    if (r.rowCount === 0) return { ok: false, error: 'Neumático no encontrado' };
    return { ok: true, id, codigo: codigoLeido?.trim() || r.rows[0].cod_neumatico_31 };
  }
  const cod = (codigoLeido || '').trim();
  if (!cod) return { ok: false, error: 'Indique idneumatico_102 o cod_neumatico_leido_102' };
  const r = await pool.query<{ id_neumatico_31: number; cod_neumatico_31: string }>(
    `SELECT id_neumatico_31, cod_neumatico_31
     FROM tbl_31_neumatico
     WHERE UPPER(BTRIM(cod_neumatico_31)) = UPPER(BTRIM($1))
     LIMIT 1`,
    [cod]
  );
  if (r.rowCount === 0) {
    return { ok: false, error: `No hay neumático con código "${cod}" en el padrón` };
  }
  return { ok: true, id: r.rows[0].id_neumatico_31, codigo: cod };
}

function pgErr(error: unknown): { code: string; message: string; detail: string } {
  const o = error && typeof error === 'object' ? (error as Record<string, unknown>) : {};
  return {
    code: o.code != null ? String(o.code) : '',
    message: error instanceof Error ? error.message : 'Error desconocido',
    detail: o.detail != null ? String(o.detail) : '',
  };
}

/** GET / — listado con filtros */
export const listMedicionesProfundidad = async (req: Request, res: Response): Promise<void> => {
  try {
    const { idmaquina, idneumatico, origen, desde, hasta, limit } = req.query;
    const where: string[] = [];
    const params: unknown[] = [];
    let i = 1;

    if (idmaquina) {
      where.push(`m.idmaquina_102 = $${i++}`);
      params.push(Number(idmaquina));
    }
    if (idneumatico) {
      where.push(`m.idneumatico_102 = $${i++}`);
      params.push(Number(idneumatico));
    }
    if (origen && ['bluetooth', 'manual'].includes(String(origen))) {
      where.push(`m.origen_102 = $${i++}`);
      params.push(String(origen));
    }
    if (desde) {
      where.push(`m.fecha_102 >= $${i++}`);
      params.push(String(desde));
    }
    if (hasta) {
      where.push(`m.fecha_102 <= $${i++}`);
      params.push(String(hasta));
    }

    const lim = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const sql = `${SELECT_BASE}
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY m.fecha_102 DESC, m.hora_102 DESC, m.idmedicion_102 DESC
      LIMIT ${lim}`;

    const result = await pool.query(sql, params);
    const data = await Promise.all(
      result.rows.map(async (row) => ({
        ...row,
        semaforo: await evaluarProfundidadMm(
          Number(row.promedio_102),
          Number(row.profundidad_estandar_102 ?? row.profundidad_nueva_31)
        ),
      }))
    );

    const response: ApiResponse<typeof data> = {
      success: true,
      data,
      count: data.length,
    };
    res.json(response);
  } catch (error) {
    console.error('Error al listar mediciones profundidad:', error);
    res.status(500).json({
      success: false,
      error: 'Error al listar mediciones de profundidad',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

/** GET /maquinas-inspeccionables — con cubierta de fuego en tren delantero */
export const getMaquinasInspeccionables = async (_req: Request, res: Response): Promise<void> => {
  try {
    const data = await listMaquinasInspeccionables();
    res.json({ success: true, data, count: data.length });
  } catch (error) {
    console.error('Error al listar máquinas inspeccionables:', error);
    res.status(500).json({
      success: false,
      error: 'Error al listar máquinas para inspección',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

/** GET /cubiertas-maquina/:idMaquina — slots L1/R1 (+ ocupación) */
export const getCubiertasMaquina = async (req: Request, res: Response): Promise<void> => {
  try {
    const idMaquina = Number(req.params.idMaquina);
    if (!Number.isFinite(idMaquina) || idMaquina <= 0) {
      res.status(400).json({ success: false, error: 'idMaquina inválido' });
      return;
    }
    const [slots, kmAnterior] = await Promise.all([
      cubiertasDelanterasMaquina(idMaquina),
      ultimoKmMaquina(idMaquina),
    ]);
    res.json({
      success: true,
      data: {
        idmaquina: idMaquina,
        eje: 'delantero',
        slots,
        ocupadas: slots.filter((s) => s.ocupada).length,
        capacidad: slots.length,
        km_anterior: kmAnterior,
      },
    });
  } catch (error) {
    console.error('Error al listar cubiertas de máquina:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener cubiertas de la máquina',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

/** GET /evaluar?mm=12.5&idneumatico=31 */
export const evaluarProfundidad = async (req: Request, res: Response): Promise<void> => {
  try {
    const mm = Number(req.query.mm);
    const idNeumatico = Number(req.query.idneumatico);
    if (!Number.isFinite(mm)) {
      res.status(400).json({ success: false, error: 'Query mm numérico requerido' });
      return;
    }
    if (!Number.isFinite(idNeumatico) || idNeumatico <= 0) {
      res.status(400).json({ success: false, error: 'Query idneumatico requerido' });
      return;
    }
    const estandar = await estandarProfundidadNeumatico(idNeumatico);
    if (estandar == null) {
      res.status(400).json({
        success: false,
        error: 'El neumático no tiene profundidad estándar para clasificar la lectura',
      });
      return;
    }
    const semaforo = await evaluarProfundidadMm(mm, estandar);
    res.json({ success: true, data: { mm, idneumatico: idNeumatico, estandar, semaforo } });
  } catch (error) {
    console.error('Error al evaluar profundidad:', error);
    res.status(500).json({
      success: false,
      error: 'Error al evaluar semáforo de profundidad',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

/** GET /resolver-codigo/:codigo */
export const resolverCodigoNeumatico = async (req: Request, res: Response): Promise<void> => {
  try {
    const codigo = decodeURIComponent(req.params.codigo || '').trim();
    if (!codigo) {
      res.status(400).json({ success: false, error: 'Código requerido' });
      return;
    }
    const resolved = await resolverNeumaticoId(undefined, codigo);
    if (!resolved.ok) {
      res.status(404).json({ success: false, error: resolved.error });
      return;
    }
    res.json({
      success: true,
      data: { idneumatico_102: resolved.id, cod_neumatico_leido_102: resolved.codigo },
    });
  } catch (error) {
    console.error('Error al resolver código neumático:', error);
    res.status(500).json({
      success: false,
      error: 'Error al resolver código',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

/** GET /:id */
export const getMedicionProfundidadById = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const result = await pool.query(`${SELECT_BASE} WHERE m.idmedicion_102 = $1`, [id]);
    if (result.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Medición no encontrada' });
      return;
    }
    const row = result.rows[0];
    res.json({
      success: true,
      data: {
        ...row,
        semaforo: await evaluarProfundidadMm(
          Number(row.promedio_102),
          Number(row.profundidad_estandar_102 ?? row.profundidad_nueva_31)
        ),
      },
    });
  } catch (error) {
    console.error('Error al obtener medición profundidad:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener la medición',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

/** POST / — crear lectura (bluetooth o manual) */
export const createMedicionProfundidad = async (req: Request, res: Response): Promise<void> => {
  try {
    const body = req.body as CreateBody;
    const origen = (body.origen_102 || 'bluetooth').toLowerCase();
    if (!['bluetooth', 'manual'].includes(origen)) {
      res.status(400).json({ success: false, error: "origen_102 debe ser 'bluetooth' o 'manual'" });
      return;
    }
    if (!body.idmaquina_102 || !body.idconductor_102 || !body.idtecnico_102) {
      res.status(400).json({
        success: false,
        error: 'Campos requeridos: idmaquina_102, idconductor_102, idtecnico_102',
      });
      return;
    }

    const cantidad = Number(body.cantidad_surcos_102 ?? 4);
    const surcos = [
      numOrNull(body.surco1_102),
      numOrNull(body.surco2_102),
      numOrNull(body.surco3_102),
      numOrNull(body.surco4_102),
      numOrNull(body.surco5_102),
    ];
    if (surcos.some((x) => Number.isNaN(x as number))) {
      res.status(400).json({ success: false, error: 'Los surcos deben ser numéricos' });
      return;
    }
    const errSurcos = validarSurcos(cantidad, surcos);
    if (errSurcos) {
      res.status(400).json({ success: false, error: errSurcos });
      return;
    }

    const km = Number(body.km_maquina_102 ?? 0);
    if (!Number.isFinite(km) || km < 0) {
      res.status(400).json({ success: false, error: 'km_maquina_102 inválido' });
      return;
    }

    const idMaq = Number(body.idmaquina_102);
    if (Number.isFinite(idMaq)) {
      const kmAnt = await ultimoKmMaquina(idMaq);
      if (kmAnt && km < Number(kmAnt.km)) {
        res.status(400).json({
          success: false,
          error: `El kilometraje no puede ser menor al km anterior (${kmAnt.km})`,
        });
        return;
      }
    }

    const neu = await resolverNeumaticoId(body.idneumatico_102, body.cod_neumatico_leido_102);
    if (!neu.ok) {
      res.status(400).json({ success: false, error: neu.error });
      return;
    }

    const ref = await pool.query<{ profundidad_nueva_31: string | number }>(
      `SELECT profundidad_nueva_31 FROM tbl_31_neumatico WHERE id_neumatico_31 = $1`,
      [neu.id]
    );
    const estandar = Number(ref.rows[0]?.profundidad_nueva_31);
    if (!Number.isFinite(estandar) || estandar <= 0) {
      res.status(400).json({
        success: false,
        error: 'El neumático no tiene profundidad estándar para calcular la vida útil',
      });
      return;
    }
    const promedio = promedioSurcos(cantidad, surcos);
    const vidaUtil = Math.round((promedio / estandar) * 1000) / 10;

    const payload =
      body.payload_bluetooth_102 === undefined || body.payload_bluetooth_102 === null
        ? null
        : typeof body.payload_bluetooth_102 === 'string'
          ? body.payload_bluetooth_102
          : JSON.stringify(body.payload_bluetooth_102);

    const idPos =
      body.idposicion_102 != null && Number.isFinite(Number(body.idposicion_102))
        ? Number(body.idposicion_102)
        : null;

    const result = await pool.query(
      `INSERT INTO tbl_102_medicion_profundidad (
         idmaquina_102, km_maquina_102, idneumatico_102, idposicion_102,
         cod_neumatico_leido_102, payload_bluetooth_102,
         idconductor_102, idtecnico_102, fecha_102, hora_102,
         origen_102, cantidad_surcos_102,
         surco1_102, surco2_102, surco3_102, surco4_102, surco5_102,
         profundidad_estandar_102, vida_util_pct_102
       ) VALUES (
         $1,$2,$3,$4,$5,$6::jsonb,$7,$8,
         COALESCE($9::date, CURRENT_DATE),
         COALESCE($10::time, CURRENT_TIME),
         $11,$12,$13,$14,$15,$16,$17,$18,$19
       )
       RETURNING idmedicion_102`,
      [
        Number(body.idmaquina_102),
        km,
        neu.id,
        idPos,
        neu.codigo,
        payload,
        Number(body.idconductor_102),
        Number(body.idtecnico_102),
        body.fecha_102 || null,
        body.hora_102 || null,
        origen,
        cantidad,
        surcos[0],
        surcos[1],
        surcos[2],
        surcos[3],
        surcos[4],
        estandar,
        vidaUtil,
      ]
    );

    const id = result.rows[0].idmedicion_102;
    const full = await pool.query(`${SELECT_BASE} WHERE m.idmedicion_102 = $1`, [id]);
    const row = full.rows[0];
    res.status(201).json({
      success: true,
      data: {
        ...row,
        semaforo: await evaluarProfundidadMm(
          Number(row.promedio_102),
          Number(row.profundidad_estandar_102 ?? row.profundidad_nueva_31)
        ),
      },
      message: 'Medición de profundidad registrada',
    });
  } catch (error) {
    console.error('Error al crear medición profundidad:', error);
    const e = pgErr(error);
    if (e.code === '23503') {
      res.status(400).json({
        success: false,
        error: 'Máquina, conductor, técnico o neumático no es válido',
        message: e.detail || e.message,
      });
      return;
    }
    if (e.code === '23514') {
      res.status(400).json({
        success: false,
        error: 'Los surcos no cumplen la regla de cantidad (3/4/5)',
        message: e.detail || e.message,
      });
      return;
    }
    res.status(500).json({
      success: false,
      error: 'Error al registrar la medición',
      message: e.message,
    });
  }
};

/** DELETE /:id */
export const deleteMedicionProfundidad = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      `DELETE FROM tbl_102_medicion_profundidad WHERE idmedicion_102 = $1 RETURNING idmedicion_102`,
      [id]
    );
    if (result.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Medición no encontrada' });
      return;
    }
    res.json({ success: true, message: 'Medición eliminada', data: { idmedicion_102: Number(id) } });
  } catch (error) {
    console.error('Error al eliminar medición profundidad:', error);
    res.status(500).json({
      success: false,
      error: 'Error al eliminar la medición',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};
