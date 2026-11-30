import { afterEach, describe, expect, it, vi } from 'vitest';

async function load(e2e: string | undefined) {
  vi.resetModules();
  if (e2e === undefined) vi.stubEnv('NLR_E2E', '');
  else vi.stubEnv('NLR_E2E', e2e);
  return import('./sources');
}

describe('sources', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('has no approved source and no e2e fixture without NLR_E2E', async () => {
    const m = await load(undefined);
    expect(m.getSource('e2e-test')).toBeUndefined();
    expect(m.SOURCES.some((s) => s.approved)).toBe(false);
    expect(m.sourcesFor('en')).toEqual([]);
  });

  it('only NLR_E2E=1 adds the approved e2e-test fixture', async () => {
    expect((await load('true')).getSource('e2e-test')).toBeUndefined();
    const m = await load('1');
    const s = m.getSource('e2e-test');
    expect(s).toMatchObject({ approved: true, feedUrl: 'about:blank' });
    expect(m.sourcesFor(s!.homeLang).map((x) => x.id)).toEqual(['e2e-test']);
  });
});
