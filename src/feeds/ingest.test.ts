import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { resetTestDb, testDb } from '@/db/testing';
import { items } from '@/db/schema';
import { ingestSource } from './ingest';
import { approvedFor, type Source } from './sources';

const { db, pool } = testDb();
const xml = readFileSync(join(__dirname, 'fixtures/sample.xml'), 'utf8');
const source: Source = {
  id: 'test-src',
  name: 'Test',
  homeLang: 'en',
  feedUrl: 'https://example.com/feed',
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  attribution: 'Test',
  fullText: false,
  approved: true,
};
const run = (x: string) => ingestSource(source, async () => x, db);

describe('ingestSource', () => {
  beforeEach(resetTestDb);
  afterAll(() => pool.end());

  it('inserts items, skips ones with empty headline or body', async () => {
    expect(await run(xml)).toEqual({ inserted: 2, updated: 0, skipped: 1 });
    const rows = await db.select().from(items);
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.url === 'https://example.com/a')).toMatchObject({
      sourceId: 'test-src',
      headline: 'Fish & chips prices rise',
      body: 'Prices rose again. Shops are worried.',
    });
  });

  it('second run with same feed changes nothing', async () => {
    await run(xml);
    expect(await run(xml)).toEqual({ inserted: 0, updated: 0, skipped: 3 });
  });

  it('changed summary updates body and textHash, keeps id', async () => {
    await run(xml);
    const [before] = await db.select().from(items).where(eq(items.url, 'https://example.com/b'));
    const changed = xml.replace('The library opens on Monday.', 'The library opens on Tuesday.');
    expect(await run(changed)).toEqual({ inserted: 0, updated: 1, skipped: 2 });
    const [after] = await db.select().from(items).where(eq(items.url, 'https://example.com/b'));
    expect(after.id).toBe(before.id);
    expect(after.body).toBe('The library opens on Tuesday.');
    expect(after.textHash).not.toBe(before.textHash);
  });
});

describe('approvedFor', () => {
  it('returns only approved sources of the home language', () => {
    const list: Source[] = [
      source,
      { ...source, id: 'unapproved', approved: false },
      { ...source, id: 'other-lang', homeLang: 'de' },
    ];
    expect(approvedFor(list, 'en').map((s) => s.id)).toEqual(['test-src']);
  });
});
