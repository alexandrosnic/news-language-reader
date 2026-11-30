'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ItemView, SentenceView, Verdict } from '@/core/types';
import type { FeedEntry } from '@/reader/service';
import { isHttpUrl } from '@/feeds/url';
import Sentence from './Sentence';
import type { WordSegment } from './WordPopover';

type State = { kind: 'idle' } | { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; view: ItemView };

function relativeTime(iso: string): string {
  const minutes = Math.round((Date.parse(iso) - Date.now()) / 60000);
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  const abs = Math.abs(minutes);
  if (abs < 60) return rtf.format(minutes, 'minute');
  if (abs < 60 * 24) return rtf.format(Math.round(minutes / 60), 'hour');
  return rtf.format(Math.round(minutes / (60 * 24)), 'day');
}

// Consecutive sentences of the same part share one heading or paragraph.
function groupByPart(sentences: SentenceView[]): SentenceView[][] {
  const groups: SentenceView[][] = [];
  for (const s of sentences) {
    const last = groups[groups.length - 1];
    if (last && last[0].part === s.part) last.push(s);
    else groups.push([s]);
  }
  return groups;
}

export default function ItemCard({
  entry,
  cleared,
  onVerdict,
}: {
  entry: FeedEntry;
  cleared: ReadonlySet<string>;
  onVerdict: (word: WordSegment, verdict: Verdict) => Promise<void>;
}) {
  const [state, setState] = useState<State>({ kind: 'idle' });
  const ref = useRef<HTMLElement>(null);

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    try {
      const res = await fetch(`/api/items/${entry.itemId}/view`, { method: 'POST' });
      if (!res.ok) throw new Error(String(res.status));
      setState({ kind: 'ready', view: (await res.json()) as ItemView });
    } catch {
      setState({ kind: 'error' });
    }
  }, [entry.itemId]);

  // The first time half of the card is on screen, ask for the view (once; a retry is the reader's choice).
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (hits) => {
        if (hits.some((h) => h.isIntersecting)) {
          observer.disconnect();
          void load();
        }
      },
      { threshold: 0.5 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [load]);

  return (
    <article ref={ref} className="feed-card">
      <p className="feed-meta">
        <span>{entry.sourceName}</span>
        {' · '}
        <time dateTime={entry.publishedAt} suppressHydrationWarning>
          {relativeTime(entry.publishedAt)}
        </time>
      </p>
      {state.kind === 'ready' ? (
        groupByPart(state.view.sentences).map((group, i) => {
          const Tag = group[0].part === 'headline' ? 'h2' : 'p';
          return (
            <Tag key={i} className={Tag === 'h2' ? 'feed-headline' : 'feed-body'}>
              {group.map((s, j) => (
                <span key={j}>
                  {j > 0 && ' '}
                  <Sentence sentence={s} cleared={cleared} onVerdict={onVerdict} />
                </span>
              ))}
            </Tag>
          );
        })
      ) : (
        <div className="feed-placeholder" aria-busy={state.kind === 'loading'}>
          {state.kind === 'error' && (
            <>
              <p role="alert">Could not load this story.</p>
              <button type="button" className="feed-retry" onClick={() => void load()}>
                Try again
              </button>
            </>
          )}
        </div>
      )}
      <p className="feed-source">
        {[
          entry.author && <span key="author">By {entry.author}</span>,
          <span key="attribution">{entry.attribution}</span>,
          isHttpUrl(entry.licenceUrl) ? (
            <a key="licence" href={entry.licenceUrl} target="_blank" rel="noopener noreferrer license" className="feed-link">
              {entry.licence}
            </a>
          ) : (
            <span key="licence">{entry.licence}</span>
          ),
          isHttpUrl(entry.url) ? (
            <a key="original" href={entry.url} target="_blank" rel="noopener noreferrer" className="feed-link">
              Read original
            </a>
          ) : (
            <span key="original">Read original</span>
          ),
        ]
          .filter(Boolean)
          .flatMap((part, i) => (i === 0 ? [part] : [<span key={`sep${i}`} aria-hidden="true">·</span>, part]))}
      </p>
      <p className="feed-notice">Modified for language learning: words and sentences translated.</p>
    </article>
  );
}
