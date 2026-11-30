import { afterEach, describe, expect, it, vi } from 'vitest';

async function load(e2e: string) {
  vi.resetModules();
  vi.stubEnv('NLR_E2E', e2e);
  return import('./sources');
}

describe('e2e fixture source', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('is absent without NLR_E2E=1', async () => {
    expect((await load('')).getSource('e2e-test')).toBeUndefined();
    expect((await load('true')).getSource('e2e-test')).toBeUndefined();
  });

  it('is present, approved and fake with NLR_E2E=1', async () => {
    const m = await load('1');
    expect(m.getSource('e2e-test')).toMatchObject({ approved: true, feedUrl: 'about:blank' });
    expect(m.sourcesFor(m.getSource('e2e-test')!.homeLang).map((x) => x.id)).toContain('e2e-test');
  });
});
