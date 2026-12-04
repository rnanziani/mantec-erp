/**
 * Crea (si no existen) y siembra los catálogos semáforo de neumáticos:
 *   - tbl_100_profundidad_neumaticos (mm: Bueno / Regular / Malo)
 *   - tbl_101_presion_neumaticos (PSI: solo Bueno / Malo)
 *
 * Uso (desde backend/):
 *   node scripts/cargar-tbl-100-101-semaforo-neumaticos.mjs
 *
 * Usa DATABASE_URL o DB_* de backend/.env
 */
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '../.env') });

function buildPool() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    return new pg.Pool({
      connectionString: databaseUrl,
      ...(databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1')
        ? {}
        : { ssl: { rejectUnauthorized: false } }),
    });
  }
  return new pg.Pool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  });
}

const files = [
  path.join(__dirname, '../../database/create_tbl_100_profundidad_neumaticos.sql'),
  path.join(__dirname, '../../database/create_tbl_101_presion_neumaticos.sql'),
];

const pool = buildPool();
const client = await pool.connect();

try {
  const hostHint =
    process.env.DATABASE_URL?.match(/@([^:/]+)/)?.[1]
    || process.env.DB_HOST
    || 'local';
  const dbName = process.env.DB_NAME || '(DATABASE_URL)';
  console.log(`Host: ${hostHint}  DB: ${dbName}`);

  for (const sqlPath of files) {
    if (!fs.existsSync(sqlPath)) {
      throw new Error(`No existe: ${sqlPath}`);
    }
    const sql = fs.readFileSync(sqlPath, 'utf8');
    console.log(`Ejecutando: ${path.basename(sqlPath)}`);
    await client.query(sql);
    console.log('  OK');
  }

  const profundidad = await client.query(`
    SELECT id_profundidad_100, color_100, lim_min_100, lim_max_100, estado_100
    FROM tbl_100_profundidad_neumaticos
    ORDER BY id_profundidad_100
  `);
  const presion = await client.query(`
    SELECT id_presion_101, color_101, lim_min_101, lim_max_101, estado_101
    FROM tbl_101_presion_neumaticos
    ORDER BY id_presion_101
  `);

  console.log('\n--- tbl_100 profundidad ---');
  console.table(profundidad.rows);
  console.log('--- tbl_101 presión ---');
  console.table(presion.rows);
  console.log('Carga completa.');
} catch (err) {
  console.error('Error:', err.message);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
