import { Request, Response } from 'express';
import PdfPrinter from 'pdfmake';
import { pool } from '../db.js';
import {
  CreateExpedienteRepuestoDTO,
  EstadoExpedienteRepuesto,
  ExpedienteRepuesto,
  HistorialExpedienteRepuesto,
  UpdateExpedienteRepuestoDTO,
} from '../types.js';
import type { PdfDocumentDefinition } from '../utils/pdfTypes.js';

const TABLA = 'tbl_86_expediente_repuesto';
const HIST = 'tbl_87_historial_expediente_repuesto';
const TABLA_INST = 'tbl_108_instalacion_expediente';

const ESTADOS: EstadoExpedienteRepuesto[] = [
  'MAQUINA_A_BODEGA',
  'BODEGA_A_PROVEEDOR',
  'PROVEEDOR_A_BODEGA',
  'BODEGA_A_MAQUINA',
];

const SELECT_ALL = `
  SELECT
    e.idexpediente_86,
    e.folio_86,
    e.folio_tarjeta_86,
    e.estado_86,
    e.idmaquina_86,
    e.idtecnico_86,
    e.idresponsable_86,
    e.idrepuestodanado_86,
    e.cantidad_86,
    e.observacion_86,
    e.fecha_recepcion_86,
    e.hora_86,
    e.idproveedor_86,
    e.fecha_entrega_proveedor_86,
    e.fecha_vuelta_86,
    e.valor_reparacion_86,
    e.fecha_instalacion_86,
    e.idtecnico_instalacion_86,
    e.idmaquina_instalacion_86,
    e.motivo_86,
    e.observacion_instalacion_86,
    e.origen_alta_86,
    e.creado_en,
    e.actualizado_en,
    ma.numinterno_11::text AS maquina_numinterno,
    ma.ppu_11 AS maquina_ppu,
    ma.descripcion_11 AS maquina_descripcion,
    CONCAT(t.nombres_21, ' ', COALESCE(t.a_paterno_21, ''), ' ', COALESCE(t.a_materno_21, '')) AS tecnico_nombre,
    CONCAT(
      COALESCE(r.nombreresponsableentrega_08, ''), ' ',
      COALESCE(r.apaternoresponsableentrega_08, ''), ' ',
      COALESCE(r.amaternoresponsableentrega_08, '')
    ) AS responsable_nombre,
    rd.codigo_57 AS repuesto_codigo,
    rd.nombre_57 AS repuesto_nombre,
    mk.descripcion_109 AS repuesto_marca,
    p.nombre_58 AS proveedor_nombre,
    CASE
      WHEN ti.id_tecnico_21 IS NULL THEN NULL
      ELSE CONCAT(ti.nombres_21, ' ', COALESCE(ti.a_paterno_21, ''), ' ', COALESCE(ti.a_materno_21, ''))
    END AS tecnico_instalacion_nombre,
    mi.numinterno_11::text AS maquina_instalacion_numinterno,
    mi.ppu_11 AS maquina_instalacion_ppu,
    CASE
      WHEN e.fecha_entrega_proveedor_86 IS NULL THEN NULL
      WHEN e.fecha_vuelta_86 IS NOT NULL THEN (e.fecha_vuelta_86 - e.fecha_entrega_proveedor_86)
      ELSE (CURRENT_DATE - e.fecha_entrega_proveedor_86)
    END AS dias_en_proveedor,
    COALESCE(ins.cantidad_instalada_108, 0) AS cantidad_instalada_108,
    CASE
      WHEN e.estado_86 = 'BODEGA_A_MAQUINA' THEN 0
      WHEN e.estado_86 = 'PROVEEDOR_A_BODEGA'
        THEN GREATEST(e.cantidad_86 - COALESCE(ins.cantidad_instalada_108, 0), 0)
      ELSE NULL
    END AS cantidad_disponible_108
  FROM ${TABLA} e
  INNER JOIN tbl_11_maquina ma ON e.idmaquina_86 = ma.idmaquina_11
  INNER JOIN tbl_21_tecnico t ON e.idtecnico_86 = t.id_tecnico_21
  INNER JOIN tbl_08_responsable_entrega r ON e.idresponsable_86 = r.idresponsableentrega_08
  INNER JOIN tbl_57_repuesto_danado rd ON e.idrepuestodanado_86 = rd.idrepuestodanado_57
  LEFT JOIN tbl_109_marca_maquina mk ON mk.idmarca_maquina_109 = rd.idmarca_57
  LEFT JOIN tbl_58_proveedor p ON e.idproveedor_86 = p.idproveedor_58
  LEFT JOIN tbl_21_tecnico ti ON e.idtecnico_instalacion_86 = ti.id_tecnico_21
  LEFT JOIN tbl_11_maquina mi ON e.idmaquina_instalacion_86 = mi.idmaquina_11
  LEFT JOIN LATERAL (
    SELECT COALESCE(SUM(i.cantidad_108), 0)::int AS cantidad_instalada_108
    FROM ${TABLA_INST} i
    WHERE i.idexpediente_108 = e.idexpediente_86
  ) ins ON true
`;

function idxEstado(estado: string): number {
  return ESTADOS.indexOf(estado as EstadoExpedienteRepuesto);
}

