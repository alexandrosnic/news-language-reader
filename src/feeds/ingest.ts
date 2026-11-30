import Parser from 'rss-parser';
import { eq } from 'drizzle-orm';
import { db as defaultDb } from '@/db/client';
import { items } from '@/db/schema';
import { MAX_FULLTEXT_CHARS, MAX_SUMMARY_CHARS } from '@/config/tuning';
import { cleanText, textHash } from './clean';
import type { Source } from './sources';

const parser = new Parser<unknown, { contentEncoded?: string }>({
  customFields: { item: [['content:encoded', 'contentEncoded']] },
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
): Promise<{ inserted: number; updated: number; skipped: number }> {
  const feed = await parser.parseString(await fetchXml(source.feedUrl));
  const maxChars = source.fullText ? MAX_FULLTEXT_CHARS : MAX_SUMMARY_CHARS;
  const counts = { inserted: 0, updated: 0, skipped: 0 };

  for (const entry of feed.items) {
    const url = entry.link?.trim();
    const headline = cleanText(entry.title ?? '', maxChars);
    const raw = source.fullText
      ? (entry.contentEncoded ?? entry.content ?? '')
      : (entry.content ?? entry.contentEncoded ?? '');
    const body = cleanText(raw, maxChars);
    if (!url || !headline || !body) {
      counts.skipped++;
      continue;
    }
    const hash = textHash(headline, body);
    const [existing] = await database.select().from(items).where(eq(items.url, url));
    if (!existing) {
      const published = new Date(entry.isoDate ?? entry.pubDate ?? Date.now());
      await database.insert(items).values({
        sourceId: source.id,
        url,
        headline,
        body,
        textHash: hash,
        publishedAt: Number.isNaN(published.getTime()) ? new Date() : published,
      });
      counts.inserted++;
    } else if (existing.textHash !== hash) {
      await database.update(items).set({ headline, body, textHash: hash }).where(eq(items.id, existing.id));
      counts.updated++;
    } else {
      counts.skipped++;
    }
  }
  return counts;
}
