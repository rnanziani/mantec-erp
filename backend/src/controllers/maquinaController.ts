import { Request, Response } from 'express';
import { pool } from '../db.js';
import { ApiResponse } from '../types.js';
import PdfPrinter from 'pdfmake';
import type { PdfDocumentDefinition } from '../utils/pdfTypes.js';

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
  idgeneracion_11?: number | null;
  idtipo_embrague_11?: number | null;
  nombre_empresa?: string;
  generacion_nombre?: string | null;
  tipo_embrague_nombre?: string | null;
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
    m.idgeneracion_11,
    m.idtipo_embrague_11,
    e.nombreempresa_15 AS nombre_empresa,
    g.nombre_106 AS generacion_nombre,
    te.nombre_107 AS tipo_embrague_nombre
  FROM tbl_11_maquina m
  LEFT JOIN tbl_15_empresas e ON m.idempresa_11 = e.idempresa_15
  LEFT JOIN tbl_106_generacion_maquina g ON m.idgeneracion_11 = g.idgeneracion_106
  LEFT JOIN tbl_107_tipo_embrague te ON m.idtipo_embrague_11 = te.idtipo_embrague_107
`;

const RETURNING_MAQUINA = `
  idmaquina_11, numinterno_11, ppu_11, estado_11, descripcion_11, idempresa_11,
  fabricante_11, modelo_11, nrochasis_11, nromotor_11, tipo_11, carroceria_11, anofabricacion_11,
  idgeneracion_11, idtipo_embrague_11