function toDate(value: unknown): string | null {
  if (value == null || value === '') return null;
  // node-pg entrega DATE como Date en medianoche UTC; getUTC* evita correr un día en Chile.
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getUTCFullYear();
    const m = String(value.getUTCMonth() + 1).padStart(2, '0');
    const d = String(value.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const s = String(value).trim();
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return iso ? iso[1] : null;
}

function toMoney(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = Number(String(value).replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100) / 100;
}

function toTotal(unitario: number | null, cantidad: number): number | null {
  if (unitario == null) return null;
  return Math.round(unitario * cantidad * 100) / 100;
}

function toCantidad(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = Number(String(value).replace(',', '.'));
  if (!Number.isInteger(n) || n < 1) return null;
  return n;
}

function folioTarjetaExpediente(value: unknown): { folio: string | null; error: string | null } {
  if (value == null) return { folio: null, error: null };
  const t = String(value).trim();
  if (!t) return { folio: null, error: null };
  if (t.length > 20) return { folio: null, error: 'El folio de la tarjeta admite hasta 20 caracteres' };
  return { folio: t, error: null };
}

function esFolioTarjetaRepetido(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const pg = error as { code?: string; constraint?: string };
  return pg.code === '23505' && pg.constraint === 'uk_tbl_86_folio_tarjeta';
}

async function folioTarjetaOcupado(
  client: { query: typeof pool.query },
  folio: string,
  idExpediente: number | null
): Promise<boolean> {
  const propio = await client.query(
    `SELECT 1 FROM ${TABLA}
     WHERE folio_tarjeta_86 = $1
       AND ($2::int IS NULL OR idexpediente_86 <> $2)
     LIMIT 1`,
    [folio, idExpediente]
  );
  if ((propio.rowCount ?? 0) > 0) return true;
  const alternador = await client.query(
    `SELECT 1 FROM tbl_19_alternador WHERE folio_tarjeta_19 = $1 LIMIT 1`,
    [folio]
  );
  if ((alternador.rowCount ?? 0) > 0) return true;
  const recepcion = await client.query(
    `SELECT 1 FROM tbl_60_d_recepcion_repuesto WHERE folio_tarjeta_60 = $1 LIMIT 1`,
    [folio]
  );
  return (recepcion.rowCount ?? 0) > 0;
}

async function registrarHistorial(
  client: { query: typeof pool.query },
  id: number,
  anterior: string | null,
  nuevo: string,
  observacion?: string | null
): Promise<void> {
  await client.query(
    `INSERT INTO ${HIST} (idexpediente_87, estado_anterior_87, estado_nuevo_87, observacion_87)
     VALUES ($1, $2, $3, $4)`,
    [id, anterior, nuevo, observacion || null]
  );
}

async function listarInstalaciones(idExpediente: number) {
  const r = await pool.query(
    `SELECT
       i.idinstalacion_108,
       i.idexpediente_108,
       i.idmaquina_108,
       i.idtecnico_108,
       i.fecha_108,
       i.cantidad_108,
       i.motivo_108,
       i.observacion_108,
       i.creado_en,
       ma.numinterno_11::text AS maquina_numinterno,
       ma.ppu_11 AS maquina_ppu,
       CONCAT(t.nombres_21, ' ', COALESCE(t.a_paterno_21, ''), ' ', COALESCE(t.a_materno_21, '')) AS tecnico_nombre
     FROM ${TABLA_INST} i
     INNER JOIN tbl_11_maquina ma ON ma.idmaquina_11 = i.idmaquina_108
     INNER JOIN tbl_21_tecnico t ON t.id_tecnico_21 = i.idtecnico_108
     WHERE i.idexpediente_108 = $1
     ORDER BY i.fecha_108 DESC, i.idinstalacion_108 DESC`,
    [idExpediente]
  );
  return r.rows;
}

async function insertarInstalacion(
  client: { query: typeof pool.query },
  datos: {
    idexpediente: number;
    idmaquina: number;
    idtecnico: number;
    fecha: string;
    cantidad: number;
    motivo?: string | null;
    observacion?: string | null;
  }
): Promise<void> {
  await client.query(
    `INSERT INTO ${TABLA_INST} (
       idexpediente_108, idmaquina_108, idtecnico_108, fecha_108, cantidad_108, motivo_108, observacion_108
     ) VALUES ($1, $2, $3, $4::date, $5, $6, $7)`,
    [
      datos.idexpediente,
      datos.idmaquina,
      datos.idtecnico,
      datos.fecha,
      datos.cantidad,
      datos.motivo || null,
      datos.observacion || null,
    ]
  );
}

/** Reparación todavía en curso: salió de la máquina y aún no está disponible. */
async function buscarViajeAbierto(
  client: { query: typeof pool.query },
  idMaquina: number,
  idRepuesto: number,
  excludeId?: number | null
): Promise<{ idexpediente_86: number; folio_86: string; estado_86: string } | null> {
  const params: Array<number> = [idMaquina, idRepuesto];
  let sql = `
    SELECT idexpediente_86, folio_86, estado_86
    FROM ${TABLA}
    WHERE idmaquina_86 = $1
      AND idrepuestodanado_86 = $2
      AND estado_86 IN ('MAQUINA_A_BODEGA', 'BODEGA_A_PROVEEDOR')`;
  if (excludeId != null) {
    params.push(excludeId);
    sql += ` AND idexpediente_86 <> $${params.length}`;
  }
  sql += ` ORDER BY idexpediente_86 DESC LIMIT 1`;
  const r = await client.query<{ idexpediente_86: number; folio_86: string; estado_86: string }>(sql, params);
  return r.rows[0] || null;
}

export const getAllExpedientes = async (_req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query<ExpedienteRepuesto>(
      `${SELECT_ALL} ORDER BY e.fecha_recepcion_86 DESC, e.idexpediente_86 DESC`
    );
    res.json({ success: true, data: result.rows });
  } catch (error) {
    console.error('Error al listar expedientes:', error);
    res.status(500).json({ success: false, error: 'Error al listar expedientes' });
  }
};

export const getResumenExpedientes = async (_req: Request, res: Response): Promise<void> => {
  try {
    const porEstado = await pool.query<{ estado_86: string; n: string }>(
      `SELECT estado_86, COUNT(*)::int AS n FROM ${TABLA} GROUP BY estado_86`
    );
    const enProveedor = await pool.query(
      `${SELECT_ALL}
       WHERE e.estado_86 = 'BODEGA_A_PROVEEDOR'
       ORDER BY e.fecha_entrega_proveedor_86 ASC NULLS LAST`
    );
    res.json({
      success: true,
      data: {
        porEstado: porEstado.rows,
        enProveedor: enProveedor.rows,
      },
    });
  } catch (error) {
    console.error('Error al resumir expedientes:', error);
    res.status(500).json({ success: false, error: 'Error al resumir expedientes' });
  }
};

export const getGarantiasExpediente = async (req: Request, res: Response): Promise<void> => {
  try {
    const dias = Math.max(1, Number(req.query.dias) || 180);
    const result = await pool.query(
      `SELECT
         n.idexpediente_86,
         n.folio_86,
         n.fecha_recepcion_86,
         n.cantidad_86,
         ma.numinterno_11::text AS maquina_numinterno,
         rd.nombre_57 AS repuesto_nombre,
         ant.folio_86 AS folio_anterior,
         ant.fecha_instalacion_86 AS fecha_instalacion_anterior,
         (n.fecha_recepcion_86 - ant.fecha_instalacion_86) AS dias_vida
       FROM ${TABLA} n
       INNER JOIN tbl_11_maquina ma ON n.idmaquina_86 = ma.idmaquina_11
       INNER JOIN tbl_57_repuesto_danado rd ON n.idrepuestodanado_86 = rd.idrepuestodanado_57
       INNER JOIN LATERAL (
         SELECT a.folio_86, a.fecha_instalacion_86
         FROM ${TABLA} a
         WHERE COALESCE(a.idmaquina_instalacion_86, a.idmaquina_86) = n.idmaquina_86
           AND a.idrepuestodanado_86 = n.idrepuestodanado_86
           AND a.estado_86 = 'BODEGA_A_MAQUINA'
           AND a.fecha_instalacion_86 IS NOT NULL
           AND a.fecha_instalacion_86 < n.fecha_recepcion_86
           AND a.idexpediente_86 <> n.idexpediente_86
         ORDER BY a.fecha_instalacion_86 DESC
         LIMIT 1
       ) ant ON true
       WHERE (n.fecha_recepcion_86 - ant.fecha_instalacion_86) < $1
       ORDER BY dias_vida ASC, n.fecha_recepcion_86 DESC`,
      [dias]
    );
    res.json({ success: true, data: result.rows, umbralDias: dias });
  } catch (error) {
    console.error('Error al listar garantías:', error);
    res.status(500).json({ success: false, error: 'Error al listar candidatos a garantía' });
  }
};

export const getExpedienteById = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const result = await pool.query<ExpedienteRepuesto>(
      `${SELECT_ALL} WHERE e.idexpediente_86 = $1`,
      [id]
    );
    if (result.rows.length === 0) {
      res.status(404).json({ success: false, error: 'Expediente no encontrado' });
      return;
    }
    const hist = await pool.query<HistorialExpedienteRepuesto>(
      `SELECT * FROM ${HIST} WHERE idexpediente_87 = $1 ORDER BY creado_en ASC, idhistorial_87 ASC`,
      [id]
    );
    const instalaciones = await listarInstalaciones(Number(id));
    res.json({
      success: true,
      data: { expediente: result.rows[0], historial: hist.rows, instalaciones },
    });
  } catch (error) {
    console.error('Error al obtener expediente:', error);
    res.status(500).json({ success: false, error: 'Error al obtener expediente' });
  }
};

