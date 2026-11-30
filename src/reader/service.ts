import { and, desc, eq, inArray, lt, or, sql } from 'drizzle-orm';
import { applyVerdict, isConfirmed } from '@/core/schedule';
import { plainView, selectForReader } from '@/core/select';
import type { ItemView, StoredChoice, Verdict, WordRef, WordState } from '@/core/types';
import { wordKey } from '@/core/types';
import { db as defaultDb } from '@/db/client';
import { items, profiles, readerItems, translations, userSources, wordStates } from '@/db/schema';
import { getSource, type Source } from '@/feeds/sources';
import { FEED_PAGE_SIZE } from '@/config/tuning';
import { UUID } from './ids';

type Db = typeof defaultDb;

// The item does not exist, or its source is not one the reader chose.
export class ItemNotFound extends Error {
  constructor(itemId: string) {
    super(`viewItem: no item ${itemId} for this reader`);
    this.name = 'ItemNotFound';
  }
}

// The signed-in user has not made a profile yet.
export class NoProfile extends Error {
  constructor(userId: string) {
    super(`no profile for user ${userId}`);
    this.name = 'NoProfile';
  }
}

// A verdict for a word this reader was never shown (no word state for it in this target language).
export class WordNotOffered extends Error {
  constructor() {
    super('recordVerdict: that word was not offered to this reader');
    this.name = 'WordNotOffered';
  }
}

// A source counts only while it is known and approved; a withdrawn approval hides its items.
function usable(lookup: (id: string) => Source | undefined, id: string): Source | undefined {
  const s = lookup(id);
  return s?.approved ? s : undefined;
}

export interface FeedEntry {
  itemId: string;
  sourceName: string;
  attribution: string;
  licence: string;
  licenceUrl: string;
  author: string | null;
  url: string;
  publishedAt: string;
  cursor: string; // pass the last entry's cursor as `before` to get the page after it
}

// Opaque cursor: base64url of "<publishedAt ISO>|<item id>". Entries are ordered by
// (publishedAt, id) descending, so the pair is a total order and ties never skip an item.
function encodeCursor(publishedAt: Date, id: string): string {
  return Buffer.from(`${publishedAt.toISOString()}|${id}`).toString('base64url');
}

export function decodeCursor(cursor: string): { publishedAt: Date; id: string } | null {
  const [iso, id, ...rest] = Buffer.from(cursor, 'base64url').toString().split('|');
  if (rest.length > 0 || !iso || !id || !UUID.test(id)) return null;
  const publishedAt = new Date(iso);
  if (Number.isNaN(publishedAt.getTime()) || publishedAt.toISOString() !== iso) return null;
  return { publishedAt, id };
}

// The reader's chosen sources, newest first. `before` is the `cursor` of the last entry seen.
// `lookup` resolves a source id; tests pass their own because the real list has no approved source.
export async function getFeed(
  userId: string,
  before?: string,
  limit = FEED_PAGE_SIZE,
  database: Db = defaultDb,
  lookup: (id: string) => Source | undefined = getSource,
): Promise<FeedEntry[]> {
  const after = before === undefined ? undefined : decodeCursor(before);
  if (before !== undefined && !after) throw new Error('getFeed: invalid cursor');
  // Loading the feed counts as reading: it keeps the reader's pairs in the translation plan.
  await database.update(profiles).set({ lastActiveAt: sql`now()` }).where(eq(profiles.userId, userId));
  const chosen = await database.select().from(userSources).where(eq(userSources.userId, userId));
  const known = new Map<string, Source>();
  for (const { sourceId } of chosen) {
    const s = usable(lookup, sourceId);
    if (s) known.set(sourceId, s);
  }
  if (known.size === 0) return [];
  const rows = await database
    .select()
    .from(items)
    .where(
      and(
        inArray(items.sourceId, [...known.keys()]),
        after
          ? or(
              lt(items.publishedAt, after.publishedAt),
              and(eq(items.publishedAt, after.publishedAt), lt(items.id, after.id)),
            )
          : undefined,
      ),
    )
    .orderBy(desc(items.publishedAt), desc(items.id))
    .limit(limit);
  return rows.map((r) => ({
    itemId: r.id,
    sourceName: known.get(r.sourceId)!.name,
    attribution: known.get(r.sourceId)!.attribution,
    licence: known.get(r.sourceId)!.licence,
    licenceUrl: known.get(r.sourceId)!.licenceUrl,
    author: r.author,
    url: r.url,
    publishedAt: r.publishedAt.toISOString(),
    cursor: encodeCursor(r.publishedAt, r.id),
  }));
}

function toState(r: typeof wordStates.$inferSelect): WordState {
  return {
    key: r.wordKey,
    lemma: r.lemma,
    meaning: r.meaning,
    status: r.status,
    step: r.step,
    dueOn: r.dueOn,
    gotItCount: r.gotItCount,
    lastVerdict: r.lastVerdict,
    pooled: r.pooled,
  };
}

