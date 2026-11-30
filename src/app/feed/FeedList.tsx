'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Verdict } from '@/core/types';
import type { FeedEntry } from '@/reader/service';
import ItemCard from './ItemCard';
import type { WordSegment } from './WordPopover';

export default function FeedList({ initial }: { initial: FeedEntry[] }) {
  const [entries, setEntries] = useState(initial);
  const [done, setDone] = useState(initial.length === 0);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [cleared, setCleared] = useState<ReadonlySet<string>>(new Set());
  const sentinel = useRef<HTMLDivElement>(null);
  const last = entries[entries.length - 1];

  const more = useCallback(async () => {
    if (!last) return;
    setLoading(true);
    setFailed(false);
    try {
      const res = await fetch(`/api/feed?before=${encodeURIComponent(last.cursor)}`);
      if (!res.ok) throw new Error(String(res.status));
      const page = (await res.json()) as FeedEntry[];
      setEntries((prev) => [...prev, ...page]);
      if (page.length === 0) setDone(true);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [last]);

  // Load the next page when the end of the list comes into view.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || done || loading || failed) return;
    const observer = new IntersectionObserver((hits) => {
      if (hits.some((h) => h.isIntersecting)) void more();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [done, loading, failed, more]);

  const onVerdict = useCallback(async (word: WordSegment, verdict: Verdict) => {
    const res = await fetch('/api/words/verdict', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ lemma: word.lemma, meaning: word.meaning, verdict }),
    });
    if (!res.ok) throw new Error(String(res.status));
    setCleared((prev) => new Set(prev).add(word.key));
  }, []);

  if (entries.length === 0) return <p>Nothing to read yet. Check back soon.</p>;
  return (
    <>
      {entries.map((e) => (
        <ItemCard key={e.itemId} entry={e} cleared={cleared} onVerdict={onVerdict} />
      ))}
      {!done && <div ref={sentinel} className="feed-end" />}
      {failed && (
        <div>
          <p role="alert">Could not load more stories.</p>
          <button type="button" className="feed-retry" onClick={() => void more()}>
            Try again
          </button>
        </div>
      )}
    </>
  );
}
