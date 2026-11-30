import { sql } from 'drizzle-orm';
import { db as defaultDb } from '@/db/client';
import { items } from '@/db/schema';
import { textHash } from './clean';
import type { Source } from './sources';
import { readFeed } from './read';

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Feed ${url} returned ${res.status}`);
  return res.text();
}

// `database` is injectable so tests can use the test database.
export async function ingestSource(
  source: Source,
  fetchXml: (url: string) => Promise<string> = fetchText,
  database: typeof defaultDb = defaultDb,
): Promise<{ inserted: number; updated: number; skipped: number; errors: number }> {
  const { entries, skipped } = await readFeed(source, await fetchXml(source.feedUrl));
  const counts = { inserted: 0, updated: 0, skipped, errors: 0 };

  for (const { url, headline, body, author, publishedAt } of entries) {
    try {
      const hash = textHash(headline, body);
      // One statement: insert, or update only when the text changed. xmax = 0 marks a fresh insert.
      // An unchanged row returns nothing. Safe under overlapping runs (conflict waits, then re-checks).
      const rows = await database
        .insert(items)
        .values({
          sourceId: source.id,
          url,
          headline,
          body,
          textHash: hash,
          author,
          publishedAt,
        })
        .onConflictDoUpdate({
          target: items.url,
          set: { headline, body, textHash: hash, author },
          setWhere: sql`${items.textHash} <> excluded."textHash"`,
        })
        .returning({ inserted: sql<boolean>`(xmax = 0)` });
      if (rows.length === 0) counts.skipped++;
      else if (rows[0].inserted) counts.inserted++;
      else counts.updated++;
    } catch (err) {
      counts.errors++;
      console.error(`ingest ${source.id}: item failed`, url, err);
    }
  }
  return counts;
}
