import { and, eq, gt, sql, type SQL } from 'drizzle-orm';
import { CAP_WINDOW_HOURS, FAILED_RETRY_HOURS } from '@/config/tuning';
import type { Lang } from '@/core/types';
import type { db as defaultDb } from '@/db/client';
import { items, translationAttempts, translations } from '@/db/schema';

type Db = typeof defaultDb;

// The one freshness rule, for a query over `items` left-joined to its `translations` row for the
// target language: true when the item needs a model call (no row, text changed since, or a failed
// row at least FAILED_RETRY_HOURS old). Used by translateItem and by the pass planner.
export function needsTranslation(now: Date): SQL {
  const retryBefore = new Date(now.getTime() - FAILED_RETRY_HOURS * 3600_000);
  return sql`(${translations.itemId} is null
    or ${translations.textHash} <> ${items.textHash}
    or (${translations.status} = 'failed' and ${translations.createdAt} <= ${retryBefore}))`;
}

// Model calls logged for this (source, target language) in the CAP_WINDOW_HOURS before `now`.
export async function attemptsInWindow(sourceId: string, targetLang: Lang, now: Date, database: Db): Promise<number> {
  const since = new Date(now.getTime() - CAP_WINDOW_HOURS * 3600_000);
  const [{ n }] = await database
    .select({ n: sql<number>`count(*)::int` })
    .from(translationAttempts)
    .where(
      and(
        eq(translationAttempts.sourceId, sourceId),
        eq(translationAttempts.targetLang, targetLang),
        gt(translationAttempts.attemptedAt, since),
      ),
    );
  return n;
}

export async function logAttempt(
  database: Db,
  row: {
    itemId: string;
    targetLang: Lang;
    sourceId: string;
    attemptedAt: Date;
    outcome: 'ok' | 'failed' | 'error';
    reason?: string;
  },
): Promise<void> {
  await database.insert(translationAttempts).values({ ...row, reason: row.reason?.slice(0, 200) ?? null });
}
