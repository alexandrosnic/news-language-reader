import { and, desc, eq, gte } from 'drizzle-orm';
import { ACTIVE_READER_DAYS, ITEMS_PER_SOURCE_PER_DAY } from '@/config/tuning';
import type { Lang } from '@/core/types';
import { db as defaultDb } from '@/db/client';
import { items, profiles, translations, userSources } from '@/db/schema';
import { attemptsInWindow, needsTranslation } from '@/translate/budget';

const DAY_MS = 24 * 3600_000;

// Distinct (source, target language) pairs wanted by readers active within ACTIVE_READER_DAYS.
export async function activePairs(
  now: Date,
  database: typeof defaultDb = defaultDb,
): Promise<{ sourceId: string; targetLang: Lang }[]> {
  const since = new Date(now.getTime() - ACTIVE_READER_DAYS * DAY_MS);
  const rows = await database
    .selectDistinct({ sourceId: userSources.sourceId, targetLang: profiles.targetLang })
    .from(userSources)
    .innerJoin(profiles, eq(profiles.userId, userSources.userId))
    .where(gte(profiles.lastActiveAt, since));
  return rows as { sourceId: string; targetLang: Lang }[];
}

// Items of this source that translateItem would not treat as fresh (needsTranslation), newest
// published first, however long ago they were fetched (a newly active reader of a slow source
// still gets its latest items), at most as many as the pair's model calls left in the window
// (ITEMS_PER_SOURCE_PER_DAY minus logged attempts; see the cost bound in src/config/tuning.ts).
export async function itemsToTranslate(
  sourceId: string,
  targetLang: Lang,
  now: Date,
  database: typeof defaultDb = defaultDb,
): Promise<string[]> {
  const room = ITEMS_PER_SOURCE_PER_DAY - (await attemptsInWindow(sourceId, targetLang, now, database));
  if (room <= 0) return [];

  const rows = await database
    .select({ id: items.id })
    .from(items)
    .leftJoin(
      translations,
      and(eq(translations.itemId, items.id), eq(translations.targetLang, targetLang)),
    )
    .where(and(eq(items.sourceId, sourceId), needsTranslation(now)))
    .orderBy(desc(items.publishedAt), desc(items.id))
    .limit(room);
  return rows.map((r) => r.id);
}
