import Parser from 'rss-parser';
import { FEED_FETCH_TIMEOUT_MS, MAX_FULLTEXT_CHARS, MAX_SUMMARY_CHARS } from '@/config/tuning';
import { cleanText } from './clean';
import type { Source } from './sources';
import { isHttpUrl } from './url';

const parser = new Parser<unknown, { contentEncoded?: string; summary?: string; author?: string }>({
  customFields: { item: [['content:encoded', 'contentEncoded'], 'summary', 'author'] },
});

// Generic: names the software, not a person or deployment.
const USER_AGENT = 'news-language-reader/0.1 (feed reader)';

// Fetches a feed's XML, giving up after FEED_FETCH_TIMEOUT_MS. Used by ingest and the cost sample.
export async function fetchFeed(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(FEED_FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Feed ${url} returned ${res.status}`);
  return res.text();
}

export interface FeedEntry {
  url: string;
  headline: string;
  body: string;
  author: string | null;
  publishedAt: Date;
}

// dc:creator, RSS <author> or Atom <author><name>. RSS writes "email (Name)"; keep the name.
function authorOf(entry: { creator?: string; author?: string }): string | null {
  const raw = (entry.creator ?? entry.author ?? '').trim();
  if (!raw) return null;
  return raw.match(/^\S+@\S+\s+\((.+)\)$/)?.[1].trim() ?? raw;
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
    // || not ??: an empty element (e.g. <content></content>) falls through to the next field.
    const raw = source.fullText
      ? entry.contentEncoded || entry.content || entry.summary || entry.contentSnippet || ''
      : entry.content || entry.summary || entry.contentEncoded || entry.contentSnippet || '';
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
      author: authorOf(entry),
      publishedAt: Number.isNaN(published.getTime()) ? new Date() : published,
    });
  }
  return { entries, skipped };
}
