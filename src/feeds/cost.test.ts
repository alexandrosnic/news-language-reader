import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { ITEMS_PER_SOURCE_PER_DAY } from '@/config/tuning';
import { textHash } from '@/feeds/clean';
import { items, translationAttempts } from '@/db/schema';
import { resetTestDb, testDb } from '@/db/testing';
import { stubOutput } from '@/translate/stubModel';
import { translateItem, type ModelCall } from '@/translate/translate';
import { itemsToTranslate } from './plan';
import { runExclusive, runPass } from './run';

const { db, pool } = testDb();
const t0 = new Date('2026-12-01T08:00:00Z');
const minutesLater = (m: number) => new Date(t0.getTime() + m * 60_000);

async function seedItems(n: number): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const headline = `Headline number ${i}`;
    const body = `Body text number ${i}.`;
    const [row] = await db
      .insert(items)
      .values({ sourceId: 's1', url: `https://example.com/${i}`, headline, body, textHash: textHash(headline, body), publishedAt: minutesLater(-i) })
      .returning({ id: items.id });
    ids.push(row.id);
  }
  return ids;
}

// One pass for the pair s1/de at `now`, against the test database.
const pass = (call: ModelCall, now: Date, log: (l: string) => void = () => {}) =>
  runPass(
    {
      sources: [],
      pairs: async () => [{ sourceId: 's1', targetLang: 'de' }],
      pending: (s, t, n) => itemsToTranslate(s, t, n, db),
      translate: (id, t) => translateItem(id, t, call, db, now),
      log,
    },
    now,
  );

describe('cost bound', () => {
  beforeEach(resetTestDb);
  afterAll(() => pool.end());

  it('text edited between six passes does not take model calls past the daily cap', async () => {
    const ids = await seedItems(6);
    const call = vi.fn<ModelCall>(async (a) => stubOutput(a));
    for (let p = 0; p < 6; p++) {
      await pass(call, minutesLater(p * 15));
      for (const id of ids) {
        const headline = `Headline edited ${p} of ${id.slice(0, 4)}`;
        const body = `Body text edited ${p}.`;
        await db.update(items).set({ headline, body, textHash: textHash(headline, body) }).where(eq(items.id, id));
      }
    }
    expect(call.mock.calls.length).toBeLessThanOrEqual(ITEMS_PER_SOURCE_PER_DAY);
    expect(await db.select().from(translationAttempts)).toHaveLength(call.mock.calls.length);
  });

  it('two overlapping passes make one set of model calls', async () => {
    await seedItems(3);
    const call = vi.fn<ModelCall>(async (a) => {
      await new Promise((r) => setTimeout(r, 50));
      return stubOutput(a);
    });
    const logs: string[] = [];
    const results = await Promise.all([
      runExclusive(pool, () => pass(call, t0), (l) => logs.push(l)),
      runExclusive(pool, () => pass(call, t0), (l) => logs.push(l)),
    ]);
    expect(call).toHaveBeenCalledTimes(3);
    expect(results).toEqual([false, false]);
    expect(logs.filter((l) => /another pass/i.test(l))).toHaveLength(1);
  });

  it('a throwing model is called at most once per pair per pass, and its attempts count', async () => {
    await seedItems(3);
    const call = vi.fn<ModelCall>().mockRejectedValue(new Error('network down'));
    const failed = await pass(call, t0);
    expect(failed).toBe(true);
    expect(call).toHaveBeenCalledTimes(1);
    const attempts = await db.select().from(translationAttempts);
    expect(attempts).toEqual([
      expect.objectContaining({ sourceId: 's1', targetLang: 'de', outcome: 'error', reason: 'network down' }),
    ]);
  });
});
