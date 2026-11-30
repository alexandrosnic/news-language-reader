// @vitest-environment jsdom
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { SentenceView } from '@/core/types';
import Sentence from './Sentence';

const word = {
  kind: 'word' as const,
  text: 'Regierung',
  original: 'government',
  key: 'regierung|government',
  lemma: 'Regierung',
  meaning: 'government',
  due: true,
};
const view = (over: Partial<SentenceView> = {}): SentenceView => ({
  part: 'body',
  flipped: false,
  original: 'The government said.',
  segments: [
    { kind: 'text', text: 'The ' },
    word,
    { kind: 'text', text: ' said.' },
  ],
  ...over,
});

// Holds the page-level "cleared" set the way the feed does.
function Harness({ onVerdict, sentence = view() }: { onVerdict: (...a: unknown[]) => Promise<void>; sentence?: SentenceView }) {
  const [cleared, setCleared] = useState<ReadonlySet<string>>(new Set());
  return (
    <p>
      <Sentence
        sentence={sentence}
        cleared={cleared}
        onVerdict={async (w, v) => {
          await onVerdict(w, v);
          setCleared(new Set([...cleared, w.key]));
        }}
      />
    </p>
  );
}

describe('Sentence', () => {
  afterEach(cleanup);

  it('renders text and foreign words in order', () => {
    const { container } = render(<Harness onVerdict={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Regierung' })).toBeTruthy();
    expect(container.textContent).toBe('The Regierung said.');
  });

  it('tapping a word shows the original and both buttons', () => {
    render(<Harness onVerdict={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Regierung' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Regierung = government');
    expect(screen.getByRole('button', { name: 'Practise more' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Got it' })).toBeTruthy();
  });

  it('Got it calls onVerdict with lemma, meaning, got and closes', async () => {
    const onVerdict = vi.fn().mockResolvedValue(undefined);
    render(<Harness onVerdict={onVerdict} />);
    const btn = screen.getByRole('button', { name: 'Regierung' });
    fireEvent.click(btn);
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(onVerdict).toHaveBeenCalledTimes(1);
    expect(onVerdict).toHaveBeenCalledWith(expect.objectContaining({ lemma: 'Regierung', meaning: 'government' }), 'got');
    expect(document.activeElement).toBe(btn);
  });

  it('a failed verdict keeps the popover open with a message', async () => {
    render(<Harness onVerdict={vi.fn().mockRejectedValue(new Error('x'))} />);
    fireEvent.click(screen.getByRole('button', { name: 'Regierung' }));
    fireEvent.click(screen.getByRole('button', { name: 'Practise more' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/try again/i);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('Escape closes without calling onVerdict and returns focus to the word', () => {
    const onVerdict = vi.fn();
    render(<Harness onVerdict={onVerdict} />);
    const btn = screen.getByRole('button', { name: 'Regierung' });
    fireEvent.click(btn);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onVerdict).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(btn);
  });

  it('tapping outside closes without calling onVerdict', () => {
    const onVerdict = vi.fn();
    render(<Harness onVerdict={onVerdict} />);
    fireEvent.click(screen.getByRole('button', { name: 'Regierung' }));
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onVerdict).not.toHaveBeenCalled();
  });

  it('due word has the due class; it is removed after a verdict', async () => {
    render(<Harness onVerdict={vi.fn().mockResolvedValue(undefined)} />);
    const btn = screen.getByRole('button', { name: 'Regierung' });
    expect(btn.className).toContain('feed-word--due');
    fireEvent.click(btn);
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    await waitFor(() => expect(btn.className).not.toContain('feed-word--due'));
    expect(btn.className).toContain('feed-word');
  });

  it('flipped sentence can reveal its original', () => {
    render(<Harness onVerdict={vi.fn()} sentence={view({ flipped: true, original: 'Die Regierung sagte.' })} />);
    expect(screen.queryByText('Die Regierung sagte.')).toBeNull();
    const toggle = screen.getByRole('button', { name: 'Show original' });
    fireEvent.click(toggle);
    expect(screen.getByText('Die Regierung sagte.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Hide original' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('an unflipped sentence has no original control', () => {
    render(<Harness onVerdict={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /original/i })).toBeNull();
  });
});
