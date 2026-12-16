import { Request, Response } from 'express';
import { pool } from '../db.js';
import { Alternador, CreateAlternadorDTO, UpdateAlternadorDTO } from '../types.js';

const ALTERNADOR_SELECT = `
  SELECT
    a.id_alternador_19,
    a.cod_alternador_19,
    a.folio_tarjeta_19,
    a.id_marca_19,
    a.estado_ubicacion,
    a.id_tipo_comp_alternador_19,
    a.observacion_19,
    m.marca_18,
    t.tipo_comp_alternador_30 as tipo_comp_descripcion
  FROM tbl_19_alternador a
  INNER JOIN tbl_18_marca_alternador m ON a.id_marca_19 = m.id_marca_18
  LEFT JOIN tbl_30_tipo_comp_alternador t ON a.id_tipo_comp_alternador_19 = t.id_tipo_comp_alternador_30
`;

function normalizarObservacion(value: unknown): string | null {
  if (value == null) return null;
  const t = String(value).trim().toUpperCase();
  return t ? t.slice(0, 250) : null;
}

function folioTarjeta(value: unknown): { folio: string | null; error: string | null } {
  if (value == null) return { folio: null, error: null };
  const t = String(value).trim();
  if (!t) return { folio: null, error: null };
  if (t.length > 20) return { folio: null, error: 'El folio de la tarjeta admite hasta 20 caracteres' };
  return { folio: t, error: null };
}

async function folioAlternadorLibre(folio: string, idExcluir?: number): Promise<boolean> {
  const result = await pool.query(
    `SELECT 1 FROM tbl_19_alternador
     WHERE folio_tarjeta_19 = $1
       AND ($2::int IS NULL OR id_alternador_19 <> $2)
     LIMIT 1`,
    [folio, idExcluir ?? null]
  );
  return (result.rowCount ?? 0) === 0;
}

/**
 * Obtener todos los alternadores con información de marca
 */
export const getAllAlternadores = async (req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query<Alternador>(
      `${ALTERNADOR_SELECT}
       ORDER BY a.id_alternador_19 ASC`
    );

    res.json({
      success: true,
      data: result.rows,
      count: result.rowCount
    });
  } catch (error) {
    console.error('Error al obtener alternadores:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener los alternadores',
      message: error instanceof Error ? error.message : 'Error desconocido'
    });
  }
};

/**
 * Obtener un alternador por ID con información de marca
 */
export const getAlternadorById = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const result = await pool.query<Alternador>(
      `${ALTERNADOR_SELECT}
       WHERE a.id_alternador_19 = $1`,
      [id]
    );

    if (result.rowCount === 0) {
      res.status(404).json({
        success: false,
        error: 'Alternador no encontrado'
      });
      return;
    }

    res.json({
      success: true,
      data: result.rows[0]
    });
  } catch (error) {
    console.error('Error al obtener alternador:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener el alternador',
      message: error instanceof Error ? error.message : 'Error desconocido'
    });
  }
};

/**
 * Crear un nuevo alternador
 * El código se genera automáticamente por el trigger
 */
export const createAlternador = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id_marca_19, estado_ubicacion, id_tipo_comp_alternador_19, observacion_19, folio_tarjeta_19 }: CreateAlternadorDTO = req.body;

    // Validación
    if (!id_marca_19) {
      res.status(400).json({
        success: false,
        error: 'El ID de la marca es requerido'
      });
      return;
    }

    // Verificar que la marca existe
    const marcaExists = await pool.query(
      'SELECT id_marca_18 FROM tbl_18_marca_alternador WHERE id_marca_18 = $1',
      [id_marca_19]
    );

    if (marcaExists.rowCount === 0) {
      res.status(400).json({
        success: false,
        error: 'La marca seleccionada no existe'
      });
      return;
    }

    // Verificar que el tipo de componente existe si se proporciona
    if (id_tipo_comp_alternador_19) {
      const tipoExists = await pool.query(
        'SELECT id_tipo_comp_alternador_30 FROM tbl_30_tipo_comp_alternador WHERE id_tipo_comp_alternador_30 = $1',
        [id_tipo_comp_alternador_19]
      );

      if (tipoExists.rowCount === 0) {
        res.status(400).json({
          success: false,
          error: 'El tipo de componente seleccionado no existe'
        });
        return;
      }
    }

    const folio = folioTarjeta(folio_tarjeta_19);
    if (folio.error) {
      res.status(400).json({ success: false, error: folio.error });
      return;
    }
    if (folio.folio && !(await folioAlternadorLibre(folio.folio))) {
      res.status(400).json({ success: false, error: 'Esa tarjeta ya está cargada' });
      return;
    }

    // Insertar alternador (el código se genera automáticamente por trigger)
    // Si estado_ubicacion o id_tipo_comp_alternador_19 no se proporcionan, se usan los defaults de la BD
    const result = await pool.query<Alternador>(
      `INSERT INTO tbl_19_alternador (id_marca_19, estado_ubicacion, id_tipo_comp_alternador_19, observacion_19, folio_tarjeta_19)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id_alternador_19, cod_alternador_19, folio_tarjeta_19, id_marca_19, estado_ubicacion, id_tipo_comp_alternador_19, observacion_19`,
      [
        id_marca_19,
        estado_ubicacion || 'BODEGA',
        id_tipo_comp_alternador_19 || 1,
        normalizarObservacion(observacion_19),
        folio.folio,
      ]
    );

    const alternadorCompleto = await pool.query<Alternador>(
      `${ALTERNADOR_SELECT}
       WHERE a.id_alternador_19 = $1`,
      [result.rows[0].id_alternador_19]
    );

    res.status(201).json({
      success: true,
      data: alternadorCompleto.rows[0],
      message: 'Alternador creado exitosamente'
    });
  } catch (error) {
    console.error('Error al crear alternador:', error);
    res.status(500).json({
      success: false,
      error: 'Error al crear el alternador',
      message: error instanceof Error ? error.message : 'Error desconocido'
    });
  }
};

