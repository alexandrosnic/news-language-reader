import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { resetTestDb, testDb } from './testing';
import { items, profiles, readerItems, translations, users, wordStates } from './schema';
import type { TranslationRecord } from '@/core/types';

const { db, pool } = testDb();

const record: TranslationRecord = {
  sentences: [
    {
      part: 'headline',
      source: 'Der Hund läuft.',
      candidates: [
        {
          start: 4,
          end: 8,
          display: 'dog',
          word: { lemma: 'Hund', meaning: 'dog', pos: 'noun', rank: 1200 },
          confident: true,
        },
      ],
      translation: [
        { text: 'The ', word: null },
        { text: 'dog', word: { lemma: 'Hund', meaning: 'dog', pos: 'noun', rank: 1200 } },
        { text: ' runs.', word: null },
      ],
    },
  ],
};

describe('database schema', () => {
  beforeEach(resetTestDb);
  afterAll(() => pool.end());

  it('round-trips rows and jsonb values', async () => {
    const [user] = await db.insert(users).values({ email: 'a@example.com' }).returning();
    await db.insert(profiles).values({ userId: user.id, homeLang: 'en', targetLang: 'de' });
    const [item] = await db
      .insert(items)
      .values({
        sourceId: 'src',
        url: 'https://example.com/1',
        headline: 'h',
        body: 'b',
        textHash: 'x',
        publishedAt: new Date('2026-01-01T00:00:00Z'),
      })
      .returning();
    await db
      .insert(translations)
      .values({ itemId: item.id, targetLang: 'de', status: 'ok', textHash: 'x', record });
    await db.insert(wordStates).values({
      userId: user.id,
      targetLang: 'de',
      wordKey: 'hund|dog',
      lemma: 'Hund',
      meaning: 'dog',
      status: 'learning',
      step: 1,
      dueOn: '2026-01-05',
      gotItCount: 2,
      lastVerdict: 'got',
      pooled: true,
    });
    await db.insert(readerItems).values({
      userId: user.id,
      itemId: item.id,
      targetLang: 'de',
      offers: ['hund|dog'],
      flipped: [0, 2],
      textHash: 'x',
    });

    const [t] = await db.select().from(translations);
    expect(t.record).toEqual(record);
    const [r] = await db.select().from(readerItems);
    expect(r.offers).toEqual(['hund|dog']);
    expect(r.flipped).toEqual([0, 2]);
    const [w] = await db.select().from(wordStates);
    expect(w).toMatchObject({ dueOn: '2026-01-05', lastVerdict: 'got', pooled: true, step: 1 });
    const [p] = await db.select().from(profiles);
    expect(p).toMatchObject({ homeLang: 'en', targetLang: 'de', lastActiveAt: null });
  });

  it('rejects a second item with the same url', async () => {
    const row = {
      sourceId: 'src',
      url: 'https://example.com/dup',
      headline: 'h',
      body: 'b',
      textHash: 'x',
      publishedAt: new Date(),
    };
    await db.insert(items).values(row);
    await expect(db.insert(items).values(row)).rejects.toThrow();
  });

  it('resetTestDb refuses a non-test database', async () => {
    const saved = process.env.DATABASE_URL_TEST;
    process.env.DATABASE_URL_TEST = 'postgres://nlr:nlr@localhost:5544/nlr';
    try {
      await expect(resetTestDb()).rejects.toThrow(/_test/);
    } finally {
      process.env.DATABASE_URL_TEST = saved;
    }
  });
});
