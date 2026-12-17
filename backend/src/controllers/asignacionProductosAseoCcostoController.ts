import { Request, Response } from 'express';
import { pool } from '../db.js';
import { ApiResponse } from '../types.js';
import PdfPrinter from 'pdfmake';
import type { PdfDocumentDefinition } from '../utils/pdfTypes.js';

const TABLA_ASIGNACION = 'tbl_104_prod_aseo_ccosto_main';
const TABLA_DETALLE = 'tbl_105_prod_aseo_ccosto_detail';
const TABLA_PRODUCTO = 'tbl_10_productoaseo';
const TABLA_CCOSTO = 'tbl_23_prod_aseo_ccosto';
const TABLA_TRABAJADOR = 'tbl_06_trabajador';
const TABLA_RESPONSABLE = 'tbl_08_responsable_entrega';

export type AsignacionAseoCcosto = {
  id_asignacion: number;
  id_ccosto: number;
  id_trabajador: number;
  id_responsable: number;
  fecha: Date | string;
  hora: string;
  ccosto_descripcion?: string;
  trabajador_nombre?: string;
  responsable_nombre?: string;
};

export type DetalleAsignacionAseoCcosto = {
  id_detalle: number;
  id_asignacion: number;
  id_producto: number;
  cantidad: number;
  producto_nombre?: string;
};

type CreateBody = {
  id_ccosto: number;
  id_trabajador: number;
  id_responsable: number;
  fecha: string;
  hora: string;
  detalles: Array<{ id_producto: number; cantidad: number }>;
};

type UpdateBody = Partial<CreateBody>;

function pgCode(error: unknown): string {
  return error && typeof error === 'object' && 'code' in error
    ? String((error as { code?: string }).code || '')
    : '';
}

function errorAlGrabar(error: unknown): { status: number; error: string; message: string } {
  const message = error instanceof Error ? error.message : 'Error desconocido';
  const code = pgCode(error);
  if (code === '23505') {
    return {
      status: 400,
      error:
        'Ya existe una asignación de este trabajador y centro de costo en esta fecha y hora. Ábrala en la lista y agregue los productos ahí, o cambie la hora.',
      message,
    };
  }
  if (code === '23503') {
    return {
      status: 400,
      error: 'Centro de costo, trabajador, responsable o producto no es válido.',
      message,
    };
  }
  if (code === '23502') {
    return {
      status: 400,
      error: 'Falta un dato obligatorio para grabar la asignación.',
      message,
    };
  }
  return { status: 500, error: 'Error al grabar la asignación', message };
}

const SELECT_CABECERA = `
  SELECT
    a.id_prod_aseo_ccosto_main_104 AS id_asignacion,
    a.id_prod_aseo_ccosto_104 AS id_ccosto,
    a.idtrabajador_104 AS id_trabajador,
    a.idresponsableentrega_104 AS id_responsable,
    a.fecha_104 AS fecha,
    a.hora_104 AS hora,
    c.descripcion_23 AS ccosto_descripcion,
    CONCAT(t.nombre_06, ' ', COALESCE(t.apaterno_06, ''), ' ', COALESCE(t.amaterno_06, '')) AS trabajador_nombre,
    CONCAT(
      r.nombreresponsableentrega_08,
      CASE WHEN r.apaternoresponsableentrega_08 IS NOT NULL THEN ' ' || r.apaternoresponsableentrega_08 ELSE '' END,
      CASE WHEN r.amaternoresponsableentrega_08 IS NOT NULL THEN ' ' || r.amaternoresponsableentrega_08 ELSE '' END
    ) AS responsable_nombre
  FROM ${TABLA_ASIGNACION} a
  LEFT JOIN ${TABLA_CCOSTO} c ON a.id_prod_aseo_ccosto_104 = c.id_prod_aseo_ccosto_23
  LEFT JOIN ${TABLA_TRABAJADOR} t ON a.idtrabajador_104 = t.idtrabajador_06
  LEFT JOIN ${TABLA_RESPONSABLE} r ON a.idresponsableentrega_104 = r.idresponsableentrega_08
`;