/**
 * Actualizar un alternador existente
 */
export const updateAlternador = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { id_marca_19, estado_ubicacion, id_tipo_comp_alternador_19, observacion_19, folio_tarjeta_19 }: UpdateAlternadorDTO = req.body;

    if (
      !id_marca_19 &&
      estado_ubicacion === undefined &&
      id_tipo_comp_alternador_19 === undefined &&
      observacion_19 === undefined &&
      folio_tarjeta_19 === undefined
    ) {
      res.status(400).json({
        success: false,
        error: 'Debe proporcionar al menos un campo para actualizar'
      });
      return;
    }

    // Verificar que la marca existe si se proporciona
    if (id_marca_19) {
      const marcaExists = await pool.query(
        'SELECT id_marca_18 FROM tbl_18_marca_alternador WHERE id_marca_18 = $1',
        [id_marca_19]
      );

      if (marcaExists.rowCount === 0) {
        res.status(400).json({
          success: false,
          error: 'La marca seleccionada no existe'
        });
        return;
      }
    }

    // Verificar que el tipo de componente existe si se proporciona
    if (id_tipo_comp_alternador_19 !== undefined) {
      const tipoExists = await pool.query(
        'SELECT id_tipo_comp_alternador_30 FROM tbl_30_tipo_comp_alternador WHERE id_tipo_comp_alternador_30 = $1',
        [id_tipo_comp_alternador_19]
      );

      if (tipoExists.rowCount === 0) {
        res.status(400).json({
          success: false,
          error: 'El tipo de componente seleccionado no existe'
        });
        return;
      }
    }

    // Construir la query de actualización dinámicamente
    const updates: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    if (id_marca_19 !== undefined) {
      updates.push(`id_marca_19 = $${paramIndex}`);
      values.push(id_marca_19);
      paramIndex++;
    }

    if (estado_ubicacion !== undefined) {
      updates.push(`estado_ubicacion = $${paramIndex}`);
      values.push(estado_ubicacion);
      paramIndex++;
    }

    if (id_tipo_comp_alternador_19 !== undefined) {
      updates.push(`id_tipo_comp_alternador_19 = $${paramIndex}`);
      values.push(id_tipo_comp_alternador_19);
      paramIndex++;
    }

    if (observacion_19 !== undefined) {
      updates.push(`observacion_19 = $${paramIndex}`);
      values.push(normalizarObservacion(observacion_19));
      paramIndex++;
    }

    if (folio_tarjeta_19 !== undefined) {
      const folio = folioTarjeta(folio_tarjeta_19);
      if (folio.error) {
        res.status(400).json({ success: false, error: folio.error });
        return;
      }
      if (folio.folio && !(await folioAlternadorLibre(folio.folio, Number(id)))) {
        res.status(400).json({ success: false, error: 'Esa tarjeta ya está cargada' });
        return;
      }
      updates.push(`folio_tarjeta_19 = $${paramIndex}`);
      values.push(folio.folio);
      paramIndex++;
    }

    values.push(id); // ID al final para el WHERE

    const result = await pool.query(
      `UPDATE tbl_19_alternador SET ${updates.join(', ')} WHERE id_alternador_19 = $${paramIndex} RETURNING id_alternador_19`,
      values
    );

    if (result.rowCount === 0) {
      res.status(404).json({
        success: false,
        error: 'Alternador no encontrado'
      });
      return;
    }

    // Obtener el alternador actualizado con la marca y tipo de componente
    const alternadorActualizado = await pool.query<Alternador>(
      `${ALTERNADOR_SELECT}
       WHERE a.id_alternador_19 = $1`,
      [id]
    );

    res.json({
      success: true,
      data: alternadorActualizado.rows[0],
      message: 'Alternador actualizado exitosamente'
    });
  } catch (error) {
    console.error('Error al actualizar alternador:', error);
    res.status(500).json({
      success: false,
      error: 'Error al actualizar el alternador',
      message: error instanceof Error ? error.message : 'Error desconocido'
    });
  }
};

/**
 * Eliminar un alternador
 */
export const deleteAlternador = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const result = await pool.query(
      'DELETE FROM tbl_19_alternador WHERE id_alternador_19 = $1 RETURNING id_alternador_19',
      [id]
    );

    if (result.rowCount === 0) {
      res.status(404).json({
        success: false,
        error: 'Alternador no encontrado'
      });
      return;
    }

    res.json({
      success: true,
      message: 'Alternador eliminado exitosamente'
    });
  } catch (error) {
    console.error('Error al eliminar alternador:', error);

    // Verificar si es un error de FK constraint
    if (error instanceof Error && error.message.includes('foreign key')) {
      res.status(400).json({
        success: false,
        error: 'No se puede eliminar el alternador porque tiene datos relacionados'
      });
      return;
    }

    res.status(500).json({
      success: false,
      error: 'Error al eliminar el alternador',
      message: error instanceof Error ? error.message : 'Error desconocido'
    });
  }
};
