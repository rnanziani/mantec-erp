import { Request, Response } from 'express';
import { pool } from '../db.js';
import { ApiResponse } from '../types.js';
import { evaluarPresionPsi, presionOptimaNeumatico } from '../utils/semaforoNeumatico.js';
import { ultimoKmMaquina } from '../utils/cubiertasMaquinaInspeccion.js';

const SELECT_BASE = `
  SELECT
    m.idmedicion_103,
    m.idmaquina_103,
    m.km_maquina_103,
    m.idneumatico_103,
    m.idposicion_103,
    m.cod_neumatico_leido_103,
    m.payload_bluetooth_103,
    m.idconductor_103,
    m.idtecnico_103,
    m.fecha_103,
    m.hora_103,
    m.origen_103,
    m.presion_103,
    m.presion_optima_103,
    m.creado_en,
    m.actualizado_en,
    mq.numinterno_11 AS maquina_numinterno,
    mq.ppu_11 AS maquina_ppu,
    n.cod_neumatico_31,
    n.presion_optima_31,
    p.codigo_73 AS posicion_codigo,
    CONCAT(t.nombre_06, ' ', COALESCE(t.apaterno_06, ''), ' ', COALESCE(t.amaterno_06, '')) AS conductor_nombre,
    CONCAT(tec.nombres_21, ' ', COALESCE(tec.a_paterno_21, ''), ' ', COALESCE(tec.a_materno_21, '')) AS tecnico_nombre
  FROM tbl_103_medicion_presion m
  INNER JOIN tbl_11_maquina mq ON mq.idmaquina_11 = m.idmaquina_103
  INNER JOIN tbl_31_neumatico n ON n.id_neumatico_31 = m.idneumatico_103
  INNER JOIN tbl_06_trabajador t ON t.idtrabajador_06 = m.idconductor_103
  INNER JOIN tbl_21_tecnico tec ON tec.id_tecnico_21 = m.idtecnico_103
  LEFT JOIN tbl_73_posicion_neumatico p ON p.idposicion_73 = m.idposicion_103
`;

type CreateBody = {
  idmaquina_103: number;
  km_maquina_103?: number;
  idneumatico_103?: number;
  idposicion_103?: number | null;
  cod_neumatico_leido_103?: string | null;
  payload_bluetooth_103?: unknown;
  idconductor_103: number;
  idtecnico_103: number;
  fecha_103?: string;
  hora_103?: string;
  origen_103?: string;
  presion_103: number;
};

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
  if (!cod) return { ok: false, error: 'Indique idneumatico_103 o cod_neumatico_leido_103' };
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

