/**
 * Auditoría de duplicados en tbl_86_expediente_repuesto.
 *
 * Detecta:
 *  A) Varias instalaciones Bodega→Máquina el mismo día (misma máquina inst. + mismo tipo)
 *  B) Viajes abiertos en paralelo (misma máquina origen + mismo tipo, sin cerrar)
 *  C) Pares “casi idénticos” (mismo valor, fechas, origen) — candidatos a anular
 *
 * Uso (desde backend/):
 *   node scripts/auditar-duplicados-expediente.mjs
 *   node scripts/auditar-duplicados-expediente.mjs --apply   # marca observaciones; NO borra
 *
 * --apply solo agrega prefijo "[DUPLICADO histórico → ver FOLIO]" en observacion_86
 * de los folios perdedores (conserva el de menor idexpediente_86 como canónico).
 * No elimina filas ni historial (trazabilidad / garantía).
 *
 * En Render: exportá DATABASE_URL de producción antes de correr.
 */
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '../.env') });

const apply = process.argv.includes('--apply');
const { Pool } = pg;

function buildPool() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    const local = databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1');
    return new Pool({
      connectionString: databaseUrl,
      ...(local ? {} : { ssl: { rejectUnauthorized: false } }),
    });
  }
  return new Pool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  });
}

function money(v) {
  if (v == null) return '—';
  return `$${Number(v).toLocaleString('es-CL')}`;
}

