import Parser from 'rss-parser';
import { MAX_FULLTEXT_CHARS, MAX_SUMMARY_CHARS } from '@/config/tuning';
import { cleanText } from './clean';
import type { Source } from './sources';
import { isHttpUrl } from './url';

const parser = new Parser<unknown, { contentEncoded?: string; summary?: string }>({
  customFields: { item: [['content:encoded', 'contentEncoded'], 'summary'] },
});

export interface FeedEntry {
  url: string;
  headline: string;
  body: string;
  publishedAt: Date;
}

// Parses a feed into cleaned entries. Entries without an http(s) link, headline or body are
// counted in `skipped`. No database: shared by ingest and by the cost-sample script.
export async function readFeed(
  source: Source,
  xml: string,
): Promise<{ entries: FeedEntry[]; skipped: number }> {
  const feed = await parser.parseString(xml);
  const maxChars = source.fullText ? MAX_FULLTEXT_CHARS : MAX_SUMMARY_CHARS;
  const entries: FeedEntry[] = [];
  let skipped = 0;
  for (const entry of feed.items) {
    const url = entry.link?.trim();
    const headline = cleanText(entry.title ?? '', maxChars);
    const raw = source.fullText
      ? (entry.contentEncoded ?? entry.content ?? entry.summary ?? entry.contentSnippet ?? '')
      : (entry.content ?? entry.summary ?? entry.contentEncoded ?? entry.contentSnippet ?? '');
    const body = cleanText(raw, maxChars);
    if (!url || !isHttpUrl(url) || !headline || !body) {
      skipped++;
      continue;
    }
    const published = new Date(entry.isoDate ?? entry.pubDate ?? Date.now());
    entries.push({
      url,
      headline,
      body,
      publishedAt: Number.isNaN(published.getTime()) ? new Date() : published,
    });
  }
  return { entries, skipped };
}
