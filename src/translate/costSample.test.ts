import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  costUsd,
  formatTables,
  feedSource,
  parseArgs,
  PRICES_USD_PER_MTOK,
  runSample,
  writeRecords,
  type UsageModelCall,
} from './costSample';
import { BadModelOutput } from './translate';
import type { ModelOutputT } from './schema';

const headline = 'Bank raises rates';
const body = 'The bank said so.';
const items = [
  { url: 'https://example.com/a', headline, body },
  { url: 'https://example.com/b', headline, body },
];

const cand = (sourceText: string) => ({
  sourceText,
  occurrence: 0,
  lemma: 'x',
  meaning: 'm',
  display: 'x',
  pos: 'noun' as const,
  confident: true,
});
const tr = [{ text: 'x', lemma: null, meaning: null, pos: null }];
// Two candidates in the body: "bank" is kept, "nowhere" is not in the sentence and is dropped.
const good: ModelOutputT = {
  sentences: [
    { part: 'headline', source: headline, candidates: [], translation: tr },
    { part: 'body', source: body, candidates: [cand('bank'), cand('nowhere')], translation: tr },
  ],
};
const mismatch: ModelOutputT = { sentences: [{ ...good.sentences[0], source: 'Something else' }] };
const usage = { inputTokens: 1000, outputTokens: 500 };

describe('runSample', () => {
  it('aggregates items, kept and dropped candidates and tokens per model and target', async () => {
    const calls: string[] = [];
    const call: UsageModelCall = async (a) => {
      calls.push(`${a.model}/${a.target}`);
      return { output: good, usage };
    };
    const cells = await runSample({ items, home: 'en', models: ['m1', 'm2'], targets: ['de', 'es'], call });
    expect(cells.map((c) => `${c.model}/${c.target}`)).toEqual(['m1/de', 'm1/es', 'm2/de', 'm2/es']);
    expect(calls).toHaveLength(8);
    expect(cells[0]).toMatchObject({
      items: 2,
      translated: 2,
      failures: 0,
      kept: 2,
      dropped: 2,
      inputTokens: 2000,
      outputTokens: 1000,
    });
    expect(cells[0].results[0].record?.sentences).toHaveLength(2);
  });

  it('retries once like translateItem, counts every attempt, and reports failures by cause', async () => {
    const outputs = [mismatch, good, mismatch, mismatch];
    const call: UsageModelCall = async () => ({ output: outputs.shift()!, usage });
    const [cell] = await runSample({ items, home: 'en', models: ['m1'], targets: ['de'], call });
    // item a: mismatch then good -> translated; item b: mismatch twice -> failed
    expect(cell).toMatchObject({ translated: 1, failures: 1, mismatches: 1, badOutputs: 0, kept: 1, dropped: 1 });
    expect(cell.inputTokens).toBe(4000);
    expect(cell.results.map((r) => [r.status, r.attempts])).toEqual([
      ['ok', 2],
      ['failed', 2],
    ]);
  });

  it('counts BadModelOutput and schema-invalid output as bad output; other errors propagate', async () => {
    let n = 0;
    const call: UsageModelCall = async () => {
      n++;
      if (n % 2) throw new BadModelOutput('no json');
      return { output: { nope: true } as unknown as ModelOutputT, usage };
    };
    const [cell] = await runSample({ items: [items[0]], home: 'en', models: ['m1'], targets: ['de'], call });
    expect(cell).toMatchObject({ translated: 0, failures: 1, badOutputs: 1 });

    // a refused or truncated answer was still billed: its usage rides on the error
    const billed: UsageModelCall = async () => {
      throw new BadModelOutput('model stopped with max_tokens', usage);
    };
    const [c2] = await runSample({ items: [items[0]], home: 'en', models: ['m1'], targets: ['de'], call: billed });
    expect(c2).toMatchObject({ failures: 1, inputTokens: 2000, outputTokens: 1000 });

    const boom: UsageModelCall = async () => {
      throw new Error('401 invalid x-api-key');
    };
    await expect(runSample({ items, home: 'en', models: ['m1'], targets: ['de'], call: boom })).rejects.toThrow(
      '401',
    );
  });
});

describe('failure reasons and output tokens per item', () => {
  it('counts failed attempts by reason, max_tokens included, and output tokens per item', async () => {
    const outputs: (() => Promise<{ output: ModelOutputT; usage: typeof usage }>)[] = [
      // item a: truncated twice -> failed, 2 x 900 output tokens billed
      async () => {
        throw new BadModelOutput('model stopped with max_tokens', { inputTokens: 1000, outputTokens: 900 }, 'max_tokens');
      },
      async () => {
        throw new BadModelOutput('model stopped with max_tokens', { inputTokens: 1000, outputTokens: 900 }, 'max_tokens');
      },
      // item b: mismatch, then good -> 2 x 500
      async () => ({ output: mismatch, usage }),
      async () => ({ output: good, usage }),
    ];
    const call: UsageModelCall = () => outputs.shift()!();
    const [cell] = await runSample({ items, home: 'en', models: ['m1'], targets: ['de'], call });
    expect(cell.failureReasons).toEqual({ 'bad output: max_tokens': 2, mismatch: 1 });
    expect(cell.avgOutputTokensPerItem).toBe(1400);
    expect(cell.maxOutputTokensPerItem).toBe(1800);
    const out = formatTables([cell]);
    expect(out).toContain('de failures by reason: bad output: max_tokens 2, mismatch 1');
    expect(out).toContain('de output tokens per item: avg 1400, max 1800');
  });

  it('says none when nothing failed', async () => {
    const call: UsageModelCall = async () => ({ output: good, usage });
    const [cell] = await runSample({ items, home: 'en', models: ['m1'], targets: ['de'], call });
    expect(cell.failureReasons).toEqual({});
    expect(formatTables([cell])).toContain('de failures by reason: none');
  });
});