export const getAllAsignaciones = async (req: Request, res: Response): Promise<void> => {
  try {
    const { ccosto, nombre, apellido } = req.query;
    let query = `${SELECT_CABECERA} WHERE 1=1`;
    const params: unknown[] = [];
    let i = 1;

    if (ccosto) {
      query += ` AND c.descripcion_23 ILIKE $${i++}`;
      params.push(`%${ccosto}%`);
    }
    if (nombre) {
      query += ` AND t.nombre_06 ILIKE $${i++}`;
      params.push(`%${nombre}%`);
    }
    if (apellido) {
      query += ` AND (t.apaterno_06 ILIKE $${i} OR t.amaterno_06 ILIKE $${i++})`;
      params.push(`%${apellido}%`);
    }

    query += ` ORDER BY a.fecha_104 DESC, a.hora_104 DESC, a.id_prod_aseo_ccosto_main_104 DESC`;

    const result = await pool.query<AsignacionAseoCcosto>(query, params);
    res.json({ success: true, data: result.rows } satisfies ApiResponse<AsignacionAseoCcosto[]>);
  } catch (error) {
    console.error('Error al obtener asignaciones aseo ccosto:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener las asignaciones',
      message: error instanceof Error ? error.message : 'Error desconocido',
    } satisfies ApiResponse<null>);
  }
};

export const getAsignacionById = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const result = await pool.query<AsignacionAseoCcosto>(
      `${SELECT_CABECERA} WHERE a.id_prod_aseo_ccosto_main_104 = $1`,
      [id]
    );
    if (result.rowCount === 0) {
      res.status(404).json({ success: false, error: 'Asignación no encontrada' } satisfies ApiResponse<null>);
      return;
    }
    res.json({ success: true, data: result.rows[0] } satisfies ApiResponse<AsignacionAseoCcosto>);
  } catch (error) {
    console.error('Error al obtener asignación aseo ccosto:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener la asignación',
      message: error instanceof Error ? error.message : 'Error desconocido',
    } satisfies ApiResponse<null>);
  }
};

export const getDetallesAsignacion = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const result = await pool.query<DetalleAsignacionAseoCcosto>(
      `SELECT
         d.id_prod_aseo_ccosto_detail_105 AS id_detalle,
         d.id_prod_aseo_ccosto_main_105 AS id_asignacion,
         d.idproductoaseo_105 AS id_producto,
         d.cantidad_105 AS cantidad,
         p.productoaseo_10 AS producto_nombre
       FROM ${TABLA_DETALLE} d
       LEFT JOIN ${TABLA_PRODUCTO} p ON d.idproductoaseo_105 = p.idproductoaseo_10
       WHERE d.id_prod_aseo_ccosto_main_105 = $1
       ORDER BY COALESCE(p.orden_10, 999999) ASC, p.productoaseo_10 ASC`,
      [id]
    );
    res.json({ success: true, data: result.rows } satisfies ApiResponse<DetalleAsignacionAseoCcosto[]>);
  } catch (error) {
    console.error('Error al obtener detalles aseo ccosto:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener los detalles de la asignación',
      message: error instanceof Error ? error.message : 'Error desconocido',
    } satisfies ApiResponse<null>);
  }
};

