import { Request, Response } from 'express';
import { pool } from '../db.js';
import {
  Neumatico,
  CreateNeumaticoDTO,
  CreateNeumaticoLoteDTO,
  CreateNeumaticoLoteItemDTO,
  UpdateNeumaticoDTO,
} from '../types.js';
import {
  esCodigoNeumaticoValido,
  TSN_SENTINEL,
} from '../utils/codigoNeumatico.js';

const SELECT_NEU = `SELECT
        n.id_neumatico_31,
        n.cod_neumatico_31,
        n.id_marca_31,
        n.id_estado_31,
        n.fecha_ingreso_31,
        n.observaciones_31,
        n.codigo_proveedor_31,
        n.modelo_31,
        n.medida_31,
        n.precio_compra_31,
        n.profundidad_nueva_31,
        n.presion_optima_31,
        n.bloquea_ocupacion_31,
        m.marca_32,
        m.diametro_32,
        e.estado_33
       FROM tbl_31_neumatico n
       LEFT JOIN tbl_32_marca_neumatico m ON n.id_marca_31 = m.id_marca_32
       LEFT JOIN tbl_33_estado_neumatico e ON n.id_estado_31 = e.id_estado_33`;

const RETURNING_NEU = `id_neumatico_31, cod_neumatico_31, id_marca_31, id_estado_31,
                 fecha_ingreso_31, observaciones_31, codigo_proveedor_31, modelo_31, medida_31,
                 precio_compra_31, profundidad_nueva_31, presion_optima_31, bloquea_ocupacion_31`;

const PROFUNDIDAD_NUEVA_DEFAULT = 16;
const PRESION_OPTIMA_DEFAULT = 120;

/** null = sin precio; undefined = no tocar en UPDATE. */
function parsePrecioCompra(raw: unknown): number | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) {
    throw new Error('precio_compra_31 inválido (use número ≥ 0 o vacío)');
  }
  return Math.round(n * 100) / 100;
}

/** Vacío → default; inválido → error. */
function parseReferenciaFabrica(
  raw: unknown,
  opts: { campo: string; fallback: number; min: number; max: number }
): number {
  if (raw === undefined || raw === null || raw === '') return opts.fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < opts.min || n > opts.max) {
    throw new Error(`${opts.campo} inválido (use un número entre ${opts.min} y ${opts.max})`);
  }
  return Math.round(n * 10) / 10;
}

function pgErr(error: unknown): { code?: string; message?: string; constraint?: string } {
  return error && typeof error === 'object'
    ? (error as { code?: string; message?: string; constraint?: string })
    : {};
}

function textoMayus(raw?: string | null): string | null {
  const v = String(raw || '').trim().toUpperCase();
  return v || null;
}

function normalizarFuego(raw?: string | null): string | null {
  return textoMayus(raw);
}

function errorFuego(fuego: string | null, requerido: boolean): string | null {
  if (!fuego) return requerido ? 'El N° Fuego es requerido (ej. T261 o TSNAU1)' : null;
  if (fuego === TSN_SENTINEL) return null;
  if (!esCodigoNeumaticoValido(fuego)) {
    return 'El código debe ser T261 (fábrica) o TSNAU1 / TSNGY1 / TSNMI1 / TSNJI1 (sin N° Fuego)';
  }
  return null;
}

function mensajePgNeumatico(error: unknown): { status: number; error: string; message: string } | null {
  const e = pgErr(error);
  if (e.code === '23505') {
    return {
      status: 400,
      error: 'N° Fuego duplicado',
      message: 'Ese código ya está registrado. No se puede repetir (ej. T261 o TSNAU1).',
    };
  }
  if (e.code === 'P0001' || /N° Fuego|Nº Fuego|cod_neumatico|TSNAU|Sin N° Fuego/i.test(e.message || '')) {
    return {
      status: 400,
      error: 'N° Fuego inválido',
      message: e.message || 'El código no cumple T261 ni TSNAU1 / TSNGY1 / TSNMI1 / TSNJI1',
    };
  }
  if (e.code === '42703' && /precio_compra_31/i.test(e.message || '')) {
    return {
      status: 500,
      error: 'Falta columna precio_compra_31',
      message: 'En DBeaver ejecute database/alter_tbl_31_precio_compra.sql con Alt+X.',
    };
  }
  if (e.code === '42703' && /profundidad_nueva_31|presion_optima_31/i.test(e.message || '')) {
    return {
      status: 500,
      error: 'Faltan columnas de fábrica',
      message: 'En DBeaver ejecute database/alter_tbl_31_profundidad_presion_optima.sql con Alt+X.',
    };
  }
  return null;
}

async function marcaActiva(idMarca: number) {
  return pool.query(
    'SELECT id_marca_32 FROM tbl_32_marca_neumatico WHERE id_marca_32 = $1 AND estado_32 = true',
    [idMarca]
  );
}

