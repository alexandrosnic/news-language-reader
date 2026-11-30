// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { FeedEntry } from '@/reader/service';
import ItemCard from './ItemCard';

const entry: FeedEntry = {
  itemId: '3f1e2d4c-0000-4000-8000-000000000001',
  sourceName: 'Test Source',
  attribution: 'Test attribution',
  url: 'https://example.com/story',
  publishedAt: '2026-11-05T00:00:00.000Z',
  cursor: 'c',
};
const view = { sentences: [{ part: 'headline', flipped: false, original: 'Hi.', segments: [{ kind: 'text', text: 'Hi.' }] }] };

let trigger: (isIntersecting: boolean) => void;
let options: IntersectionObserverInit | undefined;

describe('ItemCard', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: (e: { isIntersecting: boolean }[]) => void, o?: IntersectionObserverInit) {
          options = o;
          trigger = (isIntersecting) => cb([{ isIntersecting }]);
        }
        observe() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });
  const props = { entry, cleared: new Set<string>(), onVerdict: vi.fn() };

  it('shows source, attribution and a Read original link before any view is requested', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<ItemCard {...props} />);
    expect(screen.getByText('Test Source')).toBeTruthy();
    expect(screen.getByText(/Test attribution/)).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Read original' });
    expect(link.getAttribute('href')).toBe(entry.url);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(options?.threshold).toBe(0.5);
  });

  it('never emits a non-http(s) stored URL as a link', () => {
    vi.stubGlobal('fetch', vi.fn());
    render(<ItemCard {...props} entry={{ ...entry, url: 'javascript:alert(1)' }} />);
    expect(screen.getByText('Read original')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('requests the view once when it becomes visible and renders it', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(view)));
    vi.stubGlobal('fetch', fetchMock);
    render(<ItemCard {...props} />);
    await act(async () => trigger(true));
    expect(await screen.findByRole('heading', { name: 'Hi.' })).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(`/api/items/${entry.itemId}/view`);
  });

  it('a failed view shows a message and a retry that works', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 500 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(view)));
    vi.stubGlobal('fetch', fetchMock);
    render(<ItemCard {...props} />);
    await act(async () => trigger(true));
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not load/i);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Hi.' })).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