export const createAsignacion = async (req: Request, res: Response): Promise<void> => {
  const client = await pool.connect();
  try {
    const { id_ccosto, id_trabajador, id_responsable, fecha, hora, detalles }: CreateBody = req.body;

    if (!id_ccosto || !id_trabajador || !id_responsable || !fecha || !hora) {
      res.status(400).json({ success: false, error: 'Todos los campos son requeridos' } satisfies ApiResponse<null>);
      return;
    }
    if (!detalles || detalles.length === 0) {
      res.status(400).json({ success: false, error: 'Debe agregar al menos un producto' } satisfies ApiResponse<null>);
      return;
    }

    await client.query('BEGIN');

    const duplicada = await client.query<{ id_prod_aseo_ccosto_main_104: number }>(
      `SELECT id_prod_aseo_ccosto_main_104
         FROM ${TABLA_ASIGNACION}
        WHERE idtrabajador_104 = $1
          AND id_prod_aseo_ccosto_104 = $2
          AND fecha_104 = $3::date
          AND hora_104 = $4::time
          AND idresponsableentrega_104 = $5
        LIMIT 1`,
      [id_trabajador, id_ccosto, fecha, hora, id_responsable]
    );
    if ((duplicada.rowCount ?? 0) > 0) {
      await client.query('ROLLBACK');
      const idExistente = duplicada.rows[0].id_prod_aseo_ccosto_main_104;
      res.status(400).json({
        success: false,
        error: `Ya existe la asignación ${idExistente} de este trabajador y centro de costo en esa fecha y hora. Ábrala en la lista y agregue los productos ahí.`,
      });
      return;
    }

    const insertMain = await client.query<{ id_prod_aseo_ccosto_main_104: number }>(
      `INSERT INTO ${TABLA_ASIGNACION}
         (id_prod_aseo_ccosto_104, idtrabajador_104, idresponsableentrega_104, fecha_104, hora_104)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id_prod_aseo_ccosto_main_104`,
      [id_ccosto, id_trabajador, id_responsable, fecha, hora]
    );
    const idAsignacion = insertMain.rows[0].id_prod_aseo_ccosto_main_104;

    for (const detalle of detalles) {
      await client.query(
        `INSERT INTO ${TABLA_DETALLE}
           (id_prod_aseo_ccosto_main_105, idproductoaseo_105, cantidad_105)
         VALUES ($1, $2, $3)`,
        [idAsignacion, detalle.id_producto, detalle.cantidad]
      );
    }

    await client.query('COMMIT');

    const final = await pool.query<AsignacionAseoCcosto>(
      `${SELECT_CABECERA} WHERE a.id_prod_aseo_ccosto_main_104 = $1`,
      [idAsignacion]
    );
    res.status(201).json({
      success: true,
      data: final.rows[0],
      message: 'Asignación creada exitosamente',
    } satisfies ApiResponse<AsignacionAseoCcosto>);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error al crear asignación aseo ccosto:', error);
    const mapped = errorAlGrabar(error);
    res.status(mapped.status).json({
      success: false,
      error: mapped.error,
      message: mapped.message,
    } satisfies ApiResponse<null>);
  } finally {
    client.release();
  }
};

export const updateAsignacion = async (req: Request, res: Response): Promise<void> => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const { id_ccosto, id_trabajador, id_responsable, fecha, hora, detalles }: UpdateBody = req.body;

    await client.query('BEGIN');

    if (id_ccosto || id_trabajador || id_responsable || fecha || hora) {
      const updates: string[] = [];
      const values: unknown[] = [];
      let n = 1;
      if (id_ccosto !== undefined) {
        updates.push(`id_prod_aseo_ccosto_104 = $${n++}`);
        values.push(id_ccosto);
      }
      if (id_trabajador !== undefined) {
        updates.push(`idtrabajador_104 = $${n++}`);
        values.push(id_trabajador);
      }
      if (id_responsable !== undefined) {
        updates.push(`idresponsableentrega_104 = $${n++}`);
        values.push(id_responsable);
      }
      if (fecha !== undefined) {
        updates.push(`fecha_104 = $${n++}`);
        values.push(fecha);
      }
      if (hora !== undefined) {
        updates.push(`hora_104 = $${n++}`);
        values.push(hora);
      }
      if (updates.length > 0) {
        values.push(id);
        await client.query(
          `UPDATE ${TABLA_ASIGNACION} SET ${updates.join(', ')} WHERE id_prod_aseo_ccosto_main_104 = $${n}`,
          values
        );
      }
    }

    if (detalles && detalles.length > 0) {
      await client.query(`DELETE FROM ${TABLA_DETALLE} WHERE id_prod_aseo_ccosto_main_105 = $1`, [id]);
      for (const detalle of detalles) {
        await client.query(
          `INSERT INTO ${TABLA_DETALLE}
             (id_prod_aseo_ccosto_main_105, idproductoaseo_105, cantidad_105)
           VALUES ($1, $2, $3)`,
          [id, detalle.id_producto, detalle.cantidad]
        );
      }
    }

    await client.query('COMMIT');

    const result = await pool.query<AsignacionAseoCcosto>(
      `${SELECT_CABECERA} WHERE a.id_prod_aseo_ccosto_main_104 = $1`,
      [id]
    );
    res.json({
      success: true,
      data: result.rows[0],
      message: 'Asignación actualizada exitosamente',
    } satisfies ApiResponse<AsignacionAseoCcosto>);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error al actualizar asignación aseo ccosto:', error);
    const mapped = errorAlGrabar(error);
    res.status(mapped.status).json({
      success: false,
      error: mapped.error,
      message: mapped.message,
    } satisfies ApiResponse<null>);
  } finally {
    client.release();
  }
};

