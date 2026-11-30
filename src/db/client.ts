import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

export function createDb(url: string) {
  const pool = new Pool({ connectionString: url });
  return { db: drizzle(pool, { schema }), pool };
}

// Importing never fails: without DATABASE_URL the pool refuses its first connection with a clear
// error (so `next build` and modules that only import types still work).
function fromEnv() {
  const url = process.env.DATABASE_URL;
  if (url) return createDb(url);
  const pool = new Pool();
  const unset = () => new Error('DATABASE_URL is not set (copy .env.example to .env).');
  pool.connect = ((callback?: (err: Error) => void) => {
    if (callback) return void callback(unset());
    return Promise.reject(unset());
  }) as Pool['connect'];
  return { db: drizzle(pool, { schema }), pool };
}

export const { db, pool } = fromEnv();