export const createExpediente = async (req: Request, res: Response): Promise<void> => {
  const client = await pool.connect();
  try {
    const body: CreateExpedienteRepuestoDTO = req.body;
    if (
      !body.idmaquina_86 ||
      !body.idtecnico_86 ||
      !body.idresponsable_86 ||
      !body.idrepuestodanado_86
    ) {
      res.status(400).json({
        success: false,
        error: 'Faltan máquina, técnico, responsable o tipo de repuesto',
      });
      return;
    }

    const origen = body.origen_alta_86 === 'STOCK_PREVIO' ? 'STOCK_PREVIO' : 'CICLO';
    const cantidad = body.cantidad_86 == null ? 1 : toCantidad(body.cantidad_86);
    if (cantidad == null) {
      res.status(400).json({
        success: false,
        error: 'La cantidad debe ser un entero de 1 o más',
      });
      return;
    }
    const fechaVuelta = toDate(body.fecha_vuelta_86);
    const valor = toTotal(toMoney(body.valor_reparacion_86), cantidad);
    const fechaInst = toDate(body.fecha_instalacion_86);
    const idTecInst = body.idtecnico_instalacion_86 || null;
    const idMaqInstExplicit = body.idmaquina_instalacion_86 || null;
    const idMaqInst = idMaqInstExplicit || body.idmaquina_86;
    const instala = Boolean(fechaInst && idTecInst && idMaqInst);
    const instalaParcial = Boolean(fechaInst || idTecInst || idMaqInstExplicit);

    if (origen === 'STOCK_PREVIO') {
      if (!fechaVuelta) {
        res.status(400).json({
          success: false,
          error: 'El stock reparado requiere fecha de disponibilidad en bodega',
        });
        return;
      }
      if (valor == null) {
        res.status(400).json({
          success: false,
          error: 'Indique el valor de reparación (0 si no se conoce o no cobró)',
        });
        return;
      }
      if (instalaParcial && !instala) {
        res.status(400).json({
          success: false,
          error: 'Si ya se instaló complete fecha, técnico y máquina de instalación',
        });
        return;
      }
    }

    const estadoAlta: EstadoExpedienteRepuesto =
      origen === 'STOCK_PREVIO' ? 'PROVEEDOR_A_BODEGA' : 'MAQUINA_A_BODEGA';

    const folio = folioTarjetaExpediente(body.folio_tarjeta_86);
    if (folio.error) {
      res.status(400).json({ success: false, error: folio.error });
      return;
    }
    if (origen !== 'STOCK_PREVIO' && !folio.folio) {
      res.status(400).json({ success: false, error: 'Escriba el número de la tarjeta' });
      return;
    }

    await client.query('BEGIN');

    // El stock reparado es otro juego físico. No se confunde con el viaje que sigue abierto.
    if (origen !== 'STOCK_PREVIO') {
      const abierto = await buscarViajeAbierto(client, body.idmaquina_86, body.idrepuestodanado_86);
      if (abierto) {
        await client.query('ROLLBACK');
        res.status(400).json({
          success: false,
          error:
            `Ya hay un viaje abierto de este repuesto en esa máquina (${abierto.folio_86}, ${ESTADO_LABEL[abierto.estado_86] || abierto.estado_86}). ` +
            'Ábralo y déjelo disponible en bodega. La instalación es otro paso y puede ser en otra máquina.',
          expediente_abierto: {
            idexpediente_86: abierto.idexpediente_86,
            folio_86: abierto.folio_86,
          },
        });
        return;
      }
    }

    if (folio.folio && (await folioTarjetaOcupado(client, folio.folio, null))) {
      await client.query('ROLLBACK');
      res.status(400).json({ success: false, error: 'Esa tarjeta ya está cargada' });
      return;
    }

    const ins = await client.query<{ idexpediente_86: number }>(
      `INSERT INTO ${TABLA} (
         estado_86, origen_alta_86, idmaquina_86, idtecnico_86, idresponsable_86, idrepuestodanado_86,
         cantidad_86, observacion_86, fecha_recepcion_86, hora_86,
         idproveedor_86, fecha_entrega_proveedor_86, fecha_vuelta_86, valor_reparacion_86,
         fecha_instalacion_86, idtecnico_instalacion_86, idmaquina_instalacion_86,
         motivo_86, observacion_instalacion_86, folio_tarjeta_86
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8,
         COALESCE($9::date, CURRENT_DATE), COALESCE($10::time, CURRENT_TIME),
         $11, $12, $13, $14, $15, $16, $17, $18, $19, $20
       )
       RETURNING idexpediente_86`,
      [
        estadoAlta,
        origen,
        body.idmaquina_86,
        body.idtecnico_86,
        body.idresponsable_86,
        body.idrepuestodanado_86,
        cantidad,
        body.observacion_86?.trim() || (origen === 'STOCK_PREVIO' ? 'STOCK PREVIO AL SISTEMA' : null),
        toDate(body.fecha_recepcion_86) || fechaVuelta,
        body.hora_86 || null,
        origen === 'STOCK_PREVIO' ? (body.idproveedor_86 || null) : null,
        origen === 'STOCK_PREVIO' ? toDate(body.fecha_entrega_proveedor_86) : null,
        origen === 'STOCK_PREVIO' ? fechaVuelta : null,
        origen === 'STOCK_PREVIO' ? valor : null,
        null,
        null,
        null,
        origen === 'STOCK_PREVIO'
          ? (body.motivo_86?.trim() || 'STOCK PREVIO AL SISTEMA')
          : null,
        null,
        folio.folio,
      ]
    );
    const id = ins.rows[0].idexpediente_86;
    if (origen === 'STOCK_PREVIO') {
      await registrarHistorial(client, id, null, 'PROVEEDOR_A_BODEGA', 'Stock reparado previo al sistema');
      if (instala && fechaInst && idTecInst && idMaqInst) {
        await insertarInstalacion(client, {
          idexpediente: id,
          idmaquina: idMaqInst,
          idtecnico: idTecInst,
          fecha: fechaInst,
          cantidad,
          motivo: body.motivo_86?.trim() || null,
          observacion: body.observacion_instalacion_86?.trim() || null,
        });
      }
    } else {
      await registrarHistorial(client, id, null, 'MAQUINA_A_BODEGA', 'Alta en bodega');
    }
    await client.query('COMMIT');

    const created = await pool.query<ExpedienteRepuesto>(
      `${SELECT_ALL} WHERE e.idexpediente_86 = $1`,
      [id]
    );
    res.status(201).json({ success: true, data: created.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error al crear expediente:', error);
    if (esFolioTarjetaRepetido(error)) {
      res.status(400).json({ success: false, error: 'Esa tarjeta ya está cargada' });
      return;
    }
    res.status(500).json({ success: false, error: 'Error al crear expediente' });
  } finally {
    client.release();
  }
};

export const updateExpediente = async (req: Request, res: Response): Promise<void> => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const body: UpdateExpedienteRepuestoDTO = req.body;

    await client.query('BEGIN');
    const actual = await client.query<ExpedienteRepuesto>(
      `SELECT * FROM ${TABLA} WHERE idexpediente_86 = $1 FOR UPDATE`,
      [id]
    );
    if (actual.rows.length === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ success: false, error: 'Expediente no encontrado' });
      return;
    }
    const row = actual.rows[0];
    const actualIdx = idxEstado(row.estado_86);
    const nuevoEstado = (body.estado_86 || row.estado_86) as EstadoExpedienteRepuesto;
    const nuevoIdx = idxEstado(nuevoEstado);

    // Un folio ya instalado con el modelo anterior queda solo de lectura.
    if (actualIdx >= 3) {
      await client.query('ROLLBACK');
      res.status(400).json({
        success: false,
        error: 'Este expediente ya está cerrado (Bodega → Máquina). No se puede modificar; para un daño nuevo cree otro folio.',
      });
      return;
    }

    // La reparación termina al quedar disponible. Montar es otro registro.
    if (nuevoEstado === 'BODEGA_A_MAQUINA' || nuevoIdx >= 3) {
      await client.query('ROLLBACK');
      res.status(400).json({
        success: false,
        error: 'La reparación termina cuando el repuesto queda disponible. Use Instalar para montarlo en la máquina que lo necesite.',
      });
      return;
    }

    if (nuevoIdx < 0) {
      await client.query('ROLLBACK');
      res.status(400).json({ success: false, error: 'Estado inválido' });
      return;
    }
    if (nuevoIdx < actualIdx) {
      await client.query('ROLLBACK');
      res.status(400).json({ success: false, error: 'El ciclo no retrocede. Cree otro expediente si es un daño nuevo.' });
      return;
    }
    if (nuevoIdx > actualIdx + 1) {
      await client.query('ROLLBACK');
      res.status(400).json({ success: false, error: 'Avance un estado a la vez (no salte pasos).' });
      return;
    }

    const enOrigen = row.estado_86 === 'MAQUINA_A_BODEGA';
    const esStockPrev = row.origen_alta_86 === 'STOCK_PREVIO';
    const puedeEditarCantidad = enOrigen || (esStockPrev && row.estado_86 === 'PROVEEDOR_A_BODEGA');
    let cantidad = Number(row.cantidad_86) || 1;
    if (puedeEditarCantidad && body.cantidad_86 !== undefined) {
      const parsed = toCantidad(body.cantidad_86);
      if (parsed == null) {
        await client.query('ROLLBACK');
        res.status(400).json({
          success: false,
          error: 'La cantidad debe ser un entero de 1 o más',
        });
        return;
      }
      cantidad = parsed;
    }

    const idproveedor = row.idproveedor_86
      || (body.idproveedor_86 !== undefined ? body.idproveedor_86 : null);
    const fechaEntrega = toDate(row.fecha_entrega_proveedor_86)
      || toDate(body.fecha_entrega_proveedor_86);
    const fechaVuelta = toDate(row.fecha_vuelta_86) || toDate(body.fecha_vuelta_86);
    const fechaInst = toDate(row.fecha_instalacion_86) || toDate(body.fecha_instalacion_86);
    const idTecInst = row.idtecnico_instalacion_86
      || (body.idtecnico_instalacion_86 !== undefined ? body.idtecnico_instalacion_86 : null);
    const idMaqInstGuardado = row.idmaquina_instalacion_86 || body.idmaquina_instalacion_86 || null;
    const idMaqInst = idMaqInstGuardado;
    const valorReparacion = body.valor_reparacion_86 !== undefined
      ? toTotal(toMoney(body.valor_reparacion_86), cantidad)
      : row.valor_reparacion_86 != null
        ? Number(row.valor_reparacion_86)
        : null;

    if (nuevoIdx >= 1 && !esStockPrev && (!idproveedor || !fechaEntrega)) {
      await client.query('ROLLBACK');
      res.status(400).json({
        success: false,
        error: 'Bodega → Proveedor requiere proveedor y fecha de entrega',
      });
      return;
    }
    if (nuevoIdx >= 2 && !fechaVuelta) {
      await client.query('ROLLBACK');
      res.status(400).json({
        success: false,
        error: 'Proveedor → Bodega requiere fecha de vuelta',
      });
      return;
    }
    if (nuevoIdx >= 2 && valorReparacion == null) {
      await client.query('ROLLBACK');
      res.status(400).json({
        success: false,
        error: 'Proveedor → Bodega requiere valor de reparación (0 si es garantía o no cobró)',
      });
      return;
    }
    if (nuevoIdx >= 2 && fechaEntrega && fechaVuelta && fechaVuelta < fechaEntrega) {
      await client.query('ROLLBACK');
      res.status(400).json({ success: false, error: 'La fecha de vuelta no puede ser anterior a la entrega' });
      return;
    }

    let folioTarjeta = row.folio_tarjeta_86 ?? null;
    if (body.folio_tarjeta_86 !== undefined) {
      const folio = folioTarjetaExpediente(body.folio_tarjeta_86);
      if (folio.error) {
        await client.query('ROLLBACK');
        res.status(400).json({ success: false, error: folio.error });
        return;
      }
      if (folio.folio && (await folioTarjetaOcupado(client, folio.folio, Number(id)))) {
        await client.query('ROLLBACK');
        res.status(400).json({ success: false, error: 'Esa tarjeta ya está cargada' });
        return;
      }
      folioTarjeta = folio.folio;
    }

    await client.query(
      `UPDATE ${TABLA} SET
         estado_86 = $2,
         idmaquina_86 = $3,
         idtecnico_86 = $4,
         idresponsable_86 = $5,
         idrepuestodanado_86 = $6,
         cantidad_86 = $7,
         observacion_86 = $8,
         fecha_recepcion_86 = $9,
         hora_86 = $10,
         idproveedor_86 = $11,
         fecha_entrega_proveedor_86 = $12,
         fecha_vuelta_86 = $13,
         valor_reparacion_86 = $14,
         fecha_instalacion_86 = $15,
         idtecnico_instalacion_86 = $16,
         idmaquina_instalacion_86 = $17,
         motivo_86 = $18,
         observacion_instalacion_86 = $19,
         folio_tarjeta_86 = $20
       WHERE idexpediente_86 = $1`,
      [
        id,
        nuevoEstado,
        enOrigen && body.idmaquina_86 ? body.idmaquina_86 : row.idmaquina_86,
        enOrigen && body.idtecnico_86 ? body.idtecnico_86 : row.idtecnico_86,
        enOrigen && body.idresponsable_86 ? body.idresponsable_86 : row.idresponsable_86,
        enOrigen && body.idrepuestodanado_86 ? body.idrepuestodanado_86 : row.idrepuestodanado_86,
        cantidad,
        body.observacion_86 !== undefined ? body.observacion_86?.trim() || null : row.observacion_86,
        enOrigen && body.fecha_recepcion_86
          ? toDate(body.fecha_recepcion_86)
          : toDate(row.fecha_recepcion_86),
        enOrigen && body.hora_86 ? body.hora_86 : row.hora_86,
        idproveedor || null,
        fechaEntrega,
        fechaVuelta,
        valorReparacion,
        fechaInst,
        idTecInst || null,
        idMaqInst || null,
        body.motivo_86 !== undefined ? body.motivo_86?.trim() || null : row.motivo_86,
        body.observacion_instalacion_86 !== undefined
          ? body.observacion_instalacion_86?.trim() || null
          : row.observacion_instalacion_86,
        folioTarjeta,
      ]
    );

    if (nuevoEstado !== row.estado_86) {
      await registrarHistorial(client, Number(id), row.estado_86, nuevoEstado, 'Avance de estado');
    }

    await client.query('COMMIT');
    const updated = await pool.query<ExpedienteRepuesto>(
      `${SELECT_ALL} WHERE e.idexpediente_86 = $1`,
      [id]
    );
    res.json({ success: true, data: updated.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error al actualizar expediente:', error);
    if (esFolioTarjetaRepetido(error)) {
      res.status(400).json({ success: false, error: 'Esa tarjeta ya está cargada' });
      return;
    }
    res.status(500).json({ success: false, error: 'Error al actualizar expediente' });
  } finally {
    client.release();
  }
};

