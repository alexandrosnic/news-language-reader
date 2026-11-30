import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { sent } from '@/core/fixtures';
import { wordKey } from '@/core/types';
import type { Segment } from '@/core/types';
import { resetTestDb, testDb } from '@/db/testing';
import { items, profiles, readerItems, translations, userSources, users, wordStates } from '@/db/schema';
import type { Source } from '@/feeds/sources';
import { countKnown, getFeed, ItemNotFound, NoProfile, recordVerdict, viewItem, WordNotOffered } from './service';

const { db, pool } = testDb();
const T = '2026-12-01';
const userId = 'u1';
const source = (id: string, over: Partial<Source> = {}): Source => ({
  id,
  name: `Name ${id}`,
  homeLang: 'en',
  feedUrl: '',
  licence: '',
  licenceUrl: '',
  attribution: `Attr ${id}`,
  fullText: false,
  approved: true,
  ...over,
});
// The real source list has no approved source, so tests resolve 'src' (seedItem's source) themselves.
const lookup = (id: string): Source | undefined => (id === 'src' ? source('src') : undefined);

async function seedUser(id = userId, targetLang = 'de') {
  await db.insert(users).values({ id });
  await db.insert(profiles).values({ userId: id, homeLang: 'en', targetLang });
  await db.insert(userSources).values({ userId: id, sourceId: 'src' }); // the source seedItem uses
}

// An item with `n` sentences, each with one candidate; words are distinct per `tag`.
async function seedItem(tag: string, n = 5, opts: { status?: 'ok' | 'failed' | null; lang?: string } = {}) {
  const sentences = Array.from({ length: n }, (_, j) => {
    const w = `wa${tag}b${j}`;
    return sent(`The ${w} here.`, [[w, `z${tag}${j}`, 100 + j]], { part: j === 0 ? 'headline' : 'body' });
  });
  const [item] = await db
    .insert(items)
    .values({
      sourceId: 'src',
      url: `https://example.com/${tag}`,
      headline: `Headline ${tag}`,
      body: `Body ${tag}`,
      textHash: `h-${tag}`,
      publishedAt: new Date(`2026-11-${10 + (Number(tag) || 0)}T00:00:00Z`),
    })
    .returning();
  const status = opts.status === undefined ? 'ok' : opts.status;
  if (status) {
    await db.insert(translations).values({
      itemId: item.id,
      targetLang: opts.lang ?? 'de',
      status,
      textHash: `h-${tag}`,
      record: status === 'ok' ? { sentences } : null,
    });
  }
  return item.id;
}

const states = (id = userId, lang = 'de') =>
  db.select().from(wordStates).where(and(eq(wordStates.userId, id), eq(wordStates.targetLang, lang)));
const pooledOfferedCount = async (id: string) =>
  (await states(id)).filter((s) => s.status === 'offered' && s.pooled).length;
const words = (view: { sentences: { segments: Segment[] }[] }) =>
  view.sentences.flatMap((s) => s.segments.filter((g) => g.kind === 'word'));

