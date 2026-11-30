import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HOME_LANGS, TARGET_LANGS } from '@/config/languages';
import type { Lang, TranslationRecord } from '@/core/types';
import type { Source } from '@/feeds/sources';
import { isHttpUrl } from '@/feeds/url';
import { ModelOutput, type ModelOutputT } from './schema';
import { BadModelOutput, failureReason, RecordMismatch, toRecord, type TokenUsage } from './translate';

// USD per million tokens, Anthropic first-party API. Source: the "Current Models" table of the
// claude-api skill (cached 2026-11-03); every row below is a row of that table, none verified against
// live pricing (the skill points to https://platform.claude.com/docs/en/about-claude/pricing). Standard (non-cached, non-batch) rates; Haiku 5.5's rate
// holds for prompts up to 100K tokens, far above one news item. Output tokens include thinking.
// A model not in this table gets tokens only, never a guessed cost.
export const PRICES_CHECKED = '2026-11-03';
export const PRICES_USD_PER_MTOK: Record<string, { input: number; output: number }> = {
  'claude-fable-5-2': { input: 8, output: 40 },
  'claude-opus-5-5': { input: 4, output: 20 },
  'claude-opus-5': { input: 5, output: 25 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-sonnet-5': { input: 2, output: 10 },
  'claude-sonnet-4-6': { input: 3, output: 15 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  'claude-haiku-4-5': { input: 1, output: 5 },
};

export function costUsd(model: string, usage: TokenUsage): number | null {
  const p = PRICES_USD_PER_MTOK[model];
  if (!p) return null;
  return (usage.inputTokens * p.input + usage.outputTokens * p.output) / 1_000_000;
}

export type UsageModelCall = (args: {
  model: string;
  headline: string;
  body: string;
  home: Lang;
  target: Lang;
}) => Promise<{ output: ModelOutputT; usage: TokenUsage }>;

export interface SampleItem {
  url: string;
  headline: string;
  body: string;
}

export interface ItemResult extends SampleItem {
  status: 'ok' | 'failed';
  attempts: number;
  // Set when status is 'failed': what the last attempt did wrong.
  failure?: 'bad output' | 'mismatch';
  record: TranslationRecord | null;
}

export interface CellResult {
  model: string;
  target: Lang;
  items: number;
  translated: number;
  failures: number;
  badOutputs: number;
  mismatches: number;
  kept: number;
  dropped: number;
  inputTokens: number;
  outputTokens: number;
  // Failed attempts (retries included) by reason, e.g. 'bad output: max_tokens', 'mismatch'.
  failureReasons: Record<string, number>;
  // Output tokens billed per item, all its attempts together.
  avgOutputTokensPerItem: number;
  maxOutputTokensPerItem: number;
  costPerItem: number | null;
  results: ItemResult[];
}

const ATTEMPTS = 2; // as in translateItem: one try and one retry

async function runCell(
  items: SampleItem[],
  home: Lang,
  model: string,
  target: Lang,
  call: UsageModelCall,
): Promise<CellResult> {
  const cell: CellResult = {
    model,
    target,
    items: items.length,
    translated: 0,
    failures: 0,
    badOutputs: 0,
    mismatches: 0,
    kept: 0,
    dropped: 0,
    inputTokens: 0,
    outputTokens: 0,
    failureReasons: {},
    avgOutputTokensPerItem: 0,
    maxOutputTokensPerItem: 0,
    costPerItem: null,
    results: [],
  };
  let itemOutputTokens = 0;
  const perItem: number[] = [];
  const bill = (u: TokenUsage) => {
    cell.inputTokens += u.inputTokens;
    cell.outputTokens += u.outputTokens;
    itemOutputTokens += u.outputTokens;
  };
  const failedBecause = (reason: string) => {
    cell.failureReasons[reason] = (cell.failureReasons[reason] ?? 0) + 1;
  };

  for (const item of items) {
    itemOutputTokens = 0;
    let record: TranslationRecord | null = null;
    let failure: ItemResult['failure'];
    let attempts = 0;
    while (attempts < ATTEMPTS && !record) {
      attempts++;
      try {
        const { output, usage } = await call({ model, headline: item.headline, body: item.body, home, target });
        bill(usage);
        const parsed = ModelOutput.safeParse(output);
        if (!parsed.success) {
          failure = 'bad output';
          failedBecause('bad output: schema');
          continue;
        }
        record = toRecord(parsed.data, item.headline, item.body, target);
        const offered = parsed.data.sentences.reduce((n, s) => n + s.candidates.length, 0);
        const kept = record.sentences.reduce((n, s) => n + s.candidates.length, 0);
        cell.kept += kept;
        cell.dropped += offered - kept;
      } catch (err) {
        if (err instanceof BadModelOutput) {
          if (err.usage) bill(err.usage);
          failure = 'bad output';
          failedBecause(failureReason(err));
        } else if (err instanceof RecordMismatch) {
          failure = 'mismatch';
          failedBecause(failureReason(err));
        } else {
          throw err; // an API, key or network error: stop and show it
        }
      }
    }
    perItem.push(itemOutputTokens);
    if (record) {
      cell.translated++;
    } else {
      cell.failures++;
      if (failure === 'mismatch') cell.mismatches++;
      else cell.badOutputs++;
    }
    cell.results.push({
      ...item,
      status: record ? 'ok' : 'failed',
      attempts,
      ...(record ? {} : { failure }),
      record,
    });
  }
  if (perItem.length > 0) {
    cell.avgOutputTokensPerItem = Math.round(perItem.reduce((a, b) => a + b, 0) / perItem.length);
    cell.maxOutputTokensPerItem = Math.max(...perItem);
  }
  const total = costUsd(model, { inputTokens: cell.inputTokens, outputTokens: cell.outputTokens });
  cell.costPerItem = total === null || items.length === 0 ? null : total / items.length;
  return cell;
}

export async function runSample(opts: {
  items: SampleItem[];
  home: Lang;
  models: string[];
  targets: Lang[];
  call: UsageModelCall;
}): Promise<CellResult[]> {
  const cells: CellResult[] = [];
  for (const model of opts.models) {
    for (const target of opts.targets) {
      cells.push(await runCell(opts.items, opts.home, model, target, opts.call));
    }
  }
  return cells;
}

const COLUMNS = ['target', 'items', 'ok', 'failed', 'kept', 'dropped', 'in_tok', 'out_tok', '$/item'];

export function formatTables(cells: CellResult[]): string {
  const out: string[] = [];
  const models = [...new Set(cells.map((c) => c.model))];
  for (const model of models) {
    const rows = cells
      .filter((c) => c.model === model)
      .map((c) => [
        c.target,
        c.items,
        c.translated,
        c.failures,
        c.kept,
        c.dropped,
        c.inputTokens,
        c.outputTokens,
        c.costPerItem === null ? 'n/a' : `$${c.costPerItem.toFixed(5)}`,
      ].map(String));
    const widths = COLUMNS.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
    const line = (r: string[]) => r.map((v, i) => v.padEnd(widths[i])).join('  ').trimEnd();
    out.push(`Model ${model}`, line(COLUMNS), ...rows.map(line));
    for (const c of cells.filter((x) => x.model === model)) {
      const reasons = Object.entries(c.failureReasons)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([reason, n]) => `${reason} ${n}`);
      out.push(`${c.target} failures by reason: ${reasons.length ? reasons.join(', ') : 'none'}`);
      out.push(`${c.target} output tokens per item: avg ${c.avgOutputTokensPerItem}, max ${c.maxOutputTokensPerItem}`);
    }
    if (!(model in PRICES_USD_PER_MTOK)) {
      out.push(`Note: no price for ${model} in the price table, so tokens only (add it to PRICES_USD_PER_MTOK).`);
    }
    out.push('');
  }
  out.push(
    `Cost = (input tokens x input price + output tokens x output price) / items tried; failed items and retries are included. Prices are taken from the claude-api skill's model table (cached ${PRICES_CHECKED}), not verified against live pricing.`,
  );
  return out.join('\n');
}

// <root>/<model>/<target>/NN.json, one file per item, in feed order.
export function writeRecords(root: string, cells: CellResult[]): void {
  for (const cell of cells) {
    const dir = join(root, cell.model, cell.target);
    mkdirSync(dir, { recursive: true });
    cell.results.forEach((r, i) => {
      writeFileSync(join(dir, `${String(i + 1).padStart(2, '0')}.json`), JSON.stringify(r, null, 2) + '\n');
    });
  }
}

export interface Args {
  // Exactly one of source and feedUrl is set.
  source?: string;
  feedUrl?: string;
  fullText: boolean;
  items: number;
  targets: Lang[];
  models: string[];
}

// A stand-in Source for sampling a feed that is not in SOURCES. Never stored or approved.
export function feedSource(feedUrl: string, fullText: boolean): Source {
  return {
    id: 'feed-url',
    name: feedUrl,
    homeLang: HOME_LANGS[0],
    feedUrl,
    licence: 'unchecked (cost sample only)',
    licenceUrl: '',
    attribution: '',
    fullText,
    approved: false,
  };
}

const list = (v: string) => v.split(',').map((s) => s.trim()).filter(Boolean);
const BOOLEAN_FLAGS = new Set(['full-text']);

export function parseArgs(argv: string[]): Args {
  const flags = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (!key.startsWith('--')) throw new Error(`Bad argument: ${key}`);
    const name = key.slice(2);
    if (BOOLEAN_FLAGS.has(name)) {
      flags.set(name, 'true');
      continue;
    }
    if (argv[i + 1] === undefined) throw new Error(`Missing value for ${key}`);
    flags.set(name, argv[++i]);
  }
  const source = flags.get('source');
  const feedUrl = flags.get('feed-url');
  if (!source === !feedUrl) throw new Error('Give exactly one of --source <id> and --feed-url <http(s) url>');
  if (feedUrl !== undefined && !isHttpUrl(feedUrl)) throw new Error('--feed-url must be an http(s) URL');
  const fullText = flags.has('full-text');
  if (fullText && source) throw new Error('--full-text only goes with --feed-url (a --source entry says it itself)');
  const models = list(flags.get('models') ?? '');
  if (models.length === 0) throw new Error('--models <id,id> is required');
  const items = flags.has('items') ? Number(flags.get('items')) : 20;
  if (!Number.isInteger(items) || items < 1) throw new Error('--items must be a whole number, 1 or more');
  const targets = flags.has('targets') ? list(flags.get('targets')!) : [...TARGET_LANGS];
  const unknown = targets.filter((t) => !(TARGET_LANGS as string[]).includes(t));
  if (targets.length === 0 || unknown.length > 0) {
    throw new Error(`Unknown target language: ${unknown.join(', ') || '(none given)'}. Known: ${TARGET_LANGS.join(', ')}`);
  }
  return { source, feedUrl, fullText, items, targets: targets as Lang[], models };
}