export const crearInstalacion = async (req: Request, res: Response): Promise<void> => {
  const client = await pool.connect();
  try {
    const id = Number(req.params.id);
    const body = req.body as {
      idmaquina_108?: number;
      idtecnico_108?: number;
      fecha_108?: string;
      cantidad_108?: number;
      motivo_108?: string | null;
      observacion_108?: string | null;
    };
    const idMaquina = Number(body.idmaquina_108);
    const idTecnico = Number(body.idtecnico_108);
    const fecha = toDate(body.fecha_108);
    const cantidad = toCantidad(body.cantidad_108);
    if (!Number.isInteger(id) || id < 1 || !idMaquina || !idTecnico || !fecha || cantidad == null) {
      res.status(400).json({
        success: false,
        error: 'Indique máquina, técnico, fecha y cantidad de la instalación',
      });
      return;
    }

    await client.query('BEGIN');
    const actual = await client.query<{ estado_86: string; cantidad_86: number }>(
      `SELECT estado_86, cantidad_86 FROM ${TABLA} WHERE idexpediente_86 = $1 FOR UPDATE`,
      [id]
    );
    if (actual.rows.length === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ success: false, error: 'Expediente no encontrado' });
      return;
    }
    if (actual.rows[0].estado_86 !== 'PROVEEDOR_A_BODEGA') {
      await client.query('ROLLBACK');
      res.status(400).json({
        success: false,
        error: 'Solo se instala un repuesto que ya está disponible en bodega',
      });
      return;
    }
    const usadas = await client.query<{ n: number }>(
      `SELECT COALESCE(SUM(cantidad_108), 0)::int AS n
       FROM ${TABLA_INST} WHERE idexpediente_108 = $1`,
      [id]
    );
    const disponible = Math.max(Number(actual.rows[0].cantidad_86) - Number(usadas.rows[0]?.n || 0), 0);
    if (cantidad > disponible) {
      await client.query('ROLLBACK');
      res.status(400).json({
        success: false,
        error: `Solo quedan ${disponible} unidad(es) disponibles en este folio`,
      });
      return;
    }
    await insertarInstalacion(client, {
      idexpediente: id,
      idmaquina: idMaquina,
      idtecnico: idTecnico,
      fecha,
      cantidad,
      motivo: body.motivo_108?.trim() || null,
      observacion: body.observacion_108?.trim() || null,
    });
    await client.query('COMMIT');
    const expediente = await pool.query(
      `${SELECT_ALL} WHERE e.idexpediente_86 = $1`,
      [id]
    );
    const instalaciones = await listarInstalaciones(id);
    res.status(201).json({
      success: true,
      data: { expediente: expediente.rows[0], instalaciones },
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error al instalar repuesto:', error);
    const faltaTabla = error instanceof Error && /tbl_108_instalacion_expediente/i.test(error.message);
    res.status(500).json({
      success: false,
      error: faltaTabla
        ? 'Falta la tabla de instalaciones. Ejecute database/create_tbl_108_instalacion_expediente.sql en la base del ERP.'
        : 'Error al instalar el repuesto',
    });
  } finally {
    client.release();
  }
};

