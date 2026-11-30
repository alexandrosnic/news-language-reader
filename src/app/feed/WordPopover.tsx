'use client';
import { useEffect, useRef, useState } from 'react';
import type { Segment, Verdict } from '@/core/types';

export type WordSegment = Extract<Segment, { kind: 'word' }>;

// A non-modal sheet at the bottom of the screen: it takes nothing from the text flow, traps no
// focus, and closes on Escape or a tap outside it (and outside the word that opened it).
export default function WordPopover({
  word,
  anchor,
  onVerdict,
  onClose,
}: {
  word: WordSegment;
  anchor: () => HTMLElement | null;
  onVerdict: (word: WordSegment, verdict: Verdict) => Promise<void>;
  onClose: (returnFocus: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    ref.current?.querySelector('button')?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose(true);
    };
    const onPointer = (e: Event) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchor()?.contains(t)) return;
      onClose(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [anchor, onClose]);

  async function choose(verdict: Verdict) {
    setBusy(true);
    setFailed(false);
    try {
      await onVerdict(word, verdict);
    } catch {
      setFailed(true);
      setBusy(false);
      return;
    }
    onClose(true);
  }

  return (
    <span ref={ref} role="dialog" aria-label={`Original of ${word.text}`} className="feed-popover">
      <span className="feed-popover-text">
        {word.text} = {word.original}
      </span>
      <span className="feed-popover-actions">
        <button type="button" disabled={busy} onClick={() => choose('more')}>
          Practise more
        </button>
        <button type="button" disabled={busy} onClick={() => choose('got')}>
          Got it
        </button>
      </span>
      {failed && (
        <span role="alert" className="feed-popover-error">
          Could not save that. Please try again.
        </span>
      )}
    </span>
  );
}