export const deleteAsignacion = async (req: Request, res: Response): Promise<void> => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    await client.query('BEGIN');
    await client.query(`DELETE FROM ${TABLA_DETALLE} WHERE id_prod_aseo_ccosto_main_105 = $1`, [id]);
    const result = await client.query(
      `DELETE FROM ${TABLA_ASIGNACION} WHERE id_prod_aseo_ccosto_main_104 = $1 RETURNING id_prod_aseo_ccosto_main_104`,
      [id]
    );
    if (result.rowCount === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ success: false, error: 'Asignación no encontrada' } satisfies ApiResponse<null>);
      return;
    }
    await client.query('COMMIT');
    res.json({ success: true, message: 'Asignación eliminada exitosamente' } satisfies ApiResponse<null>);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error al eliminar asignación aseo ccosto:', error);
    res.status(500).json({
      success: false,
      error: 'Error al eliminar la asignación',
      message: error instanceof Error ? error.message : 'Error desconocido',
    } satisfies ApiResponse<null>);
  } finally {
    client.release();
  }
};

function filtrosReporte(req: Request): {
  where: string;
  params: unknown[];
  fecha_desde: string;
  fecha_hasta: string;
  id_ccosto?: string;
  id_trabajador?: string;
  id_producto?: string;
} | null {
  const { fecha_desde, fecha_hasta, id_ccosto, id_trabajador, id_producto } = req.query;
  if (!fecha_desde || !fecha_hasta) return null;

  let where = `WHERE pm.fecha_104 >= $1 AND pm.fecha_104 <= $2`;
  const params: unknown[] = [fecha_desde, fecha_hasta];
  let n = 3;
  if (id_ccosto) {
    where += ` AND pm.id_prod_aseo_ccosto_104 = $${n++}`;
    params.push(parseInt(String(id_ccosto), 10));
  }
  if (id_trabajador) {
    where += ` AND pm.idtrabajador_104 = $${n++}`;
    params.push(parseInt(String(id_trabajador), 10));
  }
  if (id_producto) {
    where += ` AND pd.idproductoaseo_105 = $${n++}`;
    params.push(parseInt(String(id_producto), 10));
  }
  return {
    where,
    params,
    fecha_desde: String(fecha_desde),
    fecha_hasta: String(fecha_hasta),
    id_ccosto: id_ccosto ? String(id_ccosto) : undefined,
    id_trabajador: id_trabajador ? String(id_trabajador) : undefined,
    id_producto: id_producto ? String(id_producto) : undefined,
  };
}

const FROM_REPORTE = `
  FROM ${TABLA_ASIGNACION} pm
  INNER JOIN ${TABLA_CCOSTO} c ON pm.id_prod_aseo_ccosto_104 = c.id_prod_aseo_ccosto_23
  INNER JOIN ${TABLA_TRABAJADOR} t ON pm.idtrabajador_104 = t.idtrabajador_06
  INNER JOIN ${TABLA_RESPONSABLE} re ON pm.idresponsableentrega_104 = re.idresponsableentrega_08
  INNER JOIN ${TABLA_DETALLE} pd ON pm.id_prod_aseo_ccosto_main_104 = pd.id_prod_aseo_ccosto_main_105
  INNER JOIN ${TABLA_PRODUCTO} pa ON pd.idproductoaseo_105 = pa.idproductoaseo_10
`;