export const deleteExpediente = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const actual = await pool.query<{ estado_86: string; origen_alta_86?: string }>(
      `SELECT estado_86, origen_alta_86 FROM ${TABLA} WHERE idexpediente_86 = $1`,
      [id]
    );
    if (actual.rows.length === 0) {
      res.status(404).json({ success: false, error: 'Expediente no encontrado' });
      return;
    }
    if (
      actual.rows[0].estado_86 !== 'MAQUINA_A_BODEGA'
      && !(
        actual.rows[0].origen_alta_86 === 'STOCK_PREVIO'
        && actual.rows[0].estado_86 === 'PROVEEDOR_A_BODEGA'
      )
    ) {
      res.status(400).json({
        success: false,
        error: 'Solo se elimina un expediente que aún no salió a proveedor (o stock previo aún no instalado)',
      });
      return;
    }
    if (
      actual.rows[0].origen_alta_86 === 'STOCK_PREVIO'
      && actual.rows[0].estado_86 === 'PROVEEDOR_A_BODEGA'
    ) {
      const usadas = await pool.query<{ n: string }>(
        `SELECT COALESCE(SUM(cantidad_108), 0)::int AS n
         FROM ${TABLA_INST} WHERE idexpediente_108 = $1`,
        [id]
      );
      if (Number(usadas.rows[0]?.n || 0) > 0) {
        res.status(400).json({
          success: false,
          error: 'Este stock ya tiene instalaciones. No se elimina.',
        });
        return;
      }
    }
    await pool.query(`DELETE FROM ${TABLA} WHERE idexpediente_86 = $1`, [id]);
    res.json({ success: true, message: 'Expediente eliminado' });
  } catch (error) {
    console.error('Error al eliminar expediente:', error);
    res.status(500).json({ success: false, error: 'Error al eliminar expediente' });
  }
};

const ESTADO_LABEL: Record<string, string> = {
  MAQUINA_A_BODEGA: 'Máquina → Bodega',
  BODEGA_A_PROVEEDOR: 'Bodega → Proveedor',
  PROVEEDOR_A_BODEGA: 'Proveedor → Bodega',
  BODEGA_A_MAQUINA: 'Bodega → Máquina',
};

function parseReporteFiltros(query: Request['query']): {
  ok: true;
  fechaDesde: string;
  fechaHasta: string;
  idMaquina: number | null;
  idRepuesto: number | null;
  estado: string | null;
} | { ok: false; error: string } {
  const fechaDesde = toDate(query.fecha_desde);
  const fechaHasta = toDate(query.fecha_hasta);
  if (!fechaDesde || !fechaHasta) {
    return { ok: false, error: 'Las fechas desde y hasta son requeridas (YYYY-MM-DD)' };
  }
  if (fechaDesde > fechaHasta) {
    return { ok: false, error: 'La fecha desde no puede ser mayor que la fecha hasta' };
  }

  let idMaquina: number | null = null;
  if (query.idmaquina != null && String(query.idmaquina).trim() !== '') {
    const n = Number(query.idmaquina);
    if (!Number.isInteger(n) || n < 1) {
      return { ok: false, error: 'idmaquina inválido' };
    }
    idMaquina = n;
  }

  let idRepuesto: number | null = null;
  if (query.idrepuesto != null && String(query.idrepuesto).trim() !== '') {
    const n = Number(query.idrepuesto);
    if (!Number.isInteger(n) || n < 1) {
      return { ok: false, error: 'idrepuesto inválido' };
    }
    idRepuesto = n;
  }

  let estado: string | null = null;
  // Acepta estado_86 (preferido) o estado (compatibilidad).
  const estadoRaw = query.estado_86 ?? query.estado;
  if (estadoRaw != null && String(estadoRaw).trim() !== '') {
    const e = String(estadoRaw).trim();
    if (!ESTADOS.includes(e as EstadoExpedienteRepuesto)) {
      return { ok: false, error: 'Estado inválido' };
    }
    estado = e;
  }

  return { ok: true, fechaDesde, fechaHasta, idMaquina, idRepuesto, estado };
}

