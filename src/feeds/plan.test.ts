import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { FAILED_RETRY_HOURS, ITEMS_PER_SOURCE_PER_DAY } from '@/config/tuning';
import { items, profiles, translationAttempts, translations, userSources, users } from '@/db/schema';
import { resetTestDb, testDb } from '@/db/testing';
import { eq } from 'drizzle-orm';
import { ingestSource } from './ingest';
import { activePairs, itemsToTranslate } from './plan';

const { db, pool } = testDb();
const now = new Date('2026-12-01T12:00:00Z');
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600_000);
const daysAgo = (d: number) => hoursAgo(d * 24);

async function seedReader(id: string, targetLang: string, lastActiveAt: Date | null, sourceIds: string[]) {
  await db.insert(users).values({ id });
  await db.insert(profiles).values({ userId: id, homeLang: 'en', targetLang, lastActiveAt });
  for (const sourceId of sourceIds) await db.insert(userSources).values({ userId: id, sourceId });
}

// Published `minutesAgo` minutes before now, so a larger value is older. fetchedAt is left to the database.
async function seedItem(tag: string, minutesAgo = 10, hash = `h-${tag}`, sourceId = 's1') {
  const [item] = await db
    .insert(items)
    .values({
      sourceId,
      url: `https://example.com/${tag}`,
      headline: `H ${tag}`,
      body: `B ${tag}`,
      textHash: hash,
      publishedAt: new Date(now.getTime() - minutesAgo * 60_000),
    })
    .returning();
  return item.id;
}

async function seedTranslation(
  itemId: string,
  hash: string,
  opts: { status?: 'ok' | 'failed'; createdAt?: Date; lang?: string } = {},
) {
  await db.insert(translations).values({
    itemId,
    targetLang: opts.lang ?? 'de',
    status: opts.status ?? 'ok',
    textHash: hash,
    record: null,
    createdAt: opts.createdAt ?? hoursAgo(1),
  });
}

// `n` logged model calls for (sourceId, lang) at `at`. The item id is arbitrary: the log has no foreign key.
async function seedAttempts(n: number, at: Date, lang = 'de', sourceId = 's1') {
  await db.insert(translationAttempts).values(
    Array.from({ length: n }, () => ({
      itemId: '3f1e2d4c-0000-4000-8000-000000000001',
      targetLang: lang,
      sourceId,
      attemptedAt: at,
      outcome: 'ok' as const,
    })),
  );
}

beforeEach(resetTestDb);
afterAll(() => pool.end());

describe('activePairs', () => {
  it('pairs come only from readers active in the last 14 days', async () => {
    await seedReader('a', 'de', daysAgo(1), ['s1']);
    await seedReader('b', 'fr', daysAgo(20), ['s1']);
    await seedReader('c', 'es', null, ['s1']);
    expect(await activePairs(now, db)).toEqual([{ sourceId: 's1', targetLang: 'de' }]);
  });

  it('pair is listed once however many readers share it', async () => {
    await seedReader('a', 'de', daysAgo(1), ['s1', 's2']);
    await seedReader('b', 'de', daysAgo(2), ['s1']);
    const pairs = await activePairs(now, db);
    expect(pairs).toHaveLength(2);
    expect(pairs).toContainEqual({ sourceId: 's1', targetLang: 'de' });
    expect(pairs).toContainEqual({ sourceId: 's2', targetLang: 'de' });
  });
});

describe('itemsToTranslate', () => {
  it('already translated items are excluded; changed items are included', async () => {
    const fresh = await seedItem('fresh', 5);
    const changed = await seedItem('changed', 6, 'new-hash');
    const none = await seedItem('none', 7);
    const otherLang = await seedItem('other', 8);
    await seedTranslation(fresh, 'h-fresh');
    await seedTranslation(changed, 'old-hash');
    await seedTranslation(otherLang, 'h-other', { lang: 'fr' });
    expect(await itemsToTranslate('s1', 'de', now, db)).toEqual([changed, none, otherLang]);
  });

  it('failed rows are excluded while young and included once FAILED_RETRY_HOURS old', async () => {
    const young = await seedItem('young', 5);
    const old = await seedItem('old', 6);
    await seedTranslation(young, 'h-young', { status: 'failed', createdAt: hoursAgo(FAILED_RETRY_HOURS - 1) });
    await seedTranslation(old, 'h-old', { status: 'failed', createdAt: hoursAgo(FAILED_RETRY_HOURS) });
    expect(await itemsToTranslate('s1', 'de', now, db)).toEqual([old]);
  });

  it('items of this source however long ago they were fetched, newest published first', async () => {
    const stale = await seedItem('stale', 25 * 60);
    const recent = await seedItem('recent', 60);
    await db.update(items).set({ fetchedAt: daysAgo(10) }).where(eq(items.id, stale));
    await seedItem('elsewhere', 5, 'h-x', 's2');
    expect(await itemsToTranslate('s1', 'de', now, db)).toEqual([recent, stale]);
  });

  it('a 40-entry feed ingested in one batch: the 30 newest by publication date', async () => {
    const entries = Array.from({ length: 40 }, (_, i) => {
      const published = new Date(now.getTime() - (i + 1) * 3600_000).toUTCString();
      return `<item><title>Story ${i}</title><link>https://example.com/s/${i}</link><description>Body ${i}.</description><pubDate>${published}</pubDate></item>`;
    });
    const xml = `<?xml version="1.0"?><rss version="2.0"><channel><title>t</title>${entries.join('')}</channel></rss>`;
    const source = { id: 's1', name: 's1', homeLang: 'en', feedUrl: 'https://example.com/f', licence: '', licenceUrl: '', attribution: '', fullText: false, approved: true };
    await ingestSource(source, async () => xml, db);
    const ids = await itemsToTranslate('s1', 'de', now, db);
    const rows = await db.select().from(items);
    const urlOf = new Map(rows.map((r) => [r.id, r.url]));
    expect(ITEMS_PER_SOURCE_PER_DAY).toBe(30);
    expect(ids.map((id) => urlOf.get(id))).toEqual(Array.from({ length: 30 }, (_, i) => `https://example.com/s/${i}`));
  });

  it('daily cap: 28 model calls in the last 24h + 10 pending -> 2 ids, newest first', async () => {
    await seedAttempts(ITEMS_PER_SOURCE_PER_DAY - 2, hoursAgo(2));
    const pending: string[] = [];
    for (let i = 0; i < 10; i++) pending.push(await seedItem(`p${i}`, 10 + i));
    expect(await itemsToTranslate('s1', 'de', now, db)).toEqual(pending.slice(0, 2));
  });

  it('calls older than 24 hours, or for another pair, do not count against the cap', async () => {
    await seedAttempts(ITEMS_PER_SOURCE_PER_DAY, hoursAgo(25));
    await seedAttempts(ITEMS_PER_SOURCE_PER_DAY, hoursAgo(1), 'fr');
    await seedAttempts(ITEMS_PER_SOURCE_PER_DAY, hoursAgo(1), 'de', 's2');
    const p = await seedItem('p', 5);
    expect(await itemsToTranslate('s1', 'de', now, db)).toEqual([p]);
  });

  it('returns nothing once the cap is reached, however many translation rows exist', async () => {
    await seedAttempts(ITEMS_PER_SOURCE_PER_DAY, hoursAgo(1));
    await seedItem('p', 5);
    expect(await itemsToTranslate('s1', 'de', now, db)).toEqual([]);
  });
});
