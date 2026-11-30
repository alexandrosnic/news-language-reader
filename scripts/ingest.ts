import 'dotenv/config';
import { pool } from '@/db/client';
import { runExclusive, runPass } from '@/feeds/run';

async function main() {
  let failed = true;
  try {
    failed = await runExclusive(pool, () => runPass());
  } catch (err) {
    console.error('ingest: pass crashed', err);
  } finally {
    await pool.end();
  }
  process.exit(failed ? 1 : 0);
}

void main();
