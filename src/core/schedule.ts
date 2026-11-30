import { KNOWN_GAP_DAYS, LADDER_DAYS } from '@/config/tuning';
import { wordKey } from './types';
import type { Verdict, WordState } from './types';

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function isConfirmed(s: WordState | undefined): boolean {
  return !!s && (s.status === 'known' || (s.gotItCount >= 1 && s.lastVerdict === 'got'));
}

export function isDue(s: WordState | undefined, today: string): boolean {
  return !!s && s.status === 'learning' && s.dueOn !== null && s.dueOn <= today;
}

export function applyVerdict(
  prev: WordState | undefined,
  word: { lemma: string; meaning: string },
  verdict: Verdict,
  today: string,
): WordState {
  const base: WordState = prev ?? {
    key: wordKey(word),
    lemma: word.lemma,
    meaning: word.meaning,
    status: 'offered',
    step: 0,
    dueOn: null,
    gotItCount: 0,
    lastVerdict: null,
    pooled: false,
  };
  const tomorrow = addDays(today, LADDER_DAYS[0]);

  if (verdict === 'more') {
    return { ...base, status: 'learning', step: 0, dueOn: tomorrow, lastVerdict: 'more' };
  }

  const gotItCount = base.gotItCount + 1;
  if (base.status === 'offered') {
    return { ...base, status: 'learning', step: 0, dueOn: tomorrow, gotItCount, lastVerdict: 'got' };
  }
  if (isDue(base, today)) {
    const step = base.step + 1;
    const gap = LADDER_DAYS[step];
    if (gap === undefined || gap > KNOWN_GAP_DAYS) {
      return { ...base, status: 'known', step, dueOn: null, gotItCount, lastVerdict: 'got' };
    }
    return { ...base, step, dueOn: addDays(today, gap), gotItCount, lastVerdict: 'got' };
  }
  return { ...base, gotItCount, lastVerdict: 'got' };
}
