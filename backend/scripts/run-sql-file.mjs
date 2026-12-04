/**
 * Ejecuta un archivo .sql contra la BD del entorno (local o Render).
 *
 *   node scripts/run-sql-file.mjs ../database/alter_tbl_11_maquina_ficha_tecnica.sql
 */
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '../.env') });

const fileArg = process.argv[2];
if (!fileArg) {
  console.error('Uso: node scripts/run-sql-file.mjs <ruta.sql>');
  process.exit(1);
}

const sqlPath = path.resolve(process.cwd(), fileArg);
const sql = fs.readFileSync(sqlPath, 'utf8');

const databaseUrl = process.env.DATABASE_URL?.trim();
const pool = databaseUrl
  ? new pg.Pool({
      connectionString: databaseUrl,
      ...(databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1')
        ? {}
        : { ssl: { rejectUnauthorized: false } }),
    })
  : new pg.Pool({
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5432', 10),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
    });

const host = databaseUrl?.match(/@([^:/]+)/)?.[1] || process.env.DB_HOST || 'local';
console.log('Host:', host);
console.log('SQL:', sqlPath);
await pool.query(sql);
console.log('OK');
await pool.end();
