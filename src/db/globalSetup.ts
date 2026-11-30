import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

// Applies migrations to the test database before any test runs.
export default async function setup() {
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error('DATABASE_URL_TEST is not set (copy .env.example to .env).');
  const name = new URL(url).pathname.replace(/^\//, '');
  if (!name.endsWith('_test')) throw new Error(`DATABASE_URL_TEST must name a *_test database, got "${name}".`);
  const pool = new Pool({ connectionString: url });
  try {
    await migrate(drizzle(pool), { migrationsFolder: './drizzle' });
  } catch (e) {
    throw new Error(
      `Cannot migrate the test database (${name}). Is Postgres up? Run: docker compose up -d\n${String(e)}`,
    );
  } finally {
    await pool.end();
  }
}