async function buildReporteQuery(req: Request): Promise<{
  query: string;
  params: unknown[];
  fecha_desde: string;
  fecha_hasta: string;
  id_ccosto?: string;
  id_trabajador?: string;
  id_producto?: string;
} | null> {
  const filtros = filtrosReporte(req);
  if (!filtros) return null;

  const query = `
    SELECT
      pm.fecha_104,
      pm.hora_104,
      c.descripcion_23 AS ccosto_descripcion,
      CONCAT(
        re.nombreresponsableentrega_08,
        CASE WHEN re.apaternoresponsableentrega_08 IS NOT NULL THEN ' ' || re.apaternoresponsableentrega_08 ELSE '' END,
        CASE WHEN re.amaternoresponsableentrega_08 IS NOT NULL THEN ' ' || re.amaternoresponsableentrega_08 ELSE '' END
      ) AS responsable,
      CONCAT(
        t.nombre_06,
        CASE WHEN t.apaterno_06 IS NOT NULL THEN ' ' || t.apaterno_06 ELSE '' END,
        CASE WHEN t.amaterno_06 IS NOT NULL THEN ' ' || t.amaterno_06 ELSE '' END
      ) AS trabajador,
      pa.productoaseo_10,
      pd.cantidad_105
    ${FROM_REPORTE}
    ${filtros.where}
    ORDER BY pm.fecha_104 DESC, pm.hora_104 DESC, c.descripcion_23, re.nombreresponsableentrega_08, pa.productoaseo_10
  `;

  return { query, ...filtros };
}

export const getReporteDatos = async (req: Request, res: Response): Promise<void> => {
  try {
    const built = await buildReporteQuery(req);
    if (!built) {
      res.status(400).json({
        success: false,
        error: 'Las fechas desde y hasta son requeridas',
      } satisfies ApiResponse<null>);
      return;
    }
    const result = await pool.query(built.query, built.params);
    res.json({ success: true, data: result.rows } satisfies ApiResponse<unknown[]>);
  } catch (error) {
    console.error('Error reporte datos aseo ccosto:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener los datos del reporte',
      message: error instanceof Error ? error.message : 'Error desconocido',
    } satisfies ApiResponse<null>);
  }
};