async function completarMarcaEstado(row: Neumatico): Promise<Neumatico> {
  const extra = await pool.query<{ marca_32: string; diametro_32: number; estado_33: string | null }>(
    `SELECT m.marca_32, m.diametro_32, e.estado_33
       FROM tbl_32_marca_neumatico m
       LEFT JOIN tbl_33_estado_neumatico e ON e.id_estado_33 = $2
       WHERE m.id_marca_32 = $1`,
    [row.id_marca_31, row.id_estado_31]
  );
  return {
    ...row,
    marca_32: extra.rows[0]?.marca_32,
    diametro_32: extra.rows[0]?.diametro_32,
    estado_33: extra.rows[0]?.estado_33 ?? undefined,
  };
}

export const getAllNeumaticos = async (_req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query<Neumatico>(
      `${SELECT_NEU} ORDER BY n.cod_neumatico_31 ASC, n.id_neumatico_31 ASC`
    );
    res.json({ success: true, data: result.rows, count: result.rowCount });
  } catch (error) {
    const mapped = mensajePgNeumatico(error);
    if (mapped) {
      res.status(mapped.status).json({ success: false, error: mapped.error, message: mapped.message });
      return;
    }
    res.status(500).json({
      success: false,
      error: 'Error al obtener los neumáticos',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

export const getNeumaticoById = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const result = await pool.query<Neumatico>(`${SELECT_NEU} WHERE n.id_neumatico_31 = $1`, [id]);
    if (result.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Neumático no encontrado' });
      return;
    }
    res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Error al obtener el neumático',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

export const createNeumatico = async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      id_marca_31,
      fecha_ingreso_31,
      observaciones_31,
      cod_neumatico_31,
      codigo_proveedor_31,
      modelo_31,
      medida_31,
      precio_compra_31,
      profundidad_nueva_31,
      presion_optima_31,
      sin_numero,
    }: CreateNeumaticoDTO = req.body;

    if (!id_marca_31) {
      res.status(400).json({ success: false, error: 'El ID de la marca es requerido' });
      return;
    }

    let precio: number | null;
    try {
      precio = parsePrecioCompra(precio_compra_31) ?? null;
    } catch (e) {
      res.status(400).json({
        success: false,
        error: e instanceof Error ? e.message : 'precio_compra_31 inválido',
      });
      return;
    }

    let profundidadNueva: number;
    let presionOptima: number;
    try {
      profundidadNueva = parseReferenciaFabrica(profundidad_nueva_31, {
        campo: 'profundidad_nueva_31',
        fallback: PROFUNDIDAD_NUEVA_DEFAULT,
        min: 0.1,
        max: 40,
      });
      presionOptima = parseReferenciaFabrica(presion_optima_31, {
        campo: 'presion_optima_31',
        fallback: PRESION_OPTIMA_DEFAULT,
        min: 1,
        max: 200,
      });
    } catch (e) {
      res.status(400).json({
        success: false,
        error: e instanceof Error ? e.message : 'Referencia de fábrica inválida',
      });
      return;
    }

    const fuego = sin_numero ? TSN_SENTINEL : normalizarFuego(cod_neumatico_31);
    const errFuego = errorFuego(fuego, false);
    if (errFuego) {
      res.status(400).json({ success: false, error: errFuego });
      return;
    }

    const marcaExists = await marcaActiva(id_marca_31);
    if (marcaExists.rowCount === 0) {
      res.status(400).json({ success: false, error: 'La marca seleccionada no existe o está inactiva' });
      return;
    }

    const result = await pool.query<Neumatico>(
      `INSERT INTO tbl_31_neumatico (
          id_marca_31, fecha_ingreso_31, observaciones_31,
          cod_neumatico_31, codigo_proveedor_31, modelo_31, medida_31,
          precio_compra_31, profundidad_nueva_31, presion_optima_31, bloquea_ocupacion_31
        )
        VALUES ($1, COALESCE($2::date, CURRENT_DATE), $3, $4, $5, $6, $7, $8, $9, $10, $11)
        RETURNING ${RETURNING_NEU}`,
      [
        id_marca_31,
        fecha_ingreso_31 || null,
        observaciones_31?.trim() || null,
        fuego,
        textoMayus(codigo_proveedor_31),
        textoMayus(modelo_31),
        textoMayus(medida_31),
        precio,
        profundidadNueva,
        presionOptima,
        sin_numero ? false : true,
      ]
    );

    const data = await completarMarcaEstado(result.rows[0]);
    res.status(201).json({
      success: true,
      data,
      message: `Neumático ${data.cod_neumatico_31} creado exitosamente`,
    });
  } catch (error) {
    const mapped = mensajePgNeumatico(error);
    if (mapped) {
      res.status(mapped.status).json({ success: false, error: mapped.error, message: mapped.message });
      return;
    }
    console.error('Error al crear neumático:', error);
    res.status(500).json({
      success: false,
      error: 'Error al crear el neumático',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

export const createNeumaticosLote = async (req: Request, res: Response): Promise<void> => {
  const client = await pool.connect();
  try {
    const { items }: CreateNeumaticoLoteDTO = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({
        success: false,
        error: 'Envíe las filas del Excel (N° Fuego, código, marca, modelo, medida)',
      });
      return;
    }
    if (items.length > 500) {
      res.status(400).json({ success: false, error: 'El lote no puede superar 500 cubiertas' });
      return;
    }

    const normalizados: Array<CreateNeumaticoLoteItemDTO & { fuego: string }> = [];
    const vistos = new Set<string>();
    for (let i = 0; i < items.length; i++) {
      const row = items[i];
      const linea = i + 1;
      if (!row?.id_marca_31) {
        res.status(400).json({ success: false, error: `Fila ${linea}: falta la marca del catálogo` });
        return;
      }
      const fuego = normalizarFuego(row.cod_neumatico_31);
      const errFuego = errorFuego(fuego, true);
      if (errFuego) {
        res.status(400).json({ success: false, error: `Fila ${linea}: ${errFuego}` });
        return;
      }
      if (vistos.has(fuego as string)) {
        res.status(400).json({ success: false, error: `Fila ${linea}: N° Fuego ${fuego} repetido en el Excel` });
        return;
      }
      vistos.add(fuego as string);
      normalizados.push({ ...row, fuego: fuego as string });
    }

    const idsMarca = [...new Set(normalizados.map((r) => Number(r.id_marca_31)))];
    const marcasOk = await client.query(
      `SELECT id_marca_32 FROM tbl_32_marca_neumatico
        WHERE id_marca_32 = ANY($1::int[]) AND estado_32 = true`,
      [idsMarca]
    );
    if (Number(marcasOk.rowCount) !== idsMarca.length) {
      res.status(400).json({
        success: false,
        error: 'Hay una marca que no existe o está inactiva. Créala en Neumáticos → Marcas',
      });
      return;
    }

    await client.query('BEGIN');
    const creados: Neumatico[] = [];
    for (const row of normalizados) {
      let precioLote: number | null = null;
      let profundidadLote = PROFUNDIDAD_NUEVA_DEFAULT;
      let presionLote = PRESION_OPTIMA_DEFAULT;
      try {
        precioLote = parsePrecioCompra(row.precio_compra_31) ?? null;
        profundidadLote = parseReferenciaFabrica(row.profundidad_nueva_31, {
          campo: 'profundidad_nueva_31',
          fallback: PROFUNDIDAD_NUEVA_DEFAULT,
          min: 0.1,
          max: 40,
        });
        presionLote = parseReferenciaFabrica(row.presion_optima_31, {
          campo: 'presion_optima_31',
          fallback: PRESION_OPTIMA_DEFAULT,
          min: 1,
          max: 200,
        });
      } catch (e) {
        await client.query('ROLLBACK');
        res.status(400).json({
          success: false,
          error: `Fila ${row.fuego}: ${e instanceof Error ? e.message : 'dato inválido'}`,
        });
        return;
      }

      const result = await client.query<Neumatico>(
        `INSERT INTO tbl_31_neumatico (
            id_marca_31, fecha_ingreso_31, observaciones_31,
            cod_neumatico_31, codigo_proveedor_31, modelo_31, medida_31,
            precio_compra_31, profundidad_nueva_31, presion_optima_31
          )
          VALUES ($1, COALESCE($2::date, CURRENT_DATE), $3, $4, $5, $6, $7, $8, $9, $10)
          RETURNING ${RETURNING_NEU}`,
        [
          row.id_marca_31,
          row.fecha_ingreso_31 || null,
          row.observaciones_31?.trim() || null,
          row.fuego,
          textoMayus(row.codigo_proveedor_31),
          textoMayus(row.modelo_31),
          textoMayus(row.medida_31),
          precioLote,
          profundidadLote,
          presionLote,
        ]
      );
      creados.push(result.rows[0]);
    }
    await client.query('COMMIT');

    const extra = await pool.query<{ id_marca_32: number; marca_32: string; diametro_32: number }>(
      `SELECT id_marca_32, marca_32, diametro_32 FROM tbl_32_marca_neumatico
        WHERE id_marca_32 = ANY($1::int[])`,
      [idsMarca]
    );
    const marcaMap = new Map(extra.rows.map((m) => [m.id_marca_32, m]));
    const data = creados.map((row) => {
      const m = marcaMap.get(row.id_marca_31);
      return { ...row, marca_32: m?.marca_32, diametro_32: m?.diametro_32 };
    });
    const codigos = data.map((r) => r.cod_neumatico_31).join(', ');

    res.status(201).json({
      success: true,
      data,
      count: data.length,
      message: `${data.length} neumáticos creados: ${codigos}`,
    });
  } catch (error) {
    await client.query('ROLLBACK');
    const mapped = mensajePgNeumatico(error);
    if (mapped) {
      res.status(mapped.status).json({ success: false, error: mapped.error, message: mapped.message });
      return;
    }
    res.status(500).json({
      success: false,
      error: 'Error al crear el lote de neumáticos',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  } finally {
    client.release();
  }
};

export const updateNeumatico = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const {
      id_marca_31,
      fecha_ingreso_31,
      observaciones_31,
      codigo_proveedor_31,
      modelo_31,
      medida_31,
      precio_compra_31,
      profundidad_nueva_31,
      presion_optima_31,
      bloquea_ocupacion_31,
    }: UpdateNeumaticoDTO = req.body;

    if (id_marca_31 != null) {
      const marcaExists = await marcaActiva(id_marca_31);
      if (marcaExists.rowCount === 0) {
        res.status(400).json({ success: false, error: 'La marca seleccionada no existe o está inactiva' });
        return;
      }
    }

    let precio: number | null | undefined;
    try {
      precio = parsePrecioCompra(precio_compra_31);
    } catch (e) {
      res.status(400).json({
        success: false,
        error: e instanceof Error ? e.message : 'precio_compra_31 inválido',
      });
      return;
    }

    let profundidadNueva: number | undefined;
    let presionOptima: number | undefined;
    try {
      if (profundidad_nueva_31 !== undefined) {
        profundidadNueva = parseReferenciaFabrica(profundidad_nueva_31, {
          campo: 'profundidad_nueva_31',
          fallback: PROFUNDIDAD_NUEVA_DEFAULT,
          min: 0.1,
          max: 40,
        });
      }
      if (presion_optima_31 !== undefined) {
        presionOptima = parseReferenciaFabrica(presion_optima_31, {
          campo: 'presion_optima_31',
          fallback: PRESION_OPTIMA_DEFAULT,
          min: 1,
          max: 200,
        });
      }
    } catch (e) {
      res.status(400).json({
        success: false,
        error: e instanceof Error ? e.message : 'Referencia de fábrica inválida',
      });
      return;
    }

    const obsVal = observaciones_31 !== undefined ? observaciones_31?.trim() || null : undefined;
    const result = await pool.query<Neumatico>(
      `UPDATE tbl_31_neumatico SET
        id_marca_31 = COALESCE($1, id_marca_31),
        fecha_ingreso_31 = COALESCE($2::date, fecha_ingreso_31),
        observaciones_31 = COALESCE($3, observaciones_31),
        codigo_proveedor_31 = COALESCE($4, codigo_proveedor_31),
        modelo_31 = COALESCE($5, modelo_31),
        medida_31 = COALESCE($6, medida_31),
        precio_compra_31 = CASE WHEN $7::boolean THEN $8 ELSE precio_compra_31 END,
        profundidad_nueva_31 = COALESCE($9, profundidad_nueva_31),
        presion_optima_31 = COALESCE($10, presion_optima_31),
        bloquea_ocupacion_31 = COALESCE($11, bloquea_ocupacion_31)
       WHERE id_neumatico_31 = $12
       RETURNING ${RETURNING_NEU}`,
      [
        id_marca_31 ?? null,
        fecha_ingreso_31 || null,
        obsVal,
        codigo_proveedor_31 !== undefined ? textoMayus(codigo_proveedor_31) : null,
        modelo_31 !== undefined ? textoMayus(modelo_31) : null,
        medida_31 !== undefined ? textoMayus(medida_31) : null,
        precio !== undefined,
        precio ?? null,
        profundidadNueva ?? null,
        presionOptima ?? null,
        bloquea_ocupacion_31 === undefined ? null : bloquea_ocupacion_31,
        id,
      ]
    );

    if (result.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Neumático no encontrado' });
      return;
    }

    const data = await completarMarcaEstado(result.rows[0]);
    res.json({ success: true, data, message: 'Neumático actualizado exitosamente' });
  } catch (error) {
    const mapped = mensajePgNeumatico(error);
    if (mapped) {
      res.status(mapped.status).json({ success: false, error: mapped.error, message: mapped.message });
      return;
    }
    res.status(500).json({
      success: false,
      error: 'Error al actualizar el neumático',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

export const deleteNeumatico = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      'DELETE FROM tbl_31_neumatico WHERE id_neumatico_31 = $1 RETURNING id_neumatico_31',
      [id]
    );
    if (result.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Neumático no encontrado' });
      return;
    }
    res.json({ success: true, message: 'Neumático eliminado exitosamente' });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Error al eliminar el neumático',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};
