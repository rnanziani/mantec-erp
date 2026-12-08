import { Request, Response } from 'express';
import { pool } from '../db.js';
import { ApiResponse } from '../types.js';

interface Maquina {
  idmaquina_11: number;
  numinterno_11: string;
  ppu_11: string;
  estado_11: boolean;
  descripcion_11: string;
  idempresa_11: number;
  fabricante_11?: string | null;
  modelo_11?: string | null;
  nrochasis_11?: string | null;
  nromotor_11?: string | null;
  tipo_11?: string | null;
  carroceria_11?: string | null;
  anofabricacion_11?: number | null;
  nombre_empresa?: string;
}

const SELECT_MAQUINA = `
  SELECT
    m.idmaquina_11,
    m.numinterno_11,
    m.ppu_11,
    m.estado_11,
    m.descripcion_11,
    m.idempresa_11,
    m.fabricante_11,
    m.modelo_11,
    m.nrochasis_11,
    m.nromotor_11,
    m.tipo_11,
    m.carroceria_11,
    m.anofabricacion_11,
    e.nombreempresa_15 AS nombre_empresa
  FROM tbl_11_maquina m
  LEFT JOIN tbl_15_empresas e ON m.idempresa_11 = e.idempresa_15
`;

const RETURNING_MAQUINA = `
  idmaquina_11, numinterno_11, ppu_11, estado_11, descripcion_11, idempresa_11,
  fabricante_11, modelo_11, nrochasis_11, nromotor_11, tipo_11, carroceria_11, anofabricacion_11
`;

function trimOrNull(v: unknown, maxLen?: number): string | null {
  if (v === undefined || v === null) return null;
  let s = String(v).trim();
  if (!s) return null;
  if (maxLen && s.length > maxLen) s = s.slice(0, maxLen);
  return s;
}

function parseAno(v: unknown): { ok: true; value: number | null } | { ok: false; error: string } {
  if (v === undefined || v === null || v === '') return { ok: true, value: null };
  const n = Number(v);
  if (!Number.isInteger(n)) {
    return { ok: false, error: 'El año de fabricación debe ser un número entero' };
  }
  if (n < 1980 || n > 2100) {
    return { ok: false, error: 'El año de fabricación debe estar entre 1980 y 2100' };
  }
  return { ok: true, value: n };
}

function normPpu(ppu: string): string {
  return ppu.trim().toUpperCase().replace(/[-\s]/g, '');
}

function isUniqueViolation(error: unknown): boolean {
  return Boolean(
    error
    && typeof error === 'object'
    && 'code' in error
    && (error as { code?: string }).code === '23505'
  );
}

/**
 * Obtener máquinas.
 * Query: ?activo=1 → solo estado_11 = true (combos operativos).
 * Sin filtro → activas e inactivas (mantenedor).
 */
export const getAllMaquinas = async (req: Request, res: Response): Promise<void> => {
  try {
    const soloActivas =
      String(req.query.activo || '') === '1' ||
      String(req.query.activo || '').toLowerCase() === 'true';

    const result = await pool.query<Maquina>(
      soloActivas
        ? `${SELECT_MAQUINA} WHERE m.estado_11 = true ORDER BY m.numinterno_11 ASC`
        : `${SELECT_MAQUINA} ORDER BY m.numinterno_11 ASC`
    );

    const response: ApiResponse<Maquina[]> = {
      success: true,
      data: result.rows,
      count: result.rowCount ?? undefined,
    };

    res.json(response);
  } catch (error) {
    console.error('Error al obtener máquinas:', error);
    const response: ApiResponse<null> = {
      success: false,
      error: 'Error al obtener las máquinas',
      message: error instanceof Error ? error.message : 'Error desconocido',
    };
    res.status(500).json(response);
  }
};

/**
 * Obtener una máquina por ID
 */