describe('reader service', () => {
  beforeEach(resetTestDb);
  afterAll(() => pool.end());

  it('first view offers new words and stores the choice', async () => {
    await seedUser();
    const id = await seedItem('1');
    const view = await viewItem(userId, id, T, db, lookup);
    const [ri] = await db.select().from(readerItems);
    expect(ri.offers).toHaveLength(5);
    const offered = (await states()).filter((s) => s.status === 'offered');
    expect(offered.map((s) => s.wordKey).sort()).toEqual([...ri.offers].sort());
    expect(offered.every((s) => s.pooled)).toBe(true);
    expect(words(view)).toHaveLength(5);
    const [p] = await db.select().from(profiles);
    expect(p.lastActiveAt).not.toBeNull();
  });

  it('second view returns the same view and adds no rows', async () => {
    await seedUser();
    const id = await seedItem('1');
    const a = await viewItem(userId, id, T, db, lookup);
    const b = await viewItem(userId, id, T, db, lookup);
    expect(b).toEqual(a);
    expect(await states()).toHaveLength(5);
    expect(await db.select().from(readerItems)).toHaveLength(1);
  });

  it('verdict moves offered to learning; word stays foreign on next view', async () => {
    await seedUser();
    const id = await seedItem('1');
    await viewItem(userId, id, T, db, lookup);
    const w = { lemma: 'z10', meaning: 'wa1b0' };
    const s = await recordVerdict(userId, w, 'more', T, db);
    expect(s).toMatchObject({ status: 'learning', lastVerdict: 'more', pooled: true });
    const view = await viewItem(userId, id, T, db, lookup);
    expect(words(view).map((g) => g.kind === 'word' && g.key)).toContain(wordKey(w));
    const [row] = (await states()).filter((r) => r.wordKey === wordKey(w));
    expect(row.status).toBe('learning');
  });

  it('pool limit holds across items', async () => {
    await seedUser();
    const ids = [];
    for (let i = 1; i <= 6; i++) ids.push(await seedItem(String(i)));
    const views = [];
    for (const id of ids) views.push(await viewItem(userId, id, T, db, lookup));
    expect(await pooledOfferedCount(userId)).toBe(20);
    expect(words(views[4])).toHaveLength(0);
    expect(words(views[5])).toHaveLength(0);
  });

  it('judging words frees the pool', async () => {
    await seedUser();
    const ids = [];
    for (let i = 1; i <= 6; i++) ids.push(await seedItem(String(i)));
    for (const id of ids.slice(0, 5)) await viewItem(userId, id, T, db, lookup);
    for (const j of [0, 1, 2]) await recordVerdict(userId, { lemma: `z1${j}`, meaning: `wa1b${j}` }, 'got', T, db);
    const view = await viewItem(userId, ids[5], T, db, lookup);
    expect(words(view)).toHaveLength(3);
    expect(await pooledOfferedCount(userId)).toBe(20);
  });

  it('concurrent views never exceed the pool', async () => {
    await seedUser();
    const itemIds = [];
    for (let i = 1; i <= 8; i++) itemIds.push(await seedItem(String(i)));
    await Promise.all(itemIds.map((id) => viewItem(userId, id, T, db, lookup)));
    expect(await pooledOfferedCount(userId)).toBe(20);
  });

  it('no translation -> plain English, nothing written', async () => {
    await seedUser();
    const id = await seedItem('1', 5, { status: null });
    const view = await viewItem(userId, id, T, db, lookup);
    expect(view.sentences.map((s) => s.original)).toEqual(['Headline 1', 'Body 1']);
    expect(words(view)).toHaveLength(0);
    expect(await states()).toHaveLength(0);
    expect(await db.select().from(readerItems)).toHaveLength(0);
  });

  it('failed translation -> plain English', async () => {
    await seedUser();
    const id = await seedItem('1', 5, { status: 'failed' });
    const view = await viewItem(userId, id, T, db, lookup);
    expect(view.sentences.map((s) => s.original)).toEqual(['Headline 1', 'Body 1']);
    expect(await states()).toHaveLength(0);
  });

  it('text changed and retranslated since first view -> choice is recomputed without error', async () => {
    await seedUser();
    const id = await seedItem('1');
    await viewItem(userId, id, T, db, lookup);
    await db.update(items).set({ textHash: 'changed' }).where(eq(items.id, id));
    await db.update(translations).set({ textHash: 'changed' }).where(eq(translations.itemId, id));
    await expect(viewItem(userId, id, T, db, lookup)).resolves.toBeDefined();
    const [ri] = await db.select().from(readerItems);
    expect(ri.textHash).toBe('changed');
  });

  it('item text edited after its translation -> the current text is shown plain, nothing written', async () => {
    await seedUser();
    const id = await seedItem('1');
    await db
      .update(items)
      .set({ headline: 'New headline', body: 'New body.', textHash: 'edited' })
      .where(eq(items.id, id));
    const view = await viewItem(userId, id, T, db, lookup);
    expect(view.sentences.map((s) => s.original)).toEqual(['New headline', 'New body.']);
    expect(words(view)).toHaveLength(0);
    expect(await states()).toHaveLength(0);
    expect(await db.select().from(readerItems)).toHaveLength(0);
  });

  it('viewItem marks the reader active even when the item has no translation', async () => {
    await seedUser();
    const id = await seedItem('1', 5, { status: null });
    await viewItem(userId, id, T, db, lookup);
    const [p] = await db.select().from(profiles);
    expect(p.lastActiveAt).not.toBeNull();
  });

  it('getFeed marks the reader active', async () => {
    await seedUser();
    await getFeed(userId, undefined, 20, db, () => undefined);
    const [p] = await db.select().from(profiles);
    expect(p.lastActiveAt).not.toBeNull();
  });

  it('word states are per target language', async () => {
    await seedUser();
    const de = await seedItem('1');
    const es = await seedItem('2', 5, { lang: 'es' });
    await viewItem(userId, de, T, db, lookup);
    const before = await states(userId, 'de');
    await db.update(profiles).set({ targetLang: 'es' }).where(eq(profiles.userId, userId));
    await viewItem(userId, es, T, db, lookup);
    await db.update(profiles).set({ targetLang: 'de' }).where(eq(profiles.userId, userId));
    expect(await states(userId, 'de')).toEqual(before);
    expect(await states(userId, 'es')).toHaveLength(5);
  });

  it('viewItem throws ItemNotFound for an unknown item and writes nothing', async () => {
    await seedUser();
    await expect(viewItem(userId, '3f1e2d4c-0000-4000-8000-000000000001', T, db, lookup)).rejects.toBeInstanceOf(ItemNotFound);
    expect(await db.select().from(readerItems)).toHaveLength(0);
    expect(await states()).toHaveLength(0);
  });

  it('viewItem throws ItemNotFound for a source the reader has not chosen and writes nothing', async () => {
    await seedUser();
    const id = await seedItem('1');
    await db.update(items).set({ sourceId: 'other-source' });
    await expect(viewItem(userId, id, T, db, lookup)).rejects.toBeInstanceOf(ItemNotFound);
    expect(await db.select().from(readerItems)).toHaveLength(0);
    expect(await states()).toHaveLength(0);
  });

  it('getFeed returns only the sources the reader chose, newest first, paged by cursor', async () => {
    await seedUser();
    const src = (id: string): Source => ({
      id,
      name: `Name ${id}`,
      homeLang: 'en',
      feedUrl: '',
      licence: `Licence ${id}`,
      licenceUrl: `https://licence.example/${id}`,
      attribution: `Attr ${id}`,
      fullText: false,
      approved: true,
    });
    const lookup = (id: string) => (id === 'a' || id === 'b' ? src(id) : undefined);
    await db.insert(userSources).values([
      { userId, sourceId: 'a' },
      { userId, sourceId: 'b' },
    ]);
    const mk = (sourceId: string, day: number) =>
      db.insert(items).values({
        sourceId,
        url: `https://x/${sourceId}${day}`,
        headline: 'h',
        body: 'b',
        textHash: 'x',
        publishedAt: new Date(Date.UTC(2026, 10, day)),
      });
    await mk('a', 1);
    await mk('b', 3);
    await mk('a', 5);
    await mk('c', 4); // not chosen
    await db.update(items).set({ author: 'Ann Author' }).where(eq(items.url, 'https://x/a5'));
    const all = await getFeed(userId, undefined, 20, db, lookup);
    expect(all.map((e) => e.url)).toEqual(['https://x/a5', 'https://x/b3', 'https://x/a1']);
    expect(all[0]).toMatchObject({
      sourceName: 'Name a',
      attribution: 'Attr a',
      licence: 'Licence a',
      licenceUrl: 'https://licence.example/a',
      author: 'Ann Author',
    });
    expect(all[1].author).toBeNull();
    const page = await getFeed(userId, all[0].cursor, 1, db, lookup);
    expect(page.map((e) => e.url)).toEqual(['https://x/b3']);
  });

  it('getFeed pages items that share a timestamp without skipping or repeating any', async () => {
    await seedUser();
    const lookup = (id: string): Source | undefined =>
      id === 'a'
        ? { id, name: 'A', homeLang: 'en', feedUrl: '', licence: '', licenceUrl: '', attribution: 'A', fullText: false, approved: true }
        : undefined;
    await db.insert(userSources).values({ userId, sourceId: 'a' });
    const same = new Date(Date.UTC(2026, 10, 5));
    for (let i = 0; i < 5; i++) {
      await db.insert(items).values({ sourceId: 'a', url: `https://x/same${i}`, headline: 'h', body: 'b', textHash: 'x', publishedAt: same });
    }
    await db.insert(items).values({ sourceId: 'a', url: 'https://x/older', headline: 'h', body: 'b', textHash: 'x', publishedAt: new Date(Date.UTC(2026, 10, 4)) });
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let guard = 0; guard < 10; guard++) {
      const page = await getFeed(userId, cursor, 2, db, lookup);
      if (page.length === 0) break;
      seen.push(...page.map((e) => e.url));
      cursor = page[page.length - 1].cursor;
    }
    expect(seen).toHaveLength(6);
    expect(new Set(seen).size).toBe(6);
    expect(seen[5]).toBe('https://x/older');
  });

  it('getFeed leaves out a chosen source whose approval was withdrawn, or that is unknown', async () => {
    await seedUser();
    await db.insert(userSources).values([
      { userId, sourceId: 'withdrawn' },
      { userId, sourceId: 'gone' },
    ]);
    for (const sourceId of ['src', 'withdrawn', 'gone']) {
      await db.insert(items).values({ sourceId, url: `https://x/${sourceId}`, headline: 'h', body: 'b', textHash: 'x', publishedAt: new Date() });
    }
    const look = (id: string) => (id === 'src' ? source('src') : id === 'withdrawn' ? source(id, { approved: false }) : undefined);
    expect((await getFeed(userId, undefined, 20, db, look)).map((e) => e.url)).toEqual(['https://x/src']);
  });

  it('viewItem: an item of a withdrawn or unknown source is not found and nothing is written', async () => {
    await seedUser();
    const id = await seedItem('1');
    await expect(viewItem(userId, id, T, db, (s) => source(s, { approved: false }))).rejects.toBeInstanceOf(ItemNotFound);
    await expect(viewItem(userId, id, T, db, () => undefined)).rejects.toBeInstanceOf(ItemNotFound);
    expect(await db.select().from(readerItems)).toHaveLength(0);
    expect(await states()).toHaveLength(0);
  });

  it('recordVerdict refuses a word the reader was never offered and writes nothing', async () => {
    await seedUser();
    await expect(recordVerdict(userId, { lemma: 'Nie', meaning: 'never' }, 'got', T, db)).rejects.toBeInstanceOf(WordNotOffered);
    expect(await states()).toHaveLength(0);
  });

  it('recordVerdict without a profile throws NoProfile', async () => {
    await db.insert(users).values({ id: 'nobody' });
    await expect(recordVerdict('nobody', { lemma: 'a', meaning: 'b' }, 'got', T, db)).rejects.toBeInstanceOf(NoProfile);
  });

  it('getFeed rejects a malformed cursor', async () => {
    await seedUser();
    await expect(getFeed(userId, 'not-a-cursor', 20, db)).rejects.toThrow(/cursor/i);
  });

  it('countKnown counts confirmed words only', async () => {
    await seedUser();
    const id = await seedItem('1');
    await viewItem(userId, id, T, db, lookup);
    await recordVerdict(userId, { lemma: 'z10', meaning: 'wa1b0' }, 'got', T, db); // confirmed
    await recordVerdict(userId, { lemma: 'z11', meaning: 'wa1b1' }, 'more', T, db); // not
    expect(await countKnown(userId, db)).toBe(1);
  });
});
