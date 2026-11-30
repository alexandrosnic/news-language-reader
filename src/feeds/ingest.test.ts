import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { resetTestDb, testDb } from '@/db/testing';
import { items } from '@/db/schema';
import { ingestSource } from './ingest';
import { approvedFor, type Source } from './sources';

const { db, pool } = testDb();
const atom = readFileSync(join(__dirname, 'fixtures/atom.xml'), 'utf8');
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

  it('skips entries whose link is not an absolute http(s) URL', async () => {
    const feed = `<?xml version="1.0"?><rss version="2.0"><channel><title>t</title>
      <item><title>Bad</title><link>javascript:alert(1)</link><description>Body one.</description></item>
      <item><title>Rel</title><link>/relative/path</link><description>Body two.</description></item>
      <item><title>Data</title><link>data:text/html,x</link><description>Body three.</description></item>
      </channel></rss>`;
    expect(await run(feed)).toEqual({ inserted: 0, updated: 0, skipped: 3, errors: 0 });
    expect(await db.select().from(items)).toHaveLength(0);
  });

  it('inserts items, skips ones with empty headline or body', async () => {
    expect(await run(xml)).toEqual({ inserted: 2, updated: 0, skipped: 1, errors: 0 });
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
    expect(await run(xml)).toEqual({ inserted: 0, updated: 0, skipped: 3, errors: 0 });
  });

  it('changed summary updates body and textHash, keeps id', async () => {
    await run(xml);
    const [before] = await db.select().from(items).where(eq(items.url, 'https://example.com/b'));
    const changed = xml.replace('The library opens on Monday.', 'The library opens on Tuesday.');
    expect(await run(changed)).toEqual({ inserted: 0, updated: 1, skipped: 2, errors: 0 });
    const [after] = await db.select().from(items).where(eq(items.url, 'https://example.com/b'));
    expect(after.id).toBe(before.id);
    expect(after.body).toBe('The library opens on Tuesday.');
    expect(after.textHash).not.toBe(before.textHash);
  });

  it('uses an Atom summary as the body when there is no content', async () => {
    expect(await run(atom)).toEqual({ inserted: 2, updated: 0, skipped: 0, errors: 0 });
    const rows = await db.select().from(items).where(eq(items.sourceId, 'test-src'));
    expect(rows.map((r) => r.body).sort()).toEqual(['First summary.', 'Second summary.']);
  });

  it('stores the entry author when the feed names one, else null', async () => {
    const feed = `<?xml version="1.0"?><rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>t</title>
      <item><title>A</title><link>https://example.com/a</link><description>Body.</description><dc:creator>Jane Smith</dc:creator></item>
      <item><title>B</title><link>https://example.com/b</link><description>Body.</description></item></channel></rss>`;
    await run(feed);
    const rows = await db.select().from(items);
    expect(Object.fromEntries(rows.map((r) => [r.url, r.author]))).toEqual({
      'https://example.com/a': 'Jane Smith',
      'https://example.com/b': null,
    });
  });

  it('concurrent runs neither throw nor duplicate rows', async () => {
    const [a, b] = await Promise.all([run(xml), run(xml)]);
    expect(a.errors + b.errors).toBe(0);
    expect(a.inserted + b.inserted).toBe(2);
    expect(await db.select().from(items)).toHaveLength(2);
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
