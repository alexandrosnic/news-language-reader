import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Client, Pool } from 'pg';

// Arbitrary key for the session advisory lock one `npm test` run holds on the test database.
const TEST_RUN_LOCK_KEY = 74_010_002;

// Takes the run lock on its own connection and returns the release (closing the session frees it).
// Fails at once if another run holds it, instead of deadlocking on the shared tables.
export async function lockTestDatabase(url: string): Promise<() => Promise<void>> {
  const client = new Client({ connectionString: url });
  await client.connect();
  const { rows } = await client.query<{ locked: boolean }>('select pg_try_advisory_lock($1) as locked', [TEST_RUN_LOCK_KEY]);
  if (!rows[0].locked) {
    await client.end();
    throw new Error('Another `npm test` run is using the test database. Wait for it to finish, then run again.');
  }
  return () => client.end();
}

// Locks the test database for this run, then applies migrations to it before any test runs.
export default async function setup() {
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error('DATABASE_URL_TEST is not set (copy .env.example to .env).');
  const name = new URL(url).pathname.replace(/^\//, '');
  if (!name.endsWith('_test')) throw new Error(`DATABASE_URL_TEST must name a *_test database, got "${name}".`);
  let release: () => Promise<void>;
  try {
    release = await lockTestDatabase(url);
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('Another `npm test` run')) throw e;
    throw new Error(`Cannot reach the test database (${name}). Is Postgres up? Run: docker compose up -d\n${String(e)}`);
  }
  const pool = new Pool({ connectionString: url });
  try {
    await migrate(drizzle(pool), { migrationsFolder: './drizzle' });
  } catch (e) {
    await release();
    throw new Error(
      `Cannot migrate the test database (${name}). Is Postgres up? Run: docker compose up -d\n${String(e)}`,
    );
  } finally {
    await pool.end();
  }
  return release;
}