`;

/** '' / null → null; número entero positivo → número; otro → error. */
function parseIdOpcional(v: unknown): { ok: true; value: number | null } | { ok: false } {
  if (v === undefined || v === null || v === '') return { ok: true, value: null };
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? { ok: true, value: n } : { ok: false };
}

/** Valida que los IDs de generación / embrague existan en su catálogo. */
async function validarCatalogos(
  idGeneracion: number | null | undefined,
  idEmbrague: number | null | undefined
): Promise<string | null> {
  if (idGeneracion) {
    const r = await pool.query('SELECT 1 FROM tbl_106_generacion_maquina WHERE idgeneracion_106 = $1', [idGeneracion]);
    if (r.rowCount === 0) return 'La generación indicada no existe';
  }
  if (idEmbrague) {
    const r = await pool.query('SELECT 1 FROM tbl_107_tipo_embrague WHERE idtipo_embrague_107 = $1', [idEmbrague]);
    if (r.rowCount === 0) return 'El tipo de embrague indicado no existe';
  }
  return null;
}

/**
 * Catálogos para los combos de la ficha técnica.
 * Devuelve también los inactivos (con su flag) para mostrar el valor guardado de máquinas antiguas.
 */
export const getCatalogosMaquina = async (_req: Request, res: Response): Promise<void> => {
  try {
    const [gen, emb] = await Promise.all([
      pool.query(
        `SELECT idgeneracion_106 AS id, nombre_106 AS nombre, activo_106 AS activo
         FROM tbl_106_generacion_maquina ORDER BY orden_106, nombre_106`
      ),
      pool.query(
        `SELECT idtipo_embrague_107 AS id, nombre_107 AS nombre, activo_107 AS activo
         FROM tbl_107_tipo_embrague ORDER BY orden_107, nombre_107`
      ),
    ]);
    res.json({ success: true, data: { generaciones: gen.rows, tiposEmbrague: emb.rows } });
  } catch (error) {
    console.error('Error al obtener catálogos de máquina:', error);
    res.status(500).json({ success: false, error: 'Error al obtener catálogos' });
  }
};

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
 * PDF del listado de máquinas.
 * Query: ?ids=3,1,7 (orden = orden de la vista previa) &filtros=texto descriptivo.
 * Sin ids → todas las máquinas.
 */
export const getReporteMaquinasPdf = async (req: Request, res: Response): Promise<void> => {
  try {
    const idsRaw = String(req.query.ids || '').trim();
    const ids = idsRaw
      ? idsRaw.split(',').map((s) => Number(s)).filter((n) => Number.isInteger(n) && n > 0)
      : [];
    const filtros = String(req.query.filtros || '').slice(0, 400);

    const result = ids.length > 0
      ? await pool.query<Maquina>(
        `${SELECT_MAQUINA} WHERE m.idmaquina_11 = ANY($1::int[])
         ORDER BY array_position($1::int[], m.idmaquina_11)`,
        [ids]
      )
      : await pool.query<Maquina>(`${SELECT_MAQUINA} ORDER BY m.numinterno_11 ASC`);

    if (result.rows.length === 0) {
      res.status(404).json({ success: false, error: 'No hay máquinas para el reporte' });
      return;
    }

    const printer = new PdfPrinter({
      Roboto: {
        normal: 'Helvetica',
        bold: 'Helvetica-Bold',
        italics: 'Helvetica-Oblique',
        bolditalics: 'Helvetica-BoldOblique',
      },
    });

    const ahora = new Date();
    const fechaGen = `${ahora.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' })} ${ahora.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}`;
    const dash = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v));
    const activas = result.rows.filter((m) => m.estado_11).length;

    const tableBody: any[] = [
      ['Interno', 'PPU', 'Descripción', 'Fabricante', 'Modelo', 'Año', 'Tipo', 'Carrocería', 'Empresa', 'Estado']
        .map((t) => ({ text: t, style: 'tableHeader' })),
    ];
    result.rows.forEach((m, i) => {
      const fillColor = i % 2 === 0 ? '#f9f9f9' : '#ffffff';
      const cell = (text: string, extra: Record<string, unknown> = {}) => ({ text, style: 'tableCell', fillColor, ...extra });
      tableBody.push([
        cell(m.numinterno_11, { bold: true }),
        cell(m.ppu_11, { bold: true }),
        cell(m.descripcion_11),
        cell(dash(m.fabricante_11)),
        cell(dash(m.modelo_11)),
        cell(dash(m.anofabricacion_11), { alignment: 'center' }),
        cell(dash(m.tipo_11)),
        cell(dash(m.carroceria_11)),
        cell(dash(m.nombre_empresa)),
        cell(m.estado_11 ? 'Activa' : 'Inactiva', { color: m.estado_11 ? '#1e7e34' : '#c82333', alignment: 'center' }),
      ]);
    });

    const docDefinition: PdfDocumentDefinition = {
      pageSize: 'A4',
      pageOrientation: 'landscape',
      pageMargins: [30, 60, 30, 40],
      header: { text: 'REPORTE DE MÁQUINAS', style: 'headerTitle', alignment: 'center', margin: [0, 20, 0, 20] },
      footer: (currentPage: number, pageCount: number) => ({
        text: `Página ${currentPage} de ${pageCount}`, style: 'footer', alignment: 'right', margin: [0, 10, 30, 0],
      }),
      content: [
        { text: `Fecha de generación: ${fechaGen}`, style: 'footer', margin: [0, 0, 0, 4] },
        { text: `Filtros: ${filtros || 'Sin filtros'}`, style: 'footer', margin: [0, 0, 0, 4] },
        {
          text: `Total: ${result.rows.length}  ·  Activas: ${activas}  ·  Inactivas: ${result.rows.length - activas}`,
          style: 'footer', bold: true, margin: [0, 0, 0, 12],
        },
        {
          table: { headerRows: 1, widths: [40, 50, '*', 60, 80, 32, 45, 55, 70, 42], body: tableBody },
          layout: {
            hLineWidth: () => 0.5,
            vLineWidth: () => 0.5,
            hLineColor: () => '#cccccc',
            vLineColor: () => '#cccccc',
            paddingLeft: () => 4,
            paddingRight: () => 4,
            paddingTop: () => 3,
            paddingBottom: () => 3,
          },
        },
      ],
      styles: {
        headerTitle: { fontSize: 16, bold: true, color: '#1a1a1a' },
        tableHeader: { bold: true, fontSize: 8, color: '#ffffff', fillColor: '#1f3a5f', alignment: 'center' },
        tableCell: { fontSize: 7.5, color: '#333333' },
        footer: { fontSize: 8, color: '#666666' },
      },
      defaultStyle: { font: 'Roboto', fontSize: 9 },
    };

    const pdfDoc = printer.createPdfKitDocument(docDefinition);
    const stamp = ahora.toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=reporte-maquinas-${stamp}.pdf`);
    pdfDoc.pipe(res);
    pdfDoc.end();
  } catch (error) {
    console.error('Error al generar reporte PDF de máquinas:', error);
    res.status(500).json({
      success: false,
      error: 'Error al generar el reporte PDF',
      message: error instanceof Error ? error.message : 'Error desconocido',
    });
  }
};

const ESTADO_EXPEDIENTE: Record<string, string> = {
  MAQUINA_A_BODEGA: 'Máquina → Bodega',
  BODEGA_A_PROVEEDOR: 'Bodega → Proveedor',
  PROVEEDOR_A_BODEGA: 'Proveedor → Bodega',
  BODEGA_A_MAQUINA: 'Bodega → Máquina',
};

interface ExpedienteFicha {
  idexpediente_86: number;
  folio_86: string | null;
  estado_86: string;
  fecha_recepcion_86: Date | string;
  fecha_instalacion_86: Date | string | null;
  cantidad_86: number | null;
  valor_reparacion_86: string | number | null;
  repuesto_codigo: string | null;
  repuesto_nombre: string | null;
  rol: 'RETIRO' | 'INSTALACION' | 'AMBOS';
}

/** Máquina + expedientes de repuesto donde entregó (retiro) o recibió (instalación) una pieza. */
async function obtenerFichaMaquina(id: number) {
  const maq = await pool.query<Maquina>(`${SELECT_MAQUINA} WHERE m.idmaquina_11 = $1`, [id]);
  if (maq.rowCount === 0) return null;

  const exp = await pool.query<ExpedienteFicha>(
    `SELECT e.idexpediente_86, e.folio_86, e.estado_86, e.fecha_recepcion_86, e.fecha_instalacion_86,
            e.cantidad_86, e.valor_reparacion_86,
            rd.codigo_57 AS repuesto_codigo, rd.nombre_57 AS repuesto_nombre,
            CASE
              WHEN e.idmaquina_86 = $1 AND e.idmaquina_instalacion_86 = $1 THEN 'AMBOS'
              WHEN e.idmaquina_86 = $1 THEN 'RETIRO'
              ELSE 'INSTALACION'
            END AS rol
     FROM tbl_86_expediente_repuesto e
     INNER JOIN tbl_57_repuesto_danado rd ON e.idrepuestodanado_86 = rd.idrepuestodanado_57
     WHERE e.idmaquina_86 = $1 OR e.idmaquina_instalacion_86 = $1
     ORDER BY e.fecha_recepcion_86 DESC, e.idexpediente_86 DESC`,
    [id]
  );

  const rows = exp.rows;
  const resumen = {
    total: rows.length,
    retiros: rows.filter((r) => r.rol !== 'INSTALACION').length,
    instalaciones: rows.filter((r) => r.rol !== 'RETIRO').length,
    enProceso: rows.filter((r) => r.estado_86 !== 'BODEGA_A_MAQUINA').length,
    valorTotal: rows.reduce((acc, r) => acc + (r.valor_reparacion_86 == null ? 0 : Number(r.valor_reparacion_86)), 0),
  };
  return { maquina: maq.rows[0], expedientes: rows, resumen };
}

/** GET /api/maquinas/ficha/:id — datos para la vista previa. */
export const getFichaMaquina = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ success: false, error: 'ID inválido' });
      return;
    }
    const ficha = await obtenerFichaMaquina(id);
    if (!ficha) {
      res.status(404).json({ success: false, error: 'Máquina no encontrada' });
      return;
    }
    res.json({ success: true, data: ficha });
  } catch (error) {
    console.error('Error al obtener ficha de máquina:', error);
    res.status(500).json({ success: false, error: 'Error al obtener la ficha de la máquina' });
  }
};

/** GET /api/maquinas/ficha/:id/pdf — misma ficha en PDF (A4 vertical). */
export const getFichaMaquinaPdf = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ success: false, error: 'ID inválido' });
      return;
    }
    const ficha = await obtenerFichaMaquina(id);
    if (!ficha) {
      res.status(404).json({ success: false, error: 'Máquina no encontrada' });
      return;
    }
    const { maquina: m, expedientes, resumen } = ficha;

    const printer = new PdfPrinter({
      Roboto: {
        normal: 'Helvetica',
        bold: 'Helvetica-Bold',
        italics: 'Helvetica-Oblique',
        bolditalics: 'Helvetica-BoldOblique',
      },
    });

    const txt = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim() || '—';
    // Helvetica estándar (WinAnsi) no tiene la flecha →.
    const estadoTxt = (v: string) => (ESTADO_EXPEDIENTE[v] || v).replace('→', '>');
    const fecha = (v: unknown) => {
      if (v == null || v === '') return '—';
      if (v instanceof Date) {
        const d = String(v.getUTCDate()).padStart(2, '0');
        const mo = String(v.getUTCMonth() + 1).padStart(2, '0');
        return `${d}-${mo}-${v.getUTCFullYear()}`;
      }
      const iso = String(v).slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}` : '—';
    };
    const money = (v: unknown) => {
      if (v == null || v === '') return '—';
      const n = Number(v);
      return Number.isFinite(n) ? `$${Math.round(n).toLocaleString('es-CL')}` : '—';
    };
    const rolTxt = (r: ExpedienteFicha['rol']) => (r === 'AMBOS' ? 'Retiro e instalación' : r === 'RETIRO' ? 'Retiro' : 'Instalación');

    const lineas = {
      hLineWidth: () => 0.5,
      vLineWidth: () => 0,
      hLineColor: () => '#e5e7eb',
      paddingTop: () => 4,
      paddingBottom: () => 4,
    };
    const campos = (pares: Array<[string, string]>) => ({
      table: {
        widths: [120, '*'],
        body: pares.map(([k, v]) => [{ text: k, style: 'label' }, { text: v, style: 'value' }]),
      },
      layout: lineas,
      margin: [0, 0, 0, 12],
    });
    const seccion = (t: string) => ({ text: t.toUpperCase(), style: 'section', margin: [0, 6, 0, 4] });

    const content: unknown[] = [
      {
        columns: [
          {
            stack: [
              { text: 'Número interno', style: 'label' },
              { text: txt(m.numinterno_11), style: 'folio' },
              { text: `PPU ${txt(m.ppu_11)}`, style: 'muted' },
            ],
          },
          {
            stack: [
              { text: 'Estado', style: 'label', alignment: 'right' },
              { text: m.estado_11 ? 'Activa' : 'Inactiva', style: 'estado', alignment: 'right', color: m.estado_11 ? '#1f3a5f' : '#b91c1c' },
              { text: txt(m.nombre_empresa), style: 'muted', alignment: 'right' },
            ],
          },
        ],
        margin: [0, 0, 0, 14],
      },
      seccion('1. Identificación'),
      campos([
        ['Número interno', txt(m.numinterno_11)],
        ['PPU (patente)', txt(m.ppu_11)],
        ['Descripción', txt(m.descripcion_11)],
        ['Empresa', txt(m.nombre_empresa)],
        ['Estado', m.estado_11 ? 'Activa' : 'Inactiva'],
      ]),
      seccion('2. Ficha técnica'),
      campos([
        ['Fabricante', txt(m.fabricante_11)],
        ['Modelo', txt(m.modelo_11)],
        ['Año fabricación', txt(m.anofabricacion_11)],
        ['N° chasis', txt(m.nrochasis_11)],
        ['N° motor', txt(m.nromotor_11)],
        ['Tipo (interior)', txt(m.tipo_11)],
        ['Carrocería', txt(m.carroceria_11)],
        ['Generación', txt(m.generacion_nombre)],
        ['Tipo de embrague', txt(m.tipo_embrague_nombre)],
      ]),
      seccion('3. Historial de repuestos'),
    ];

    if (expedientes.length === 0) {
      content.push({ text: 'Sin expedientes de repuesto registrados para esta máquina.', style: 'muted', margin: [0, 0, 0, 12] });
    } else {
      content.push(
        {
          columns: [
            { stack: [{ text: String(resumen.total), style: 'stat' }, { text: 'Expedientes', style: 'muted' }] },
            { stack: [{ text: String(resumen.retiros), style: 'stat' }, { text: 'Retiros', style: 'muted' }] },
            { stack: [{ text: String(resumen.instalaciones), style: 'stat' }, { text: 'Instalaciones', style: 'muted' }] },
            { stack: [{ text: String(resumen.enProceso), style: 'stat' }, { text: 'En proceso', style: 'muted' }] },
            { stack: [{ text: money(resumen.valorTotal), style: 'stat' }, { text: 'Valor total', style: 'muted' }] },
          ],
          margin: [0, 0, 0, 10],
        },
        {
          table: {
            headerRows: 1,
            widths: [70, '*', 62, 72, 52, 60],
            body: [
              ['Folio', 'Repuesto', 'Movimiento', 'Estado', 'Recepción', 'Valor'].map((h) => ({ text: h, style: 'th' })),
              ...expedientes.map((x) => [
                { text: txt(x.folio_86), style: 'value' },
                { text: txt([x.repuesto_codigo, x.repuesto_nombre].filter(Boolean).join(' — ')), style: 'value' },
                { text: rolTxt(x.rol), style: 'value' },
                { text: estadoTxt(x.estado_86), style: 'value' },
                { text: fecha(x.fecha_recepcion_86), style: 'value' },
                { text: money(x.valor_reparacion_86), style: 'value', alignment: 'right' },
              ]),
            ],
          },
          layout: lineas,
          margin: [0, 0, 0, 12],
        }
      );
    }

    const ahora = new Date().toLocaleString('es-CL', { timeZone: 'America/Santiago' });
    const docDefinition: PdfDocumentDefinition = {
      pageSize: 'A4',
      pageOrientation: 'portrait',
      pageMargins: [40, 70, 40, 50],
      header: {
        columns: [
          { text: 'FICHA DE MÁQUINA', style: 'headerTitle' },
          { text: `Generado: ${ahora}`, style: 'muted', alignment: 'right', margin: [0, 4, 0, 0] },
        ],
        margin: [40, 28, 40, 0],
      },
      footer: (currentPage: number, pageCount: number) => ({
        text: `Mantec ERP · Máquina ${txt(m.numinterno_11)} · Página ${currentPage} de ${pageCount}`,
        style: 'muted',
        alignment: 'center',
        margin: [0, 16, 0, 0],
      }),
      content,
      styles: {
        headerTitle: { fontSize: 13, bold: true, color: '#1f3a5f' },
        folio: { fontSize: 20, bold: true, color: '#1f2937' },
        estado: { fontSize: 12, bold: true },
        section: { fontSize: 9, bold: true, color: '#1f3a5f', characterSpacing: 0.5 },
        label: { fontSize: 8, color: '#6b7280' },
        value: { fontSize: 8.5, color: '#1f2937' },
        th: { fontSize: 8, bold: true, color: '#6b7280' },
        stat: { fontSize: 12, bold: true, color: '#1f2937' },
        muted: { fontSize: 8, color: '#6b7280' },
      },
      defaultStyle: { font: 'Roboto', fontSize: 9 },
    };

    const pdfDoc = printer.createPdfKitDocument(docDefinition);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=ficha-maquina-${txt(m.numinterno_11).replace(/[^\w-]/g, '_')}.pdf`);
    pdfDoc.pipe(res);
    pdfDoc.end();
  } catch (error) {
    console.error('Error al generar ficha PDF de máquina:', error);
    if (!res.headersSent) {
      res.status(500).json({ success: false, error: 'Error al generar la ficha PDF' });
    }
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
      idgeneracion_11,
      idtipo_embrague_11,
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

    const gen = parseIdOpcional(idgeneracion_11);
    const emb = parseIdOpcional(idtipo_embrague_11);
    if (!gen.ok || !emb.ok) {
      res.status(400).json({ success: false, error: 'Generación o tipo de embrague inválido' });
      return;
    }
    const errCatalogo = await validarCatalogos(gen.value, emb.value);
    if (errCatalogo) {
      res.status(400).json({ success: false, error: errCatalogo });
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
        fabricante_11, modelo_11, nrochasis_11, nromotor_11, tipo_11, carroceria_11, anofabricacion_11,
        idgeneracion_11, idtipo_embrague_11
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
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
      gen.value,
      emb.value,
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
      idgeneracion_11,
      idtipo_embrague_11,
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

    const gen = idgeneracion_11 !== undefined ? parseIdOpcional(idgeneracion_11) : null;
    const emb = idtipo_embrague_11 !== undefined ? parseIdOpcional(idtipo_embrague_11) : null;
    if ((gen && !gen.ok) || (emb && !emb.ok)) {
      res.status(400).json({ success: false, error: 'Generación o tipo de embrague inválido' });
      return;
    }
    const genValue = gen && gen.ok ? gen.value : undefined;
    const embValue = emb && emb.ok ? emb.value : undefined;
    const errCatalogo = await validarCatalogos(genValue, embValue);
    if (errCatalogo) {
      res.status(400).json({ success: false, error: errCatalogo });
      return;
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
    if (genValue !== undefined) push('idgeneracion_11', genValue);
    if (embValue !== undefined) push('idtipo_embrague_11', embValue);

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
