import Parser from 'rss-parser';
import { sql } from 'drizzle-orm';
import { db as defaultDb } from '@/db/client';
import { items } from '@/db/schema';
import { MAX_FULLTEXT_CHARS, MAX_SUMMARY_CHARS } from '@/config/tuning';
import { cleanText, textHash } from './clean';
import type { Source } from './sources';
import { isHttpUrl } from './url';

const parser = new Parser<unknown, { contentEncoded?: string; summary?: string }>({
  customFields: { item: [['content:encoded', 'contentEncoded'], 'summary'] },
});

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
  const feed = await parser.parseString(await fetchXml(source.feedUrl));
  const maxChars = source.fullText ? MAX_FULLTEXT_CHARS : MAX_SUMMARY_CHARS;
  const counts = { inserted: 0, updated: 0, skipped: 0, errors: 0 };

  for (const entry of feed.items) {
    try {
      const url = entry.link?.trim();
      const headline = cleanText(entry.title ?? '', maxChars);
      const raw = source.fullText
        ? (entry.contentEncoded ?? entry.content ?? entry.summary ?? entry.contentSnippet ?? '')
        : (entry.content ?? entry.summary ?? entry.contentEncoded ?? entry.contentSnippet ?? '');
      const body = cleanText(raw, maxChars);
      if (!url || !isHttpUrl(url) || !headline || !body) {
        counts.skipped++;
        continue;
      }
      const hash = textHash(headline, body);
      const published = new Date(entry.isoDate ?? entry.pubDate ?? Date.now());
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
          publishedAt: Number.isNaN(published.getTime()) ? new Date() : published,
        })
        .onConflictDoUpdate({
          target: items.url,
          set: { headline, body, textHash: hash },
          setWhere: sql`${items.textHash} <> excluded."textHash"`,
        })
        .returning({ inserted: sql<boolean>`(xmax = 0)` });
      if (rows.length === 0) counts.skipped++;
      else if (rows[0].inserted) counts.inserted++;
      else counts.updated++;
    } catch (err) {
      counts.errors++;
      console.error(`ingest ${source.id}: item failed`, entry.link, err);
    }
  }
  return counts;
}
