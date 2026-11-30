import { expect, test } from 'vitest';
import { applyVerdict, isConfirmed, isDue, addDays } from './schedule';
import type { WordState } from './types';

const W = { lemma: 'Regierung', meaning: 'government' };
const T = '2026-12-01';

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
}

test('first Got it starts learning, due tomorrow', () => {
  const s = applyVerdict(undefined, W, 'got', T);
  expect(s).toMatchObject({ key: 'regierung|government', status: 'learning', step: 0,
    dueOn: '2026-12-02', gotItCount: 1, lastVerdict: 'got', pooled: false });
  expect(isConfirmed(s)).toBe(true);
});
test('first Practise more starts learning, not confirmed', () => {
  const s = applyVerdict(undefined, W, 'more', T);
  expect(s).toMatchObject({ status: 'learning', step: 0, dueOn: '2026-12-02', gotItCount: 0 });
  expect(isConfirmed(s)).toBe(false);
});
test('Got it before due does not lengthen the gap', () => {
  const a = applyVerdict(undefined, W, 'got', T);
  const b = applyVerdict(a, W, 'got', T);
  expect(b).toMatchObject({ step: 0, dueOn: '2026-12-02', gotItCount: 2 });
});
test('ladder: due Got its walk 3, 7, 16, 35 days then Known', () => {
  let s = applyVerdict(undefined, W, 'got', T);
  const gaps: (string | null)[] = [];
  for (let i = 0; i < 5; i++) { const day = s.dueOn!; s = applyVerdict(s, W, 'got', day);
    gaps.push(s.dueOn && String(daysBetween(day, s.dueOn))); }
  expect(gaps).toEqual(['3', '7', '16', '35', null]);
  expect(s.status).toBe('known');
});
test('Practise more sends a Known word back to learning', () => {
  const known: WordState = { key: 'regierung|government', ...W, status: 'known', step: 5,
    dueOn: null, gotItCount: 6, lastVerdict: 'got', pooled: true };
  const s = applyVerdict(known, W, 'more', T);
  expect(s).toMatchObject({ status: 'learning', step: 0, dueOn: '2026-12-02', pooled: true });
  expect(isConfirmed(s)).toBe(false);
});
test('isDue only for learning words on or after dueOn', () => {
  const s = applyVerdict(undefined, W, 'got', T);
  expect(isDue(s, '2026-12-01')).toBe(false);
  expect(isDue(s, '2026-12-02')).toBe(true);
  expect(isDue(undefined, T)).toBe(false);
});
test('addDays crosses month and year boundaries in UTC', () => {
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  expect(addDays('2026-02-27', 2)).toBe('2026-03-01');
});