async function consultarReporteExpedientes(filtros: {
  fechaDesde: string;
  fechaHasta: string;
  idMaquina: number | null;
  idRepuesto: number | null;
  estado: string | null;
}) {
  const params: Array<string | number> = [filtros.fechaDesde, filtros.fechaHasta];
  let sql = `${SELECT_ALL}
    WHERE e.fecha_recepcion_86 >= $1 AND e.fecha_recepcion_86 <= $2`;
  let n = 3;
  if (filtros.idMaquina != null) {
    sql += ` AND e.idmaquina_86 = $${n}`;
    params.push(filtros.idMaquina);
    n++;
  }
  if (filtros.idRepuesto != null) {
    sql += ` AND e.idrepuestodanado_86 = $${n}`;
    params.push(filtros.idRepuesto);
    n++;
  }
  if (filtros.estado) {
    sql += ` AND e.estado_86 = $${n}`;
    params.push(filtros.estado);
  }
  sql += ` ORDER BY e.fecha_recepcion_86 DESC, e.idexpediente_86 DESC`;
  return pool.query(sql, params);
}

/**
 * Auditoría de históricos: instalaciones Bodega→Máquina repetidas el mismo día
 * (misma máquina de instalación + mismo tipo) y viajes abiertos en paralelo.
 * Solo lectura; no marca ni borra.
 */
export const getAuditoriaDuplicados = async (_req: Request, res: Response): Promise<void> => {
  try {
    const dupDia = await pool.query(`
      WITH inst AS (
        SELECT
          e.idexpediente_86,
          e.folio_86,
          e.origen_alta_86,
          e.fecha_instalacion_86,
          e.valor_reparacion_86,
          e.cantidad_86,
          e.observacion_86,
          e.idrepuestodanado_86,
          COALESCE(e.idmaquina_instalacion_86, e.idmaquina_86) AS id_maq_inst,
          rd.codigo_57 AS repuesto_codigo,
          rd.nombre_57 AS repuesto_nombre,
          mi.numinterno_11 AS maquina_numinterno,
          mi.ppu_11 AS maquina_ppu
        FROM ${TABLA} e
        INNER JOIN tbl_57_repuesto_danado rd ON rd.idrepuestodanado_57 = e.idrepuestodanado_86
        LEFT JOIN tbl_11_maquina mi
          ON mi.idmaquina_11 = COALESCE(e.idmaquina_instalacion_86, e.idmaquina_86)
        WHERE e.estado_86 = 'BODEGA_A_MAQUINA'
          AND e.fecha_instalacion_86 IS NOT NULL
      )
      SELECT
        fecha_instalacion_86,
        id_maq_inst,
        maquina_numinterno,
        maquina_ppu,
        idrepuestodanado_86,
        repuesto_codigo,
        repuesto_nombre,
        COUNT(*)::int AS n,
        json_agg(
          json_build_object(
            'idexpediente_86', idexpediente_86,
            'folio_86', folio_86,
            'origen_alta_86', origen_alta_86,
            'valor_reparacion_86', valor_reparacion_86,
            'cantidad_86', cantidad_86,
            'observacion_86', observacion_86
          )
          ORDER BY idexpediente_86
        ) AS filas
      FROM inst
      GROUP BY
        fecha_instalacion_86, id_maq_inst, maquina_numinterno, maquina_ppu,
        idrepuestodanado_86, repuesto_codigo, repuesto_nombre
      HAVING COUNT(*) > 1
      ORDER BY fecha_instalacion_86 DESC, n DESC, repuesto_codigo
    `);

    const abiertos = await pool.query(`
      SELECT
        e.idmaquina_86,
        ma.numinterno_11 AS maquina_numinterno,
        ma.ppu_11 AS maquina_ppu,
        e.idrepuestodanado_86,
        rd.codigo_57 AS repuesto_codigo,
        rd.nombre_57 AS repuesto_nombre,
        COUNT(*)::int AS n,
        json_agg(
          json_build_object(
            'idexpediente_86', e.idexpediente_86,
            'folio_86', e.folio_86,
            'estado_86', e.estado_86,
            'origen_alta_86', e.origen_alta_86,
            'fecha_recepcion_86', e.fecha_recepcion_86
          )
          ORDER BY e.idexpediente_86
        ) AS filas
      FROM ${TABLA} e
      INNER JOIN tbl_11_maquina ma ON ma.idmaquina_11 = e.idmaquina_86
      INNER JOIN tbl_57_repuesto_danado rd ON rd.idrepuestodanado_57 = e.idrepuestodanado_86
      WHERE e.estado_86 <> 'BODEGA_A_MAQUINA'
      GROUP BY
        e.idmaquina_86, ma.numinterno_11, ma.ppu_11,
        e.idrepuestodanado_86, rd.codigo_57, rd.nombre_57
      HAVING COUNT(*) > 1
      ORDER BY n DESC, rd.codigo_57
    `);

    res.json({
      success: true,
      data: {
        instalacionesMismoDia: dupDia.rows,
        viajesAbiertosParalelos: abiertos.rows,
      },
      countInstalacionesDup: dupDia.rows.length,
      countViajesAbiertos: abiertos.rows.length,
    });
  } catch (error) {
    console.error('Error al auditar duplicados de expediente:', error);
    res.status(500).json({ success: false, error: 'Error al auditar duplicados' });
  }
};

