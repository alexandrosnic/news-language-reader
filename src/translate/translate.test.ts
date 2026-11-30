import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { resetTestDb, testDb } from '@/db/testing';
import { items, translations } from '@/db/schema';
import { textHash } from '@/feeds/clean';
import type { ModelOutputT } from './schema';
import { translateItem } from './translate';

const { db, pool } = testDb();
const headline = 'Bank raises rates';
const body = 'The bank said so.';

const good: ModelOutputT = {
  sentences: [
    { part: 'headline', source: headline, candidates: [], translation: [{ text: 'Bank erhöht Zinsen', lemma: null, meaning: null, pos: null }] },
    {
      part: 'body',
      source: body,
      candidates: [{ sourceText: 'bank', occurrence: 0, lemma: 'Bank', meaning: 'bank', display: 'Bank', pos: 'noun', confident: true }],
      translation: [{ text: 'Die Bank sagte es.', lemma: null, meaning: null, pos: null }],
    },
  ],
};
const bad: ModelOutputT = { sentences: [{ ...good.sentences[0], source: 'Something else' }] };

async function insertItem(): Promise<string> {
  const [row] = await db
    .insert(items)
    .values({ sourceId: 'test-src', url: 'https://example.com/a', headline, body, textHash: textHash(headline, body), publishedAt: new Date() })
    .returning({ id: items.id });
  return row.id;
}
const rowFor = async (id: string) =>
  (await db.select().from(translations).where(eq(translations.itemId, id)))[0];

describe('translateItem', () => {
  beforeEach(resetTestDb);
  afterAll(() => pool.end());

  it('stores ok record', async () => {
    const id = await insertItem();
    const call = vi.fn().mockResolvedValue(good);
    expect(await translateItem(id, 'de', call, db)).toBe('ok');
    expect(call).toHaveBeenCalledWith({ headline, body, home: 'en', target: 'de' });
    const row = await rowFor(id);
    expect(row).toMatchObject({ status: 'ok', targetLang: 'de', textHash: textHash(headline, body) });
    expect(row.record?.sentences[1].candidates[0]).toMatchObject({ start: 4, end: 8 });
  });

  it('does not call the model again for unchanged text', async () => {
    const id = await insertItem();
    const call = vi.fn().mockResolvedValue(good);
    await translateItem(id, 'de', call, db);
    expect(await translateItem(id, 'de', call, db)).toBe('fresh');
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('retranslates when the item text changed', async () => {
    const id = await insertItem();
    const call = vi.fn().mockResolvedValue(good);
    await translateItem(id, 'de', call, db);
    await db.update(items).set({ textHash: 'changed' }).where(eq(items.id, id));
    expect(await translateItem(id, 'de', call, db)).toBe('ok');
    expect(call).toHaveBeenCalledTimes(2);
    expect((await rowFor(id)).textHash).toBe('changed');
  });

  it('retries once after a bad output, then stores ok', async () => {
    const id = await insertItem();
    const call = vi.fn().mockResolvedValueOnce(bad).mockResolvedValueOnce(good);
    expect(await translateItem(id, 'de', call, db)).toBe('ok');
    expect(call).toHaveBeenCalledTimes(2);
  });

  it('two bad outputs store failed with null record', async () => {
    const id = await insertItem();
    const call = vi.fn().mockResolvedValue(bad);
    expect(await translateItem(id, 'de', call, db)).toBe('failed');
    expect(call).toHaveBeenCalledTimes(2);
    expect(await rowFor(id)).toMatchObject({ status: 'failed', record: null });
  });
});