describe('costUsd', () => {
  it('is tokens times the table price per million, or null for a model not in the table', () => {
    const [model, p] = Object.entries(PRICES_USD_PER_MTOK)[0];
    expect(costUsd(model, { inputTokens: 2_000_000, outputTokens: 1_000_000 })).toBeCloseTo(2 * p.input + p.output);
    expect(costUsd('not-a-model', usage)).toBeNull();
  });

  it('prices the ids the project may use', () => {
    for (const id of ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5']) {
      expect(PRICES_USD_PER_MTOK[id]).toBeDefined();
    }
  });
});

describe('formatTables', () => {
  it('prints a table per model with cost per item, and tokens only for an unpriced model', async () => {
    const call: UsageModelCall = async () => ({ output: good, usage });
    const priced = 'claude-sonnet-5-5';
    const cells = await runSample({ items, home: 'en', models: [priced, 'mystery'], targets: ['de'], call });
    const out = formatTables(cells);
    const { input, output } = PRICES_USD_PER_MTOK[priced];
    const perItem = (1000 * input + 500 * output) / 1e6;
    expect(out).toContain(`Model ${priced}`);
    expect(out).toContain(`$${perItem.toFixed(5)}`);
    expect(out).toMatch(/Model mystery[\s\S]*n\/a/);
    expect(out).toContain('no price for mystery');
    expect(out).toMatch(/taken from the claude-api skill's model table.*not verified against live pricing/);
    expect(out).toMatch(/de\s+2\s+2\s+0\s+2\s+2\s+2000\s+1000/);
  });
});

describe('writeRecords', () => {
  it('writes one JSON file per item under <root>/<model>/<target>/', async () => {
    const call: UsageModelCall = async () => ({ output: good, usage });
    const cells = await runSample({ items, home: 'en', models: ['m1'], targets: ['de'], call });
    const root = mkdtempSync(join(tmpdir(), 'cost-sample-'));
    writeRecords(root, cells);
    expect(readdirSync(join(root, 'm1', 'de')).sort()).toEqual(['01.json', '02.json']);
    const saved = JSON.parse(readFileSync(join(root, 'm1', 'de', '01.json'), 'utf8'));
    expect(saved).toMatchObject({ url: 'https://example.com/a', headline, status: 'ok' });
    expect(saved.record.sentences).toHaveLength(2);
  });
});

describe('parseArgs', () => {
  it('reads the flags, with defaults for items and targets', () => {
    expect(parseArgs(['--source', 'x', '--models', 'a,b'])).toEqual({
      source: 'x',
      feedUrl: undefined,
      fullText: false,
      items: 20,
      targets: ['de', 'es', 'fr', 'it', 'el'],
      models: ['a', 'b'],
    });
    expect(parseArgs(['--source', 'x', '--items', '3', '--targets', 'de,fr', '--models', 'a'])).toMatchObject({
      items: 3,
      targets: ['de', 'fr'],
    });
  });

  it('accepts --feed-url instead of --source, with an optional --full-text flag', () => {
    const url = 'https://globalvoices.org/feed/';
    expect(parseArgs(['--feed-url', url, '--models', 'a'])).toMatchObject({
      source: undefined,
      feedUrl: url,
      fullText: false,
    });
    expect(parseArgs(['--feed-url', url, '--full-text', '--models', 'a', '--items', '2'])).toMatchObject({
      feedUrl: url,
      fullText: true,
      items: 2,
    });
  });

  it('requires exactly one of --source and --feed-url', () => {
    expect(() => parseArgs(['--models', 'a'])).toThrow('exactly one of --source');
    expect(() => parseArgs(['--source', 'x', '--feed-url', 'https://e.com/f', '--models', 'a'])).toThrow(
      'exactly one of --source',
    );
  });

  it('refuses a feed URL that is not http(s), and --full-text with --source', () => {
    for (const bad of ['file:///etc/passwd', 'javascript:alert(1)', 'not a url', 'ftp://e.com/f']) {
      expect(() => parseArgs(['--feed-url', bad, '--models', 'a'])).toThrow('--feed-url');
    }
    expect(() => parseArgs(['--source', 'x', '--full-text', '--models', 'a'])).toThrow('--full-text');
  });

  it('rejects missing models, a bad item count and an unknown target', () => {
    expect(() => parseArgs(['--source', 'x'])).toThrow('--models');
    expect(() => parseArgs(['--source', 'x', '--models', 'a', '--items', '0'])).toThrow('--items');
    expect(() => parseArgs(['--source', 'x', '--models', 'a', '--targets', 'xx'])).toThrow('xx');
  });
});

describe('feedSource', () => {
  it('makes a stub source for a feed address, English home language, never approved', () => {
    expect(feedSource('https://e.com/f', true)).toMatchObject({
      feedUrl: 'https://e.com/f',
      fullText: true,
      homeLang: 'en',
      approved: false,
    });
    expect(feedSource('https://e.com/f', false).fullText).toBe(false);
  });
});