/** GET / */
export const listMedicionesPresion = async (req: Request, res: Response): Promise<void> => {
  try {
    const { idmaquina, idneumatico, origen, desde, hasta, limit } = req.query;
    const where: string[] = [];
    const params: unknown[] = [];
    let i = 1;

    if (idmaquina) {
      where.push(`m.idmaquina_103 = $${i++}`);
      params.push(Number(idmaquina));
    }
    if (idneumatico) {
      where.push(`m.idneumatico_103 = $${i++}`);
      params.push(Number(idneumatico));
    }
    if (origen && ['bluetooth', 'manual'].includes(String(origen))) {
      where.push(`m.origen_103 = $${i++}`);
      params.push(String(origen));
    }
    if (desde) {
      where.push(`m.fecha_103 >= $${i++}`);
      params.push(String(desde));
    }
    if (hasta) {
      where.push(`m.fecha_103 <= $${i++}`);
      params.push(String(hasta));
    }

    const lim = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const sql = `${SELECT_BASE}
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY m.fecha_103 DESC, m.hora_103 DESC, m.idmedicion_103 DESC
      LIMIT ${lim}`;

    const result = await pool.query(sql, params);
    const data = await Promise.all(
      result.rows.map(async (row) => ({
        ...row,
        semaforo: await evaluarPresionPsi(
          Number(row.presion_103),
          Number(row.presion_optima_103 ?? row.presion_optima_31)
        ),
      }))
    );

    const response: ApiResponse<typeof data> = { success: true, data, count: data.length };
    res.json(response);
  } catch (error) {
    console.error('Error al listar mediciones presión:', error);
    const e = pgErr(error);
    if (e.code === '42703' && /presion_optima_103/i.test(e.message || '')) {
      res.status(500).json({
        success: false,
        error: 'Falta ejecutar database/alter_tbl_103_presion_optima.sql en la base del ERP',
      });
      return;
    }
    res.status(500).json({
      success: false,
      error: 'Error al listar mediciones de presión',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

/** GET /evaluar?psi=110&idneumatico=31 */
export const evaluarPresion = async (req: Request, res: Response): Promise<void> => {
  try {
    const psi = Number(req.query.psi);
    const idNeumatico = Number(req.query.idneumatico);
    if (!Number.isFinite(psi)) {
      res.status(400).json({ success: false, error: 'Query psi numérico requerido' });
      return;
    }
    if (!Number.isFinite(idNeumatico) || idNeumatico <= 0) {
      res.status(400).json({ success: false, error: 'Query idneumatico requerido' });
      return;
    }
    const optima = await presionOptimaNeumatico(idNeumatico);
    if (optima == null) {
      res.status(400).json({
        success: false,
        error: 'El neumático no tiene presión óptima para clasificar la lectura',
      });
      return;
    }
    const semaforo = await evaluarPresionPsi(psi, optima);
    res.json({ success: true, data: { psi, idneumatico: idNeumatico, optima, semaforo } });
  } catch (error) {
    console.error('Error al evaluar presión:', error);
    res.status(500).json({
      success: false,
      error: 'Error al evaluar semáforo de presión',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

/** GET /:id */
export const getMedicionPresionById = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const result = await pool.query(`${SELECT_BASE} WHERE m.idmedicion_103 = $1`, [id]);
    if (result.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Medición no encontrada' });
      return;
    }
    const row = result.rows[0];
    res.json({
      success: true,
      data: {
        ...row,
        semaforo: await evaluarPresionPsi(
          Number(row.presion_103),
          Number(row.presion_optima_103 ?? row.presion_optima_31)
        ),
      },
    });
  } catch (error) {
    console.error('Error al obtener medición presión:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener la medición',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

/** POST / */
export const createMedicionPresion = async (req: Request, res: Response): Promise<void> => {
  try {
    const body = req.body as CreateBody;
    const origen = (body.origen_103 || 'bluetooth').toLowerCase();
    if (!['bluetooth', 'manual'].includes(origen)) {
      res.status(400).json({ success: false, error: "origen_103 debe ser 'bluetooth' o 'manual'" });
      return;
    }
    if (!body.idmaquina_103 || !body.idconductor_103 || !body.idtecnico_103) {
      res.status(400).json({
        success: false,
        error: 'Campos requeridos: idmaquina_103, idconductor_103, idtecnico_103',
      });
      return;
    }

    const psi = Number(body.presion_103);
    if (!Number.isFinite(psi) || psi < 0) {
      res.status(400).json({ success: false, error: 'presion_103 inválida' });
      return;
    }

    const km = Number(body.km_maquina_103 ?? 0);
    if (!Number.isFinite(km) || km < 0) {
      res.status(400).json({ success: false, error: 'km_maquina_103 inválido' });
      return;
    }

    const idMaq = Number(body.idmaquina_103);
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

    const neu = await resolverNeumaticoId(body.idneumatico_103, body.cod_neumatico_leido_103);
    if (!neu.ok) {
      res.status(400).json({ success: false, error: neu.error });
      return;
    }

    const optima = await presionOptimaNeumatico(neu.id);
    if (optima == null) {
      res.status(400).json({
        success: false,
        error: 'El neumático no tiene presión óptima para registrar la lectura',
      });
      return;
    }

    const payload =
      body.payload_bluetooth_103 === undefined || body.payload_bluetooth_103 === null
        ? null
        : typeof body.payload_bluetooth_103 === 'string'
          ? body.payload_bluetooth_103
          : JSON.stringify(body.payload_bluetooth_103);

    const result = await pool.query(
      `INSERT INTO tbl_103_medicion_presion (
         idmaquina_103, km_maquina_103, idneumatico_103, idposicion_103,
         cod_neumatico_leido_103, payload_bluetooth_103,
         idconductor_103, idtecnico_103, fecha_103, hora_103,
         origen_103, presion_103, presion_optima_103
       ) VALUES (
         $1,$2,$3,$4,$5,$6::jsonb,$7,$8,
         COALESCE($9::date, CURRENT_DATE),
         COALESCE($10::time, CURRENT_TIME),
         $11,$12,$13
       )
       RETURNING idmedicion_103`,
      [
        Number(body.idmaquina_103),
        km,
        neu.id,
        body.idposicion_103 != null && Number.isFinite(Number(body.idposicion_103))
          ? Number(body.idposicion_103)
          : null,
        neu.codigo,
        payload,
        Number(body.idconductor_103),
        Number(body.idtecnico_103),
        body.fecha_103 || null,
        body.hora_103 || null,
        origen,
        psi,
        optima,
      ]
    );

    const id = result.rows[0].idmedicion_103;
    const full = await pool.query(`${SELECT_BASE} WHERE m.idmedicion_103 = $1`, [id]);
    const row = full.rows[0];
    res.status(201).json({
      success: true,
      data: {
        ...row,
        semaforo: await evaluarPresionPsi(
          Number(row.presion_103),
          Number(row.presion_optima_103 ?? row.presion_optima_31)
        ),
      },
      message: 'Medición de presión registrada',
    });
  } catch (error) {
    console.error('Error al crear medición presión:', error);
    const e = pgErr(error);
    if (e.code === '42703' && /presion_optima_103/i.test(e.message || '')) {
      res.status(500).json({
        success: false,
        error: 'Falta ejecutar database/alter_tbl_103_presion_optima.sql en la base del ERP',
      });
      return;
    }
    if (e.code === '23503') {
      res.status(400).json({
        success: false,
        error: 'Máquina, conductor, técnico o neumático no es válido',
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
export const deleteMedicionPresion = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      `DELETE FROM tbl_103_medicion_presion WHERE idmedicion_103 = $1 RETURNING idmedicion_103`,
      [id]
    );
    if (result.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Medición no encontrada' });
      return;
    }
    res.json({ success: true, message: 'Medición eliminada', data: { idmedicion_103: Number(id) } });
  } catch (error) {
    console.error('Error al eliminar medición presión:', error);
    res.status(500).json({
      success: false,
      error: 'Error al eliminar la medición',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};
