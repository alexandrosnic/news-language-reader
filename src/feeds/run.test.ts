import { describe, expect, it } from 'vitest';
import type { Source } from './sources';
import { runPass } from './run';

const src = (id: string) => ({ id, homeLang: 'en' }) as Source;
const zero = { inserted: 0, updated: 0, skipped: 0, errors: 0 };

describe('runPass', () => {
  it('a throwing source does not stop the pass, and the pass reports failure', async () => {
    const ingested: string[] = [];
    const logs: string[] = [];
    const failed = await runPass({
      sources: [src('a'), src('b')],
      ingest: async (s) => {
        if (s.id === 'a') throw new Error('boom');
        ingested.push(s.id);
        return zero;
      },
      pairs: async () => [],
      log: (l) => logs.push(l),
    });
    expect(ingested).toEqual(['b']);
    expect(failed).toBe(true);
    expect(logs.some((l) => l.includes('source a') && l.includes('boom'))).toBe(true);
  });

  it('a throwing translateItem stops its pair for this pass but not later pairs', async () => {
    const seen: string[] = [];
    const failed = await runPass({
      sources: [],
      pairs: async () => [
        { sourceId: 's1', targetLang: 'de' },
        { sourceId: 's2', targetLang: 'fr' },
      ],
      pending: async (s) => (s === 's1' ? ['i1', 'i2'] : ['i3']),
      translate: async (id) => {
        seen.push(id);
        if (id === 'i1') throw new Error('network');
        return 'ok';
      },
      log: () => {},
    });
    expect(seen).toEqual(['i1', 'i3']);
    expect(failed).toBe(true);
  });

  it('reports the errors count and is clean when nothing went wrong', async () => {
    const logs: string[] = [];
    const clean = await runPass({
      sources: [src('a')],
      ingest: async () => ({ ...zero, inserted: 2 }),
      pairs: async () => [],
      log: (l) => logs.push(l),
    });
    expect(clean).toBe(false);
    expect(logs).toContain('source a: 2 inserted, 0 updated, 0 skipped, 0 errors');

    const withItemErrors = await runPass({
      sources: [src('a')],
      ingest: async () => ({ ...zero, errors: 1 }),
      pairs: async () => [],
      log: (l) => logs.push(l),
    });
    expect(withItemErrors).toBe(true);
    expect(logs).toContain('source a: 0 inserted, 0 updated, 0 skipped, 1 errors');
  });

  it("'capped' stops the pair: no later item of it is tried", async () => {
    const seen: string[] = [];
    const logs: string[] = [];
    const failed = await runPass({
      sources: [],
      pairs: async () => [{ sourceId: 's1', targetLang: 'de' }],
      pending: async () => ['i1', 'i2', 'i3'],
      translate: async (id) => {
        seen.push(id);
        return id === 'i2' ? 'capped' : 'ok';
      },
      log: (l) => logs.push(l),
    });
    expect(seen).toEqual(['i1', 'i2']);
    expect(failed).toBe(false);
    expect(logs).toContain('pair s1/de: 1 ok, 0 failed, 0 fresh, 1 capped, 0 threw');
  });

  it("a model-level 'failed' result is not a pass failure", async () => {
    const failed = await runPass({
      sources: [],
      pairs: async () => [{ sourceId: 's1', targetLang: 'de' }],
      pending: async () => ['i1'],
      translate: async () => 'failed',
      log: () => {},
    });
    expect(failed).toBe(false);
  });
});