export const getMaquinaById = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const result = await pool.query<Maquina>(`${SELECT_MAQUINA} WHERE m.idmaquina_11 = $1`, [id]);

    if (result.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Máquina no encontrada' });
      return;
    }

    res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    console.error('Error al obtener máquina:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener la máquina',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

/**
 * Crear una nueva máquina
 */
export const createMaquina = async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      numinterno_11,
      ppu_11,
      descripcion_11,
      idempresa_11,
      estado_11,
      fabricante_11,
      modelo_11,
      nrochasis_11,
      nromotor_11,
      tipo_11,
      carroceria_11,
      anofabricacion_11,
    } = req.body;

    if (!numinterno_11 || !ppu_11 || !descripcion_11 || !idempresa_11) {
      res.status(400).json({
        success: false,
        error: 'Campos requeridos: número interno, PPU, descripción y empresa',
      });
      return;
    }

    const numinterno = String(numinterno_11).trim().toUpperCase();
    const ppu = String(ppu_11).trim().toUpperCase();
    const descripcion = String(descripcion_11).trim().toUpperCase();

    if (numinterno.length > 4) {
      res.status(400).json({ success: false, error: 'El número interno no puede exceder 4 caracteres' });
      return;
    }

    const ano = parseAno(anofabricacion_11);
    if (!ano.ok) {
      res.status(400).json({ success: false, error: ano.error });
      return;
    }

    const empresaCheck = await pool.query(
      'SELECT idempresa_15 FROM tbl_15_empresas WHERE idempresa_15 = $1',
      [idempresa_11]
    );
    if (empresaCheck.rowCount === 0) {
      res.status(400).json({ success: false, error: 'La empresa especificada no existe' });
      return;
    }

    const dupInterno = await pool.query(
      'SELECT idmaquina_11 FROM tbl_11_maquina WHERE numinterno_11 = $1',
      [numinterno]
    );
    if ((dupInterno.rowCount ?? 0) > 0) {
      res.status(400).json({ success: false, error: 'Ya existe una máquina con ese número interno' });
      return;
    }

    const dupPpu = await pool.query(
      `SELECT idmaquina_11 FROM tbl_11_maquina
       WHERE upper(replace(replace(ppu_11, '-', ''), ' ', '')) = $1`,
      [normPpu(ppu)]
    );
    if ((dupPpu.rowCount ?? 0) > 0) {
      res.status(400).json({ success: false, error: 'Ya existe una máquina con esa PPU' });
      return;
    }

    const insertQuery = `
      INSERT INTO tbl_11_maquina (
        numinterno_11, ppu_11, descripcion_11, idempresa_11, estado_11,
        fabricante_11, modelo_11, nrochasis_11, nromotor_11, tipo_11, carroceria_11, anofabricacion_11
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
      RETURNING ${RETURNING_MAQUINA}
    `;

    const result = await pool.query<Maquina>(insertQuery, [
      numinterno,
      ppu,
      descripcion,
      idempresa_11,
      estado_11 !== undefined ? estado_11 : true,
      trimOrNull(fabricante_11, 80),
      trimOrNull(modelo_11, 80),
      trimOrNull(nrochasis_11, 40),
      trimOrNull(nromotor_11, 40),
      trimOrNull(tipo_11, 40),
      trimOrNull(carroceria_11, 80),
      ano.value,
    ]);

    res.status(201).json({
      success: true,
      data: result.rows[0],
      message: 'Máquina creada exitosamente',
    });
  } catch (error) {
    console.error('Error al crear máquina:', error);
    if (isUniqueViolation(error)) {
      res.status(400).json({
        success: false,
        error: 'Número interno o PPU duplicado',
      });
      return;
    }
    res.status(500).json({
      success: false,
      error: 'Error al crear la máquina',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

/**
 * Actualizar una máquina
 */
export const updateMaquina = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const {
      numinterno_11,
      ppu_11,
      descripcion_11,
      idempresa_11,
      estado_11,
      fabricante_11,
      modelo_11,
      nrochasis_11,
      nromotor_11,
      tipo_11,
      carroceria_11,
      anofabricacion_11,
    } = req.body;

    const maquinaCheck = await pool.query(
      'SELECT idmaquina_11 FROM tbl_11_maquina WHERE idmaquina_11 = $1',
      [id]
    );
    if (maquinaCheck.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Máquina no encontrada' });
      return;
    }

    if (numinterno_11 !== undefined && String(numinterno_11).trim().length > 4) {
      res.status(400).json({ success: false, error: 'El número interno no puede exceder 4 caracteres' });
      return;
    }

    if (idempresa_11 !== undefined) {
      const empresaCheck = await pool.query(
        'SELECT idempresa_15 FROM tbl_15_empresas WHERE idempresa_15 = $1',
        [idempresa_11]
      );
      if (empresaCheck.rowCount === 0) {
        res.status(400).json({ success: false, error: 'La empresa especificada no existe' });
        return;
      }
    }

    let anoValue: number | null | undefined;
    if (anofabricacion_11 !== undefined) {
      const ano = parseAno(anofabricacion_11);
      if (!ano.ok) {
        res.status(400).json({ success: false, error: ano.error });
        return;
      }
      anoValue = ano.value;
    }

    if (numinterno_11 !== undefined) {
      const num = String(numinterno_11).trim().toUpperCase();
      const dup = await pool.query(
        'SELECT idmaquina_11 FROM tbl_11_maquina WHERE numinterno_11 = $1 AND idmaquina_11 <> $2',
        [num, id]
      );
      if ((dup.rowCount ?? 0) > 0) {
        res.status(400).json({ success: false, error: 'Ya existe una máquina con ese número interno' });
        return;
      }
    }

    if (ppu_11 !== undefined) {
      const dup = await pool.query(
        `SELECT idmaquina_11 FROM tbl_11_maquina
         WHERE upper(replace(replace(ppu_11, '-', ''), ' ', '')) = $1
           AND idmaquina_11 <> $2`,
        [normPpu(String(ppu_11)), id]
      );
      if ((dup.rowCount ?? 0) > 0) {
        res.status(400).json({ success: false, error: 'Ya existe una máquina con esa PPU' });
        return;
      }
    }

    const updates: string[] = [];
    const values: unknown[] = [];
    let paramCount = 1;

    const push = (col: string, val: unknown) => {
      updates.push(`${col} = $${paramCount++}`);
      values.push(val);
    };

    if (numinterno_11 !== undefined) push('numinterno_11', String(numinterno_11).trim().toUpperCase());
    if (ppu_11 !== undefined) push('ppu_11', String(ppu_11).trim().toUpperCase());
    if (descripcion_11 !== undefined) push('descripcion_11', String(descripcion_11).trim().toUpperCase());
    if (idempresa_11 !== undefined) push('idempresa_11', idempresa_11);
    if (estado_11 !== undefined) push('estado_11', estado_11);
    if (fabricante_11 !== undefined) push('fabricante_11', trimOrNull(fabricante_11, 80));
    if (modelo_11 !== undefined) push('modelo_11', trimOrNull(modelo_11, 80));
    if (nrochasis_11 !== undefined) push('nrochasis_11', trimOrNull(nrochasis_11, 40));
    if (nromotor_11 !== undefined) push('nromotor_11', trimOrNull(nromotor_11, 40));
    if (tipo_11 !== undefined) push('tipo_11', trimOrNull(tipo_11, 40));
    if (carroceria_11 !== undefined) push('carroceria_11', trimOrNull(carroceria_11, 80));
    if (anoValue !== undefined) push('anofabricacion_11', anoValue);

    if (updates.length === 0) {
      res.status(400).json({ success: false, error: 'No se proporcionaron campos para actualizar' });
      return;
    }

    values.push(id);
    const result = await pool.query<Maquina>(
      `UPDATE tbl_11_maquina
       SET ${updates.join(', ')}
       WHERE idmaquina_11 = $${paramCount}
       RETURNING ${RETURNING_MAQUINA}`,
      values
    );

    res.json({
      success: true,
      data: result.rows[0],
      message: 'Máquina actualizada exitosamente',
    });
  } catch (error) {
    console.error('Error al actualizar máquina:', error);
    if (isUniqueViolation(error)) {
      res.status(400).json({ success: false, error: 'Número interno o PPU duplicado' });
      return;
    }
    res.status(500).json({
      success: false,
      error: 'Error al actualizar la máquina',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

/**
 * Eliminar una máquina (soft delete cambiando estado)
 */
export const deleteMaquina = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const maquinaCheck = await pool.query(
      'SELECT idmaquina_11 FROM tbl_11_maquina WHERE idmaquina_11 = $1',
      [id]
    );
    if (maquinaCheck.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Máquina no encontrada' });
      return;
    }

    const result = await pool.query<Maquina>(
      `UPDATE tbl_11_maquina
       SET estado_11 = false
       WHERE idmaquina_11 = $1
       RETURNING ${RETURNING_MAQUINA}`,
      [id]
    );

    res.json({
      success: true,
      data: result.rows[0],
      message: 'Máquina eliminada exitosamente',
    });
  } catch (error) {
    console.error('Error al eliminar máquina:', error);
    res.status(500).json({
      success: false,
      error: 'Error al eliminar la máquina',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};
