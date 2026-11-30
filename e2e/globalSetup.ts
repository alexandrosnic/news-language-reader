import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Client, Pool } from 'pg';

// The end-to-end test has its own database (DATABASE_URL_E2E, name ending in _e2e), so it never
// shares tables with `npm test`. Creates it if missing (an existing Docker volume predates the
// init script) and applies migrations.
export default async function setup() {
  const url = process.env.DATABASE_URL_E2E;
  if (!url) throw new Error('DATABASE_URL_E2E is not set (copy it from .env.example to .env).');
  const name = new URL(url).pathname.replace(/^\//, '');
  if (!/^[a-z0-9_]+_e2e$/.test(name)) throw new Error(`DATABASE_URL_E2E must name a *_e2e database, got "${name}".`);

  const admin = new URL(url);
  admin.pathname = '/postgres';
  const client = new Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    const { rowCount } = await client.query('select 1 from pg_database where datname = $1', [name]);
    if (!rowCount) await client.query(`create database "${name}"`);
  } finally {
    await client.end();
  }

  const pool = new Pool({ connectionString: url });
  try {
    await migrate(drizzle(pool), { migrationsFolder: './drizzle' });
  } finally {
    await pool.end();
  }
}
