import { expect, it } from 'vitest';
import { rankOf } from './frequency';

it('rankOf is case-insensitive and null for unknown', () => {
  expect(rankOf('de', 'Und')).toBe(rankOf('de', 'und'));
  expect(rankOf('de', 'und')).toBeLessThan(50);
  expect(rankOf('de', 'zzzzqqq')).toBeNull();
});

it('rankOf is null for a language without a list', () => {
  expect(rankOf('xx', 'und')).toBeNull();
});