export const generarReportePDF = async (req: Request, res: Response): Promise<void> => {
  try {
    const built = await buildReporteQuery(req);
    if (!built) {
      res.status(400).json({
        success: false,
        error: 'Las fechas desde y hasta son requeridas',
      } satisfies ApiResponse<null>);
      return;
    }

    const result = await pool.query(built.query, built.params);
    if (result.rows.length === 0) {
      res.status(404).json({ success: false, error: 'No hay datos para generar el reporte' } satisfies ApiResponse<null>);
      return;
    }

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
      return d.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' });
    };
    const formatTime = (time: string): string => {
      if (!time) return 'N/A';
      const parts = time.split(':');
      return parts.length >= 2 ? `${parts[0]}:${parts[1]}` : time;
    };

    const tableBody: unknown[] = [
      [
        { text: 'Fecha', style: 'tableHeader', alignment: 'center' },
        { text: 'Hora', style: 'tableHeader', alignment: 'center' },
        { text: 'Centro costo', style: 'tableHeader', alignment: 'center' },
        { text: 'Responsable', style: 'tableHeader', alignment: 'center' },
        { text: 'Trabajador', style: 'tableHeader', alignment: 'center' },
        { text: 'Producto', style: 'tableHeader', alignment: 'center' },
        { text: 'Cantidad', style: 'tableHeader', alignment: 'center' },
      ],
    ];

    result.rows.forEach((row, index) => {
      const backgroundColor = index % 2 === 0 ? '#f9f9f9' : '#ffffff';
      tableBody.push([
        { text: formatDate(row.fecha_104), style: 'tableCell', fillColor: backgroundColor, alignment: 'center' },
        { text: formatTime(row.hora_104), style: 'tableCell', fillColor: backgroundColor, alignment: 'center' },
        { text: row.ccosto_descripcion || 'N/A', style: 'tableCell', fillColor: backgroundColor, alignment: 'center' },
        { text: row.responsable || 'N/A', style: 'tableCell', fillColor: backgroundColor },
        { text: row.trabajador || 'N/A', style: 'tableCell', fillColor: backgroundColor },
        { text: row.productoaseo_10 || 'N/A', style: 'tableCell', fillColor: backgroundColor },
        {
          text: parseFloat(row.cantidad_105).toFixed(0),
          style: 'tableCell',
          fillColor: backgroundColor,
          alignment: 'right',
        },
      ]);
    });

    const filtrosAplicados: string[] = [
      `Período: ${formatDate(built.fecha_desde)} - ${formatDate(built.fecha_hasta)}`,
    ];
    if (built.id_ccosto) {
      const c = await pool.query(
        `SELECT descripcion_23 FROM ${TABLA_CCOSTO} WHERE id_prod_aseo_ccosto_23 = $1`,
        [built.id_ccosto]
      );
      filtrosAplicados.push(
        c.rows[0] ? `Centro costo: ${c.rows[0].descripcion_23}` : `Centro costo: ${built.id_ccosto}`
      );
    } else {
      filtrosAplicados.push('Centro costo: TODOS');
    }
    if (built.id_trabajador) {
      const t = await pool.query(
        `SELECT nombre_06, apaterno_06, amaterno_06 FROM ${TABLA_TRABAJADOR} WHERE idtrabajador_06 = $1`,
        [built.id_trabajador]
      );
      if (t.rows[0]) {
        filtrosAplicados.push(
          `Recibe: ${t.rows[0].nombre_06} ${t.rows[0].apaterno_06 || ''} ${t.rows[0].amaterno_06 || ''}`
        );
      }
    } else {
      filtrosAplicados.push('Recibe: TODOS');
    }
    if (built.id_producto) {
      const p = await pool.query(
        `SELECT productoaseo_10 FROM ${TABLA_PRODUCTO} WHERE idproductoaseo_10 = $1`,
        [built.id_producto]
      );
      filtrosAplicados.push(p.rows[0] ? `Insumo: ${p.rows[0].productoaseo_10}` : 'Insumo: N/A');
    } else {
      filtrosAplicados.push('Insumo: TODOS');
    }

    const docDefinition: PdfDocumentDefinition = {
      pageSize: 'A4',
      pageOrientation: 'landscape',
      pageMargins: [40, 60, 40, 60],
      header: {
        text: 'REPORTE ENTREGAS ASEO POR CENTRO DE COSTO',
        style: 'headerTitle',
        alignment: 'center',
        margin: [0, 20, 0, 20],
      },
      content: [
        {
          text: `Fecha de generación: ${formatDate(new Date())} ${new Date().toLocaleTimeString('es-CL', {
            hour: '2-digit',
            minute: '2-digit',
          })}`,
          style: 'footer',
          margin: [0, 0, 0, 10],
        },
        { text: filtrosAplicados.join(' | '), style: 'footer', margin: [0, 0, 0, 10] },
        {
          text: `Total de registros: ${result.rows.length}`,
          style: 'footer',
          margin: [0, 0, 0, 20],
          bold: true,
        },
        {
          table: {
            headerRows: 1,
            widths: [70, 50, 100, '*', '*', '*', 60],
            body: tableBody,
          },
          layout: {
            hLineWidth: (i: number, node: { table: { body: unknown[] } }) =>
              i === 0 || i === node.table.body.length ? 1 : 0.5,
            vLineWidth: () => 0.5,
            hLineColor: () => '#cccccc',
            vLineColor: () => '#cccccc',
            paddingLeft: () => 5,
            paddingRight: () => 5,
            paddingTop: () => 3,
            paddingBottom: () => 3,
          },
        },
      ],
      styles: {
        headerTitle: { fontSize: 16, bold: true, color: '#1a1a1a' },
        tableHeader: {
          bold: true,
          fontSize: 9,
          color: '#ffffff',
          fillColor: '#34495e',
          alignment: 'center',
        },
        tableCell: { fontSize: 8, color: '#333333' },
        footer: { fontSize: 9, color: '#666666' },
      },
      defaultStyle: { font: 'Roboto', fontSize: 10 },
    };

    const pdfDoc = printer.createPdfKitDocument(docDefinition);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename=reporte-aseo-ccosto-${built.fecha_desde}-${built.fecha_hasta}.pdf`
    );
    pdfDoc.pipe(res);
    pdfDoc.end();
  } catch (error) {
    console.error('Error PDF aseo ccosto:', error);
    res.status(500).json({
      success: false,
      error: 'Error al generar el reporte PDF',
      message: error instanceof Error ? error.message : 'Error desconocido',
    } satisfies ApiResponse<null>);
  }
};

/** Mismas fechas y filtros que el detalle, con la cantidad sumada por insumo. */
export const generarReportePdfInsumo = async (req: Request, res: Response): Promise<void> => {
  try {
    const filtros = filtrosReporte(req);
    if (!filtros) {
      res.status(400).json({
        success: false,
        error: 'Las fechas desde y hasta son requeridas',
      } satisfies ApiResponse<null>);
      return;
    }

    const result = await pool.query(
      `SELECT
         c.descripcion_23 AS ccosto_descripcion,
         pa.productoaseo_10,
         pa.um_10,
         SUM(pd.cantidad_105) AS cantidad
       ${FROM_REPORTE}
       ${filtros.where}
       GROUP BY c.descripcion_23, pa.productoaseo_10, pa.um_10
       ORDER BY c.descripcion_23 ASC, pa.productoaseo_10 ASC`,
      filtros.params
    );
    if (result.rows.length === 0) {
      res.status(404).json({ success: false, error: 'No hay datos para generar el reporte' } satisfies ApiResponse<null>);
      return;
    }

    const formatDate = (date: Date | string): string => {
      const d = typeof date === 'string' ? new Date(date) : date;
      return d.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' });
    };

    const filtrosAplicados: string[] = [
      `Período: ${formatDate(filtros.fecha_desde)} - ${formatDate(filtros.fecha_hasta)}`,
    ];
    if (filtros.id_ccosto) {
      const c = await pool.query(
        `SELECT descripcion_23 FROM ${TABLA_CCOSTO} WHERE id_prod_aseo_ccosto_23 = $1`,
        [filtros.id_ccosto]
      );
      filtrosAplicados.push(
        c.rows[0] ? `Centro costo: ${c.rows[0].descripcion_23}` : `Centro costo: ${filtros.id_ccosto}`
      );
    } else {
      filtrosAplicados.push('Centro costo: TODOS');
    }
    if (filtros.id_trabajador) {
      const t = await pool.query(
        `SELECT nombre_06, apaterno_06, amaterno_06 FROM ${TABLA_TRABAJADOR} WHERE idtrabajador_06 = $1`,
        [filtros.id_trabajador]
      );
      if (t.rows[0]) {
        filtrosAplicados.push(
          `Recibe: ${t.rows[0].nombre_06} ${t.rows[0].apaterno_06 || ''} ${t.rows[0].amaterno_06 || ''}`
        );
      }
    } else {
      filtrosAplicados.push('Recibe: TODOS');
    }
    if (filtros.id_producto) {
      const p = await pool.query(
        `SELECT productoaseo_10 FROM ${TABLA_PRODUCTO} WHERE idproductoaseo_10 = $1`,
        [filtros.id_producto]
      );
      filtrosAplicados.push(p.rows[0] ? `Insumo: ${p.rows[0].productoaseo_10}` : 'Insumo: N/A');
    } else {
      filtrosAplicados.push('Insumo: TODOS');
    }

    const body: unknown[][] = [[
      { text: 'Centro costo', style: 'tableHeader', alignment: 'center' },
      { text: 'Insumo', style: 'tableHeader', alignment: 'center' },
      { text: 'Unidad', style: 'tableHeader', alignment: 'center' },
      { text: 'Cantidad', style: 'tableHeader', alignment: 'center' },
    ]];
    let total = 0;
    result.rows.forEach((row, index) => {
      const cantidad = Number(row.cantidad);
      total += Number.isFinite(cantidad) ? cantidad : 0;
      const fill = index % 2 === 0 ? '#f9f9f9' : '#ffffff';
      body.push([
        { text: row.ccosto_descripcion || 'N/A', style: 'tableCell', fillColor: fill },
        { text: row.productoaseo_10 || 'N/A', style: 'tableCell', fillColor: fill },
        { text: row.um_10 || '—', style: 'tableCell', fillColor: fill, alignment: 'center' },
        { text: Number.isFinite(cantidad) ? String(Math.round(cantidad)) : '0', style: 'tableCell', fillColor: fill, alignment: 'right' },
      ]);
    });

    const docDefinition: PdfDocumentDefinition = {
      pageSize: 'A4',
      pageOrientation: 'portrait',
      pageMargins: [40, 60, 40, 60],
      header: {
        text: 'REPORTE ASEO AGRUPADO POR INSUMO',
        style: 'headerTitle',
        alignment: 'center',
        margin: [0, 20, 0, 20],
      },
      content: [
        {
          text: `Fecha de generación: ${formatDate(new Date())} ${new Date().toLocaleTimeString('es-CL', {
            hour: '2-digit',
            minute: '2-digit',
          })}`,
          style: 'footer',
          margin: [0, 0, 0, 10],
        },
        { text: filtrosAplicados.join(' | '), style: 'footer', margin: [0, 0, 0, 10] },
        {
          text: `Insumos: ${result.rows.length} · Cantidad total: ${Math.round(total)}`,
          style: 'footer',
          margin: [0, 0, 0, 20],
          bold: true,
        },
        {
          table: {
            headerRows: 1,
            widths: [120, '*', 70, 70],
            body,
          },
          layout: {
            hLineWidth: (i: number, node: { table: { body: unknown[] } }) =>
              i === 0 || i === node.table.body.length ? 1 : 0.5,
            vLineWidth: () => 0.5,
            hLineColor: () => '#cccccc',
            vLineColor: () => '#cccccc',
            paddingLeft: () => 5,
            paddingRight: () => 5,
            paddingTop: () => 3,
            paddingBottom: () => 3,
          },
        },
      ],
      styles: {
        headerTitle: { fontSize: 16, bold: true, color: '#1a1a1a' },
        tableHeader: {
          bold: true,
          fontSize: 9,
          color: '#ffffff',
          fillColor: '#34495e',
          alignment: 'center',
        },
        tableCell: { fontSize: 9, color: '#333333' },
        footer: { fontSize: 9, color: '#666666' },
      },
      defaultStyle: { font: 'Roboto', fontSize: 10 },
    };

    const printer = new PdfPrinter({
      Roboto: {
        normal: 'Helvetica',
        bold: 'Helvetica-Bold',
        italics: 'Helvetica-Oblique',
        bolditalics: 'Helvetica-BoldOblique',
      },
    });
    const pdfDoc = printer.createPdfKitDocument(docDefinition);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename=reporte-aseo-por-insumo-${filtros.fecha_desde}-${filtros.fecha_hasta}.pdf`
    );
    pdfDoc.pipe(res);
    pdfDoc.end();
  } catch (error) {
    console.error('Error PDF aseo por insumo:', error);
    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        error: 'Error al generar el reporte por insumo',
        message: error instanceof Error ? error.message : 'Error desconocido',
      } satisfies ApiResponse<null>);
    }
  }
};
