import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetTestDb, testDb } from '@/db/testing';
import { items, users } from '@/db/schema';
import { saveProfile } from '@/reader/profile';
import { viewItem } from '@/reader/service';
import { stubOutput } from '@/translate/stubModel';
import { translateItem } from '@/translate/translate';
import { ingestSource } from './ingest';
import { activePairs, itemsToTranslate } from './plan';
import { runPass } from './run';
import type { Source } from './sources';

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

describe('a new reader gets translations', () => {
  beforeEach(resetTestDb);
  afterAll(() => pool.end());

  it('saveProfile -> ingest -> pass -> viewItem shows foreign words', async () => {
    await db.insert(users).values({ id: 'u1' });
    await saveProfile('u1', { homeLang: 'en', targetLang: 'de', sourceIds: [source.id] }, db, [source]);
    const now = new Date();
    const call = vi.fn(async (a: { headline: string; body: string }) => stubOutput(a));

    await runPass(
      {
        sources: [source],
        ingest: (s) => ingestSource(s, async () => xml, db),
        pairs: (n) => activePairs(n, db),
        pending: (s, t, n) => itemsToTranslate(s, t, n, db),
        translate: (id, t) => translateItem(id, t, call, db, now),
        log: () => {},
      },
      now,
    );

    expect(call).toHaveBeenCalled();
    const [item] = await db.select().from(items);
    const view = await viewItem('u1', item.id, now.toISOString().slice(0, 10), db, () => source);
    const foreign = view.sentences.flatMap((s) => s.segments.filter((g) => g.kind === 'word'));
    expect(foreign.length).toBeGreaterThan(0);
  });
});
