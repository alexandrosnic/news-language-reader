// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { FeedEntry } from '@/reader/service';
import FeedList from './FeedList';

const entry = (n: number): FeedEntry => ({
  itemId: `3f1e2d4c-0000-4000-8000-00000000000${n}`,
  sourceName: 'Src',
  attribution: 'Attr',
  licence: 'Licence',
  licenceUrl: 'https://example.com/licence',
  author: null,
  url: `https://example.com/${n}`,
  publishedAt: '2026-11-05T00:00:00.000Z',
  cursor: `c${n}`,
});
const view = {
  sentences: [
    {
      part: 'body',
      flipped: false,
      original: 'The government said.',
      segments: [
        { kind: 'text', text: 'The ' },
        { kind: 'word', text: 'Regierung', original: 'government', key: 'regierung|government', lemma: 'Regierung', meaning: 'government', due: true },
      ],
    },
  ],
};

describe('FeedList', () => {
  beforeEach(() => {
    // Every card counts as visible as soon as it is observed.
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(private cb: (e: { isIntersecting: boolean }[]) => void) {}
        observe() {
          this.cb([{ isIntersecting: true }]);
        }
        disconnect() {}
      },
    );
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('a verdict on a word clears its due mark in every card that shows it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.includes('/view')
          ? new Response(JSON.stringify(view))
          : url.startsWith('/api/feed')
            ? new Response('[]')
            : new Response('{}'),
      ),
    );
    render(<FeedList initial={[entry(1), entry(2)]} />);
    const words = await screen.findAllByRole('button', { name: 'Regierung' });
    expect(words).toHaveLength(2);
    expect(words.every((w) => w.className.includes('feed-word--due'))).toBe(true);
    fireEvent.click(words[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    await waitFor(() => expect(words.every((w) => !w.className.includes('feed-word--due'))).toBe(true));
  });
});
