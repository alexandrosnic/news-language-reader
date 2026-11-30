import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FEED_FETCH_TIMEOUT_MS } from '@/config/tuning';
import { fetchFeed, readFeed } from './read';
import type { Source } from './sources';

const xml = readFileSync(join(__dirname, 'fixtures/sample.xml'), 'utf8');
const source: Source = {
  id: 'test-src',
  name: 'Test',
  homeLang: 'en',
  feedUrl: 'https://example.com/feed',
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  attribution: 'Test',
  fullText: false,
  approved: false,
};

describe('readFeed', () => {
  it('returns cleaned entries and counts the ones it skips', async () => {
    const { entries, skipped } = await readFeed(source, xml);
    expect(skipped).toBe(1);
    expect(entries.map((e) => [e.url, e.headline, e.body])).toEqual([
      ['https://example.com/a', 'Fish & chips prices rise', 'Prices rose again. Shops are worried.'],
      ['https://example.com/b', 'Council opens new library', 'The library opens on Monday.'],
    ]);
    expect(entries[0].publishedAt.toISOString()).toBe('2026-11-30T10:00:00.000Z');
  });

  it("carries the entry's author from dc:creator, RSS author or Atom author, else null", async () => {
    const rss = `<?xml version="1.0"?><rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>t</title>
      <item><title>A</title><link>https://e.com/a</link><description>Body.</description><dc:creator>Jane Smith</dc:creator></item>
      <item><title>B</title><link>https://e.com/b</link><description>Body.</description><author>bob@example.com (Bob Jones)</author></item>
      <item><title>C</title><link>https://e.com/c</link><description>Body.</description></item></channel></rss>`;
    expect((await readFeed(source, rss)).entries.map((e) => e.author)).toEqual(['Jane Smith', 'Bob Jones', null]);
    const atom = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>t</title>
      <entry><title>C</title><link href="https://e.com/c"/><id>c</id><author><name>Carol Atom</name></author><summary>S.</summary></entry></feed>`;
    expect((await readFeed(source, atom)).entries.map((e) => e.author)).toEqual(['Carol Atom']);
  });

  it('an empty content element falls through to the summary', async () => {
    const atom = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>t</title>
      <entry><title>C</title><link href="https://e.com/c"/><id>c</id><content></content><summary>The summary.</summary></entry></feed>`;
    expect((await readFeed(source, atom)).entries.map((e) => e.body)).toEqual(['The summary.']);
    const rss = `<?xml version="1.0"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>t</title>
      <item><title>A</title><link>https://e.com/a</link><content:encoded></content:encoded><description>The description.</description></item></channel></rss>`;
    expect((await readFeed({ ...source, fullText: true }, rss)).entries.map((e) => e.body)).toEqual(['The description.']);
  });

  it('skips links that are not http(s)', async () => {
    const feed = `<?xml version="1.0"?><rss version="2.0"><channel><title>t</title>
      <item><title>Bad</title><link>javascript:alert(1)</link><description>Body.</description></item></channel></rss>`;
    expect(await readFeed(source, feed)).toEqual({ entries: [], skipped: 1 });
  });
});

describe('fetchFeed', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends a generic User-Agent and a timeout, and returns the text', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const fetchMock = vi.fn().mockResolvedValue(new Response('<rss/>'));
    vi.stubGlobal('fetch', fetchMock);
    expect(await fetchFeed('https://example.com/feed')).toBe('<rss/>');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://example.com/feed');
    expect(new Headers(init.headers).get('user-agent')).toMatch(/^news-language-reader\//);
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(timeout).toHaveBeenCalledWith(FEED_FETCH_TIMEOUT_MS);
  });

  it('throws on a non-2xx answer', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 503 })));
    await expect(fetchFeed('https://example.com/feed')).rejects.toThrow('503');
  });
});
