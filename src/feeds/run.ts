import { approvedFor, SOURCES, type Source } from './sources';
import { HOME_LANGS } from '@/config/languages';
import type { Lang } from '@/core/types';
import { activePairs, itemsToTranslate } from './plan';
import { ingestSource } from './ingest';
import { translateItem } from '@/translate/translate';

export interface PassDeps {
  sources: Source[];
  ingest: typeof ingestSource;
  pairs: (now: Date) => Promise<{ sourceId: string; targetLang: Lang }[]>;
  pending: (sourceId: string, targetLang: Lang, now: Date) => Promise<string[]>;
  translate: (itemId: string, target: Lang) => Promise<'ok' | 'failed' | 'fresh'>;
  log: (line: string) => void;
}

const defaultDeps = (): PassDeps => ({
  sources: HOME_LANGS.flatMap((lang) => approvedFor(SOURCES, lang)),
  ingest: ingestSource,
  pairs: (now) => activePairs(now),
  pending: (sourceId, targetLang, now) => itemsToTranslate(sourceId, targetLang, now),
  translate: (itemId, target) => translateItem(itemId, target),
  log: (line) => console.log(line),
});

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

// One pass: ingest every approved source, then translate for each active pair.
// A failure in one source or one item is logged and does not stop the pass.
// Returns true when anything errored or threw.
export async function runPass(overrides: Partial<PassDeps> = {}, now: Date = new Date()): Promise<boolean> {
  const deps = { ...defaultDeps(), ...overrides };
  let failed = false;

  deps.log(`ingest: ${deps.sources.length} sources`);
  for (const source of deps.sources) {
    try {
      const c = await deps.ingest(source);
      if (c.errors > 0) failed = true;
      deps.log(
        `source ${source.id}: ${c.inserted} inserted, ${c.updated} updated, ${c.skipped} skipped, ${c.errors} errors`,
      );
    } catch (err) {
      failed = true;
      deps.log(`source ${source.id}: failed: ${message(err)}`);
    }
  }

  let pairs: { sourceId: string; targetLang: Lang }[] = [];
  try {
    pairs = await deps.pairs(now);
  } catch (err) {
    failed = true;
    deps.log(`pairs: failed: ${message(err)}`);
  }
  deps.log(`translate: ${pairs.length} pairs`);

  for (const { sourceId, targetLang } of pairs) {
    const counts = { ok: 0, failed: 0, fresh: 0, threw: 0 };
    try {
      for (const id of await deps.pending(sourceId, targetLang, now)) {
        try {
          counts[await deps.translate(id, targetLang)]++;
        } catch (err) {
          counts.threw++;
          deps.log(`pair ${sourceId}/${targetLang}: item ${id} threw: ${message(err)}`);
        }
      }
    } catch (err) {
      failed = true;
      deps.log(`pair ${sourceId}/${targetLang}: failed: ${message(err)}`);
    }
    // A model-level 'failed' result is retried later by design; only thrown errors fail the pass.
    if (counts.threw > 0) failed = true;
    deps.log(
      `pair ${sourceId}/${targetLang}: ${counts.ok} ok, ${counts.failed} failed, ${counts.fresh} fresh, ${counts.threw} threw`,
    );
  }
  return failed;
}