function toRow(userId: string, targetLang: string, s: WordState): typeof wordStates.$inferInsert {
  return {
    userId,
    targetLang,
    wordKey: s.key,
    lemma: s.lemma,
    meaning: s.meaning,
    status: s.status,
    step: s.step,
    dueOn: s.dueOn,
    gotItCount: s.gotItCount,
    lastVerdict: s.lastVerdict,
    pooled: s.pooled,
  };
}

export async function viewItem(
  userId: string,
  itemId: string,
  today: string,
  database: Db = defaultDb,
  lookup: (id: string) => Source | undefined = getSource,
): Promise<ItemView> {
  return database.transaction(async (tx) => {
    // The row lock serialises one reader's views, so the pool count below cannot go stale.
    const [profile] = await tx.select().from(profiles).where(eq(profiles.userId, userId)).for('update');
    if (!profile) throw new Error(`viewItem: no profile for user ${userId}`);
    // The one write on the plain-view path: the reader is active, so their pairs get translated.
    await tx.update(profiles).set({ lastActiveAt: sql`now()` }).where(eq(profiles.userId, userId));
    const [item] = await tx.select().from(items).where(eq(items.id, itemId));
    if (!item) throw new ItemNotFound(itemId);
    const [chosen] = await tx
      .select()
      .from(userSources)
      .where(and(eq(userSources.userId, userId), eq(userSources.sourceId, item.sourceId)));
    if (!chosen || !usable(lookup, item.sourceId)) throw new ItemNotFound(itemId);
    const lang = profile.targetLang;

    const [tr] = await tx
      .select()
      .from(translations)
      .where(and(eq(translations.itemId, itemId), eq(translations.targetLang, lang)));
    // A record made from older text would be shown against changed text: show the current text plain.
    if (!tr || tr.status === 'failed' || !tr.record || tr.textHash !== item.textHash) {
      return plainView(item.headline, item.body);
    }

    const stateRows = await tx
      .select()
      .from(wordStates)
      .where(and(eq(wordStates.userId, userId), eq(wordStates.targetLang, lang)));
    const states = new Map(stateRows.map((r) => [r.wordKey, toState(r)]));
    const pooledOfferedCount = stateRows.filter((r) => r.status === 'offered' && r.pooled).length;

    const [ri] = await tx
      .select()
      .from(readerItems)
      .where(and(eq(readerItems.userId, userId), eq(readerItems.itemId, itemId), eq(readerItems.targetLang, lang)));
    const stored: StoredChoice | null = ri && ri.textHash === tr.textHash ? { offers: ri.offers, flipped: ri.flipped } : null;

    const result = selectForReader({ record: tr.record, states, stored, pooledOfferedCount, today });

    await tx
      .insert(readerItems)
      .values({ userId, itemId, targetLang: lang, offers: result.store.offers, flipped: result.store.flipped, textHash: tr.textHash })
      .onConflictDoUpdate({
        target: [readerItems.userId, readerItems.itemId, readerItems.targetLang],
        set: { offers: result.store.offers, flipped: result.store.flipped, textHash: tr.textHash },
      });

    const fresh = (words: WordRef[], pooled: boolean) =>
      words.map(
        (w): typeof wordStates.$inferInsert => ({
          userId,
          targetLang: lang,
          wordKey: wordKey(w),
          lemma: w.lemma,
          meaning: w.meaning,
          status: 'offered',
          pooled,
        }),
      );
    const newRows = [...fresh(result.newPooled, true), ...fresh(result.newUnpooled, false)];
    if (newRows.length > 0) await tx.insert(wordStates).values(newRows).onConflictDoNothing();

    return result.view;
  });
}

export async function recordVerdict(
  userId: string,
  word: { lemma: string; meaning: string },
  verdict: Verdict,
  today: string,
  database: Db = defaultDb,
): Promise<WordState> {
  return database.transaction(async (tx) => {
    const [profile] = await tx.select().from(profiles).where(eq(profiles.userId, userId)).for('update');
    if (!profile) throw new NoProfile(userId);
    const lang = profile.targetLang;
    const key = wordKey(word);
    const [row] = await tx
      .select()
      .from(wordStates)
      .where(and(eq(wordStates.userId, userId), eq(wordStates.targetLang, lang), eq(wordStates.wordKey, key)));
    // Only words the reader was shown have a state; anything else would create rows from thin air.
    if (!row) throw new WordNotOffered();
    const next = applyVerdict(toState(row), word, verdict, today);
    const values = toRow(userId, lang, next);
    await tx
      .insert(wordStates)
      .values(values)
      .onConflictDoUpdate({
        target: [wordStates.userId, wordStates.targetLang, wordStates.wordKey],
        set: values,
      });
    return next;
  });
}

export async function countKnown(userId: string, database: Db = defaultDb): Promise<number> {
  const [profile] = await database.select().from(profiles).where(eq(profiles.userId, userId));
  if (!profile) throw new Error(`countKnown: no profile for user ${userId}`);
  const rows = await database
    .select()
    .from(wordStates)
    .where(and(eq(wordStates.userId, userId), eq(wordStates.targetLang, profile.targetLang)));
  return rows.map(toState).filter(isConfirmed).length;
}
