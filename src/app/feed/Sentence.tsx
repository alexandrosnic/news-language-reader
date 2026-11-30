'use client';
import { useCallback, useRef, useState } from 'react';
import type { SentenceView, Verdict } from '@/core/types';
import WordPopover, { type WordSegment } from './WordPopover';

export default function Sentence({
  sentence,
  cleared,
  onVerdict,
}: {
  sentence: SentenceView;
  cleared: ReadonlySet<string>;
  onVerdict: (word: WordSegment, verdict: Verdict) => Promise<void>;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const buttons = useRef(new Map<number, HTMLButtonElement>());
  const openIndex = open;

  const close = useCallback(
    (returnFocus: boolean) => {
      if (returnFocus && openIndex !== null) buttons.current.get(openIndex)?.focus();
      setOpen(null);
    },
    [openIndex],
  );

  return (
    <>
      {sentence.segments.map((seg, i) => {
        if (seg.kind === 'text') return <span key={i}>{seg.text}</span>;
        const due = seg.due && !cleared.has(seg.key);
        return (
          <span key={i}>
            <button
              type="button"
              ref={(el) => {
                if (el) buttons.current.set(i, el);
                else buttons.current.delete(i);
              }}
              className={due ? 'feed-word feed-word--due' : 'feed-word'}
              aria-expanded={open === i}
              onClick={() => setOpen(open === i ? null : i)}
            >
              {seg.text}
            </button>
            {open === i && (
              <WordPopover word={seg} anchor={() => buttons.current.get(i) ?? null} onVerdict={onVerdict} onClose={close} />
            )}
          </span>
        );
      })}
      {sentence.flipped && (
        <>
          <button
            type="button"
            className="feed-flip"
            aria-label={showOriginal ? 'Hide original' : 'Show original'}
            aria-expanded={showOriginal}
            onClick={() => setShowOriginal(!showOriginal)}
          >
            {'\u21c4'}
          </button>
          {showOriginal && <span className="feed-original">{sentence.original}</span>}
        </>
      )}
    </>
  );
}