async function main() {
  console.log(apply ? '=== APPLY (marcar duplicados) ===' : '=== DRY-RUN auditoría expedientes ===');
  const pool = buildPool();
  const client = await pool.connect();
  try {
    const hostHint =
      process.env.DATABASE_URL?.match(/@([^:/]+)/)?.[1] || process.env.DB_HOST || 'local-vars';
    console.log('Host BD:', hostHint);

    const totales = await client.query(`
      SELECT estado_86, COUNT(*)::int AS n
      FROM tbl_86_expediente_repuesto
      GROUP BY estado_86
      ORDER BY estado_86
    `);
    console.log('\nTotales por estado:');
    for (const r of totales.rows) console.log(`  ${r.estado_86}: ${r.n}`);

    // A) Instalaciones duplicadas mismo día
    const dupDia = await client.query(`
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
          rd.codigo_57 AS rep_cod,
          rd.nombre_57 AS rep_nom,
          mi.numinterno_11 AS maq_num,
          mi.ppu_11 AS maq_ppu
        FROM tbl_86_expediente_repuesto e
        JOIN tbl_57_repuesto_danado rd ON rd.idrepuestodanado_57 = e.idrepuestodanado_86
        LEFT JOIN tbl_11_maquina mi
          ON mi.idmaquina_11 = COALESCE(e.idmaquina_instalacion_86, e.idmaquina_86)
        WHERE e.estado_86 = 'BODEGA_A_MAQUINA'
          AND e.fecha_instalacion_86 IS NOT NULL
      )
      SELECT
        fecha_instalacion_86::text AS fecha,
        id_maq_inst,
        maq_num,
        maq_ppu,
        idrepuestodanado_86,
        rep_cod,
        rep_nom,
        COUNT(*)::int AS n,
        json_agg(
          json_build_object(
            'id', idexpediente_86,
            'folio', folio_86,
            'origen', origen_alta_86,
            'valor', valor_reparacion_86,
            'cant', cantidad_86,
            'obs', LEFT(COALESCE(observacion_86, ''), 80)
          )
          ORDER BY idexpediente_86
        ) AS filas
      FROM inst
      GROUP BY
        fecha_instalacion_86, id_maq_inst, maq_num, maq_ppu,
        idrepuestodanado_86, rep_cod, rep_nom
      HAVING COUNT(*) > 1
      ORDER BY fecha_instalacion_86 DESC, n DESC, rep_cod
    `);

    console.log(`\nA) Grupos Bodega→Máquina duplicados (mismo día + máquina + tipo): ${dupDia.rows.length}`);
    let candidatosMarcar = [];
    for (const g of dupDia.rows) {
      const filas = g.filas;
      const keep = filas[0];
      const dups = filas.slice(1);
      const mismosValor = filas.every(
        (f) => String(f.valor ?? '') === String(keep.valor ?? '') && Number(f.cant) === Number(keep.cant)
      );
      console.log(
        `\n  ${g.fecha} | máq ${g.maq_num || '?'} ${g.maq_ppu || ''} | ${g.rep_cod} — ${g.rep_nom} | x${g.n}` +
          (mismosValor ? ' [mismo valor/cant → candidato a marcar]' : ' [valores distintos → revisar a mano]')
      );
      for (const f of filas) {
        const tag = f.id === keep.id ? 'KEEP' : 'DUP?';
        console.log(
          `    [${tag}] ${f.folio} id=${f.id} origen=${f.origen} cant=${f.cant} valor=${money(f.valor)}` +
            (f.obs ? ` obs="${f.obs}"` : '')
        );
      }
      if (mismosValor) {
        for (const d of dups) {
          candidatosMarcar.push({ id: d.id, folio: d.folio, keepFolio: keep.folio });
        }
      }
    }

    // B) Viajes abiertos paralelos
    const abiertos = await client.query(`
      SELECT
        e.idmaquina_86,
        ma.numinterno_11 AS maq_num,
        ma.ppu_11 AS maq_ppu,
        e.idrepuestodanado_86,
        rd.codigo_57 AS rep_cod,
        rd.nombre_57 AS rep_nom,
        COUNT(*)::int AS n,
        json_agg(
          json_build_object(
            'id', e.idexpediente_86,
            'folio', e.folio_86,
            'estado', e.estado_86,
            'origen', e.origen_alta_86,
            'recepcion', e.fecha_recepcion_86
          )
          ORDER BY e.idexpediente_86
        ) AS filas
      FROM tbl_86_expediente_repuesto e
      JOIN tbl_11_maquina ma ON ma.idmaquina_11 = e.idmaquina_86
      JOIN tbl_57_repuesto_danado rd ON rd.idrepuestodanado_57 = e.idrepuestodanado_86
      WHERE e.estado_86 <> 'BODEGA_A_MAQUINA'
      GROUP BY
        e.idmaquina_86, ma.numinterno_11, ma.ppu_11,
        e.idrepuestodanado_86, rd.codigo_57, rd.nombre_57
      HAVING COUNT(*) > 1
      ORDER BY n DESC, rd.codigo_57
    `);

    console.log(`\nB) Grupos con viajes ABIERTOS en paralelo: ${abiertos.rows.length}`);
    for (const g of abiertos.rows) {
      console.log(`\n  máq ${g.maq_num} ${g.maq_ppu || ''} | ${g.rep_cod} — ${g.rep_nom} | x${g.n}`);
      for (const f of g.filas) {
        console.log(
          `    ${f.folio} id=${f.id} estado=${f.estado} origen=${f.origen} recepción=${f.recepcion}`
        );
      }
    }

    // C) Resumen candidatos
    console.log(`\nC) Candidatos a marcar como duplicado histórico (mismo valor): ${candidatosMarcar.length}`);
    for (const c of candidatosMarcar) {
      console.log(`  ${c.folio} → canónico ${c.keepFolio}`);
    }

    if (!apply) {
      console.log('\nSin cambios. Para marcar observaciones de DUP (sin borrar):');
      console.log('  node scripts/auditar-duplicados-expediente.mjs --apply');
      return;
    }

    if (candidatosMarcar.length === 0) {
      console.log('\nNada que marcar.');
      return;
    }

    await client.query('BEGIN');
    let marked = 0;
    for (const c of candidatosMarcar) {
      const pref = `[DUPLICADO histórico → ver ${c.keepFolio}] `;
      const r = await client.query(
        `UPDATE tbl_86_expediente_repuesto
         SET observacion_86 = CASE
           WHEN observacion_86 IS NULL OR btrim(observacion_86) = '' THEN $2
           WHEN observacion_86 LIKE $3 THEN observacion_86
           ELSE $2 || observacion_86
         END,
         actualizado_en = CURRENT_TIMESTAMP
         WHERE idexpediente_86 = $1
         RETURNING folio_86, observacion_86`,
        [c.id, pref, `${pref}%`]
      );
      if (r.rowCount) {
        marked += 1;
        console.log(`  marcado ${r.rows[0].folio_86}`);
      }
    }
    await client.query('COMMIT');
    console.log(`\nMarcados: ${marked}/${candidatosMarcar.length}`);
    console.log('No se borró ningún folio ni historial.');
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* ignore */
    }
    console.error('Error:', err.message || err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

main();