/** Listado filtrado para Excel / vista previa */
export const getReporteDatos = async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = parseReporteFiltros(req.query);
    if (!parsed.ok) {
      res.status(400).json({ success: false, error: parsed.error });
      return;
    }
    const result = await consultarReporteExpedientes(parsed);
    res.json({ success: true, data: result.rows, count: result.rows.length });
  } catch (error) {
    console.error('Error al obtener reporte expedientes:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener los datos del reporte',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

/** PDF del listado filtrado por recepción, máquina y estado */
export const generarReportePDF = async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = parseReporteFiltros(req.query);
    if (!parsed.ok) {
      res.status(400).json({ success: false, error: parsed.error });
      return;
    }

    const result = await consultarReporteExpedientes(parsed);

    const fonts = {
      Roboto: {
        normal: 'Helvetica',
        bold: 'Helvetica-Bold',
        italics: 'Helvetica-Oblique',
        bolditalics: 'Helvetica-BoldOblique',
      },
    };
    const printer = new PdfPrinter(fonts);

    const formatDate = (date: Date | string): string => {
      const d = typeof date === 'string' ? new Date(date) : date;
      if (Number.isNaN(d.getTime())) return String(date).slice(0, 10);
      return d.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
    };

    const formatMoney = (v: unknown): string => {
      if (v == null || v === '') return '—';
      const n = Number(v);
      if (!Number.isFinite(n)) return '—';
      return `$${Math.round(n).toLocaleString('es-CL')}`;
    };

    const tableBody: unknown[][] = [
      [
        { text: 'Folio', style: 'tableHeader', alignment: 'center' },
        { text: 'Tarjeta', style: 'tableHeader', alignment: 'center' },
        { text: 'Estado', style: 'tableHeader', alignment: 'center' },
        { text: 'Máquina', style: 'tableHeader', alignment: 'center' },
        { text: 'Repuesto', style: 'tableHeader', alignment: 'center' },
        { text: 'Cant.', style: 'tableHeader', alignment: 'center' },
        { text: 'Responsable', style: 'tableHeader', alignment: 'center' },
        { text: 'Proveedor', style: 'tableHeader', alignment: 'center' },
        { text: 'Valor', style: 'tableHeader', alignment: 'center' },
        { text: 'Recepción', style: 'tableHeader', alignment: 'center' },
      ],
    ];

    result.rows.forEach((row, index) => {
      const bg = index % 2 === 0 ? '#f9f9f9' : '#ffffff';
      const maquina = [row.maquina_numinterno, row.maquina_ppu].filter(Boolean).join(' ');
      const repuesto = [row.repuesto_codigo, row.repuesto_nombre].filter(Boolean).join(' — ');
      tableBody.push([
        { text: row.folio_86 || '—', style: 'tableCell', fillColor: bg },
        { text: row.folio_tarjeta_86 || '—', style: 'tableCell', fillColor: bg },
        { text: ESTADO_LABEL[row.estado_86] || row.estado_86 || '—', style: 'tableCell', fillColor: bg, fontSize: 7 },
        { text: maquina || '—', style: 'tableCell', fillColor: bg },
        { text: repuesto || '—', style: 'tableCell', fillColor: bg },
        { text: String(row.cantidad_86 ?? 1), style: 'tableCell', fillColor: bg, alignment: 'right' },
        { text: String(row.responsable_nombre || '—').trim(), style: 'tableCell', fillColor: bg, fontSize: 7 },
        { text: row.proveedor_nombre || '—', style: 'tableCell', fillColor: bg },
        { text: formatMoney(row.valor_reparacion_86), style: 'tableCell', fillColor: bg, alignment: 'right' },
        { text: formatDate(row.fecha_recepcion_86), style: 'tableCell', fillColor: bg, alignment: 'center' },
      ]);
    });

    const filtros: string[] = [
      `Recepción: ${formatDate(parsed.fechaDesde)} — ${formatDate(parsed.fechaHasta)}`,
    ];
    if (parsed.idMaquina != null) {
      const mq = await pool.query(
        `SELECT numinterno_11::text AS n, ppu_11 FROM tbl_11_maquina WHERE idmaquina_11 = $1`,
        [parsed.idMaquina]
      );
      if (mq.rows[0]) {
        filtros.push(`Máquina: ${mq.rows[0].n || ''} ${mq.rows[0].ppu_11 || ''}`.trim());
      } else {
        filtros.push(`Máquina ID: ${parsed.idMaquina}`);
      }
    } else {
      filtros.push('Máquina: TODAS');
    }
    if (parsed.idRepuesto != null) {
      const rp = await pool.query(
        `SELECT codigo_57, nombre_57 FROM tbl_57_repuesto_danado WHERE idrepuestodanado_57 = $1`,
        [parsed.idRepuesto]
      );
      if (rp.rows[0]) {
        filtros.push(
          `Repuesto: ${[rp.rows[0].codigo_57, rp.rows[0].nombre_57].filter(Boolean).join(' — ')}`
        );
      } else {
        filtros.push(`Repuesto ID: ${parsed.idRepuesto}`);
      }
    } else {
      filtros.push('Repuesto: TODOS');
    }
    filtros.push(
      parsed.estado
        ? `Estado: ${ESTADO_LABEL[parsed.estado] || parsed.estado}`
        : 'Estado: TODOS'
    );

    const docDefinition: PdfDocumentDefinition = {
      pageSize: 'A4',
      pageOrientation: 'landscape',
      pageMargins: [28, 50, 28, 40],
      header: {
        text: 'REPORTE DE EXPEDIENTES DE REPUESTO',
        style: 'headerTitle',
        alignment: 'center',
        margin: [0, 16, 0, 8],
      },
      content: [
        {
          text: `Generado: ${new Date().toLocaleString('es-CL')}`,
          style: 'footer',
          margin: [0, 0, 0, 6],
        },
        {
          text: filtros.join(' | '),
          style: 'footer',
          margin: [0, 0, 0, 6],
        },
        {
          text: `Total: ${result.rows.length} registro(s)`,
          style: 'footer',
          bold: true,
          margin: [0, 0, 0, 12],
        },
        {
          table: {
            headerRows: 1,
            widths: [58, 42, 64, 62, '*', 26, 78, 48, 48, 52],
            body: tableBody,
          },
          layout: {
            hLineWidth: (i: number, node: { table: { body: unknown[] } }) =>
              i === 0 || i === node.table.body.length ? 1 : 0.5,
            vLineWidth: () => 0.5,
            hLineColor: () => '#cccccc',
            vLineColor: () => '#cccccc',
            paddingLeft: () => 4,
            paddingRight: () => 4,
            paddingTop: () => 2,
            paddingBottom: () => 2,
          },
        },
      ],
      styles: {
        headerTitle: { fontSize: 14, bold: true, color: '#1a1a1a' },
        tableHeader: {
          bold: true,
          fontSize: 8,
          color: '#ffffff',
          fillColor: '#1e3a5f',
          alignment: 'center',
        },
        tableCell: { fontSize: 8, color: '#333333' },
        footer: { fontSize: 9, color: '#666666' },
      },
      defaultStyle: { font: 'Roboto', fontSize: 9 },
    };

    const pdfDoc = printer.createPdfKitDocument(docDefinition);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename=expedientes-${parsed.fechaDesde}_${parsed.fechaHasta}.pdf`
    );
    pdfDoc.pipe(res);
    pdfDoc.end();
  } catch (error) {
    console.error('Error al generar PDF expedientes:', error);
    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        error: 'Error al generar el reporte PDF',
        message: error instanceof Error ? error.message : 'Error desconocido',
      });
    }
  }
};

/** Ficha PDF de un expediente: ciclo completo + historia del viaje. */
export const generarFichaExpedientePDF = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ success: false, error: 'ID inválido' });
      return;
    }
    const result = await pool.query(`${SELECT_ALL} WHERE e.idexpediente_86 = $1`, [id]);
    if (result.rows.length === 0) {
      res.status(404).json({ success: false, error: 'Expediente no encontrado' });
      return;
    }
    const e = result.rows[0];
    const hist = await pool.query(
      `SELECT * FROM ${HIST} WHERE idexpediente_87 = $1 ORDER BY creado_en ASC, idhistorial_87 ASC`,
      [id]
    );

    const printer = new PdfPrinter({
      Roboto: {
        normal: 'Helvetica',
        bold: 'Helvetica-Bold',
        italics: 'Helvetica-Oblique',
        bolditalics: 'Helvetica-BoldOblique',
      },
    });

    // Helvetica estándar (WinAnsi) no tiene la flecha →.
    const estadoTxt = (v?: string | null) => (v ? (ESTADO_LABEL[v] || v).replace('→', '>') : '—');
    const fecha = (v: unknown) => {
      const iso = toDate(v);
      return iso ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}` : '—';
    };
    const fechaHora = (v: unknown) => {
      const d = v instanceof Date ? v : new Date(String(v));
      if (Number.isNaN(d.getTime())) return String(v ?? '—');
      return d.toLocaleString('es-CL', {
        timeZone: 'America/Santiago', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
      });
    };
    const money = (v: unknown) => {
      if (v == null || v === '') return '—';
      const n = Number(v);
      return Number.isFinite(n) ? `$${Math.round(n).toLocaleString('es-CL')}` : '—';
    };
    const txt = (v: unknown) => {
      const s = String(v ?? '').replace(/\s+/g, ' ').trim();
      return s || '—';
    };

    const cantidad = Number(e.cantidad_86) > 0 ? Number(e.cantidad_86) : 1;
    const total = e.valor_reparacion_86 == null ? null : Number(e.valor_reparacion_86);
    const unitario = total == null ? null : total / cantidad;
    const maquina = txt([e.maquina_numinterno, e.maquina_ppu && `(${e.maquina_ppu})`, e.maquina_descripcion].filter(Boolean).join(' '));
    const maquinaInst = txt([e.maquina_instalacion_numinterno, e.maquina_instalacion_ppu && `(${e.maquina_instalacion_ppu})`].filter(Boolean).join(' '));
    const idx = idxEstado(e.estado_86);
    const esStock = e.origen_alta_86 === 'STOCK_PREVIO';

    const campos = (pares: Array<[string, string]>) => ({
      table: {
        widths: [120, '*'],
        body: pares.map(([k, v]) => [
          { text: k, style: 'label' },
          { text: v, style: 'value' },
        ]),
      },
      layout: {
        hLineWidth: () => 0.5,
        vLineWidth: () => 0,
        hLineColor: () => '#e5e7eb',
        paddingTop: () => 4,
        paddingBottom: () => 4,
      },
      margin: [0, 0, 0, 12],
    });
    const seccion = (t: string) => ({ text: t.toUpperCase(), style: 'section', margin: [0, 6, 0, 4] });

    const content: unknown[] = [
      {
        columns: [
          { stack: [{ text: 'Folio', style: 'label' }, { text: txt(e.folio_86), style: 'folio' }] },
          {
            stack: [
              { text: 'Estado actual', style: 'label', alignment: 'right' },
              { text: estadoTxt(e.estado_86), style: 'estado', alignment: 'right' },
              { text: esStock ? 'Origen: stock previo al sistema' : 'Origen: ciclo de daño', style: 'muted', alignment: 'right' },
            ],
          },
        ],
        margin: [0, 0, 0, 14],
      },
      seccion('1. Recepción del daño'),
      campos([
        ['Folio tarjeta', txt(e.folio_tarjeta_86)],
        ['Máquina', maquina],
        ['Técnico que entrega', txt(e.tecnico_nombre)],
        ['Responsable bodega', txt(e.responsable_nombre)],
        ['Tipo de repuesto', txt([e.repuesto_codigo, e.repuesto_nombre].filter(Boolean).join(' — '))],
        ['Cantidad', String(cantidad)],
        ['Fecha / hora recepción', `${fecha(e.fecha_recepcion_86)}  ${txt(String(e.hora_86 || '').slice(0, 5))}`],
        ['Observación', txt(e.observacion_86)],
      ]),
    ];

    if (idx >= 1 || esStock) {
      content.push(
        seccion('2. Reparación'),
        campos([
          ['Proveedor / taller', txt(e.proveedor_nombre)],
          ['Fecha entrega', fecha(e.fecha_entrega_proveedor_86)],
          ['Fecha de vuelta', fecha(e.fecha_vuelta_86)],
          ['Días en proveedor', e.dias_en_proveedor == null ? '—' : String(e.dias_en_proveedor)],
          ['Valor unitario', money(unitario)],
          ['Total expediente', money(total)],
        ])
      );
    }

    if (idx >= 3 || e.fecha_instalacion_86) {
      content.push(
        seccion('3. Instalación'),
        campos([
          ['Fecha instalación', fecha(e.fecha_instalacion_86)],
          ['Técnico instalación', txt(e.tecnico_instalacion_nombre)],
          ['Máquina instalación', maquinaInst],
          ['Motivo', txt(e.motivo_86)],
          ['Observación instalación', txt(e.observacion_instalacion_86)],
        ])
      );
    }

    if (hist.rows.length > 0) {
      content.push(seccion('Historia del viaje'), {
        table: {
          headerRows: 1,
          widths: [110, '*', '*'],
          body: [
            [
              { text: 'Fecha y hora', style: 'th' },
              { text: 'Desde', style: 'th' },
              { text: 'Hacia', style: 'th' },
            ],
            ...hist.rows.map((h) => [
              { text: fechaHora(h.creado_en), style: 'value' },
              { text: estadoTxt(h.estado_anterior_87), style: 'value' },
              { text: estadoTxt(h.estado_nuevo_87), style: 'value' },
            ]),
          ],
        },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0,
          hLineColor: () => '#e5e7eb',
          paddingTop: () => 4,
          paddingBottom: () => 4,
        },
        margin: [0, 0, 0, 12],
      });
    }

    content.push({
      columns: [
        { stack: [{ canvas: [{ type: 'line', x1: 0, y1: 0, x2: 200, y2: 0, lineWidth: 0.7 }] }, { text: 'Responsable bodega', style: 'muted', margin: [0, 4, 0, 0] }] },
        { stack: [{ canvas: [{ type: 'line', x1: 0, y1: 0, x2: 200, y2: 0, lineWidth: 0.7 }] }, { text: 'Técnico', style: 'muted', margin: [0, 4, 0, 0] }] },
      ],
      margin: [0, 50, 0, 0],
      unbreakable: true,
    });

    const ahora = new Date().toLocaleString('es-CL', { timeZone: 'America/Santiago' });
    const docDefinition: PdfDocumentDefinition = {
      pageSize: 'A4',
      pageOrientation: 'portrait',
      pageMargins: [40, 70, 40, 50],
      header: {
        columns: [
          { text: 'FICHA DE EXPEDIENTE DE REPUESTO', style: 'headerTitle' },
          { text: `Generado: ${ahora}`, style: 'muted', alignment: 'right', margin: [0, 4, 0, 0] },
        ],
        margin: [40, 28, 40, 0],
      },
      footer: (currentPage: number, pageCount: number) => ({
        text: `Mantec ERP · ${txt(e.folio_86)} · Página ${currentPage} de ${pageCount}`,
        style: 'muted',
        alignment: 'center',
        margin: [0, 16, 0, 0],
      }),
      content,
      styles: {
        headerTitle: { fontSize: 13, bold: true, color: '#1f3a5f' },
        folio: { fontSize: 20, bold: true, color: '#1f2937' },
        estado: { fontSize: 12, bold: true, color: '#1f3a5f' },
        section: { fontSize: 9, bold: true, color: '#1f3a5f', characterSpacing: 0.5 },
        label: { fontSize: 8, color: '#6b7280' },
        value: { fontSize: 9, color: '#1f2937' },
        th: { fontSize: 8, bold: true, color: '#6b7280' },
        muted: { fontSize: 8, color: '#6b7280' },
      },
      defaultStyle: { font: 'Roboto', fontSize: 9 },
    };

    const pdfDoc = printer.createPdfKitDocument(docDefinition);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=expediente-${txt(e.folio_86).replace(/[^\w-]/g, '_')}.pdf`);
    pdfDoc.pipe(res);
    pdfDoc.end();
  } catch (error) {
    console.error('Error al generar ficha PDF de expediente:', error);
    if (!res.headersSent) {
      res.status(500).json({ success: false, error: 'Error al generar la ficha PDF' });
    }
  }
};
