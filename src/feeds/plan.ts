import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { ACTIVE_READER_DAYS, FAILED_RETRY_HOURS, ITEMS_PER_SOURCE_PER_DAY } from '@/config/tuning';
import type { Lang } from '@/core/types';
import { db as defaultDb } from '@/db/client';
import { items, profiles, translations, userSources } from '@/db/schema';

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

// Items of this source that translateItem would not treat as fresh (no row, different textHash,
// or a failed row at least FAILED_RETRY_HOURS old), newest published first, however long ago they
// were fetched (a newly active reader of a slow source still gets its latest items), capped so
// rows created in the last 24h (any status: each was a model call) plus the result stay within
// ITEMS_PER_SOURCE_PER_DAY.
export async function itemsToTranslate(
  sourceId: string,
  targetLang: Lang,
  now: Date,
  database: typeof defaultDb = defaultDb,
): Promise<string[]> {
  const dayAgo = new Date(now.getTime() - DAY_MS);
  const retryBefore = new Date(now.getTime() - FAILED_RETRY_HOURS * 3600_000);

  const [{ n }] = await database
    .select({ n: sql<number>`count(*)::int` })
    .from(translations)
    .innerJoin(items, eq(items.id, translations.itemId))
    .where(
      and(
        eq(items.sourceId, sourceId),
        eq(translations.targetLang, targetLang),
        gte(translations.createdAt, dayAgo),
      ),
    );
  const room = ITEMS_PER_SOURCE_PER_DAY - n;
  if (room <= 0) return [];

  const rows = await database
    .select({ id: items.id })
    .from(items)
    .leftJoin(
      translations,
      and(eq(translations.itemId, items.id), eq(translations.targetLang, targetLang)),
    )
    .where(
      and(
        eq(items.sourceId, sourceId),
        sql`(${translations.itemId} is null
          or ${translations.textHash} <> ${items.textHash}
          or (${translations.status} = 'failed' and ${translations.createdAt} <= ${retryBefore}))`,
      ),
    )
    .orderBy(desc(items.publishedAt), desc(items.id))
    .limit(room);
  return rows.map((r) => r.id);
}
