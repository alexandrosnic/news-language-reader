import { sql } from 'drizzle-orm';
import { createDb } from './client';

// Opens its own connection to DATABASE_URL_TEST; never touches DATABASE_URL.
export function testDb() {
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error('DATABASE_URL_TEST is not set');
  return createDb(url);
}

export async function resetTestDb(): Promise<void> {
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error('DATABASE_URL_TEST is not set');
  const name = new URL(url).pathname.replace(/^\//, '');
  if (!name.endsWith('_test')) {
    throw new Error(`resetTestDb refuses to run: database "${name}" does not end in _test`);
  }
  const { db, pool } = createDb(url);
  try {
    await db.execute(sql`
      TRUNCATE "user", "account", "session", "verificationToken", profiles, user_sources,
        items, translations, translation_attempts, word_states, reader_items CASCADE
    `);
  } finally {
    await pool.end();
  }
}
