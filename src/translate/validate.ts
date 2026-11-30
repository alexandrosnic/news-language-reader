import type { Candidate, Lang, Part, SentenceRecord, TargetToken, TranslationRecord } from '@/core/types';
import type { ModelOutputT } from './schema';
import { rankOf } from './frequency';

export class RecordMismatch extends Error {}

const collapse = (s: string) => s.replace(/\s+/g, ' ').trim();
const isWordChar = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);

// Start of the occurrence-th (0-based) match of `text` in `source` that begins and ends at a word boundary.
function findOccurrence(source: string, text: string, occurrence: number): number {
  if (!text || occurrence < 0) return -1;
  let seen = 0;
  for (let i = source.indexOf(text); i !== -1; i = source.indexOf(text, i + 1)) {
    const end = i + text.length;
    if (isWordChar(source[i - 1]) && isWordChar(text[0])) continue;
    if (isWordChar(source[end]) && isWordChar(text[text.length - 1])) continue;
    if (seen === occurrence) return i;
    seen++;
  }
  return -1;
}

const CLOSERS: Record<string, string> = { '“': '”', '«': '»', '„': '“', '‘': '’', "'": "'" };

// Next `mark` from `from`; a single-quote closer must not be followed by a letter or digit
// (so the apostrophe in don’t or bank's is never the end of a quotation).
function closeOf(source: string, mark: string, from: number, single: boolean): number {
  for (let j = source.indexOf(mark, from); j !== -1; j = source.indexOf(mark, j + 1)) {
    if (!single || !isWordChar(source[j + 1])) return j;
  }
  return -1;
}

// [openIndex, closeIndex] of each pair of quotation marks. An unpaired mark opens nothing.
// A single quote (‘ or ') opens only when not preceded by a letter or digit.
function quotedRanges(source: string): [number, number][] {
  const ranges: [number, number][] = [];
  const straight: number[] = [];
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '"') {
      straight.push(i);
      if (straight.length === 2) {
        ranges.push([straight[0], straight[1]]);
        straight.length = 0;
      }
    } else if (c in CLOSERS) {
      const single = c === '‘' || c === "'";
      if (single && isWordChar(source[i - 1])) continue;
      const close = closeOf(source, CLOSERS[c], i + 1, single);
      if (close !== -1) {
        ranges.push([i, close]);
        i = close;
      }
    }
  }
  return ranges;
}

// `quoted` and `base` are in the coordinates of the whole part (its sentences joined with single
// spaces), so a quotation can span sentences. A candidate touching a quotation at all is dropped.
function keptCandidates(
  sentence: ModelOutputT['sentences'][number],
  target: Lang,
  quoted: [number, number][],
  base: number,
): Candidate[] {
  const { source } = sentence;
  const kept: Candidate[] = [];
  for (const c of sentence.candidates) {
    if (!c.lemma.trim() || !c.meaning.trim() || !c.display.trim()) continue;
    if (/\d/.test(c.sourceText)) continue;
    const start = findOccurrence(source, c.sourceText, c.occurrence);
    if (start === -1) continue;
    const end = start + c.sourceText.length;
    if (kept.some((k) => start < k.end && k.start < end)) continue;
    if (quoted.some(([open, close]) => base + start <= close && open < base + end)) continue;
    kept.push({
      start,
      end,
      display: c.display,
      word: { lemma: c.lemma, meaning: c.meaning, pos: c.pos, rank: rankOf(target, c.lemma) },
      confident: c.confident,
    });
  }
  return kept.sort((a, b) => a.start - b.start);
}

function tokens(sentence: ModelOutputT['sentences'][number], target: Lang): TargetToken[] {
  return sentence.translation.map((t) => ({
    text: t.text,
    word:
      t.lemma && t.meaning && t.pos && t.pos !== 'name'
        ? { lemma: t.lemma, meaning: t.meaning, pos: t.pos, rank: rankOf(target, t.lemma) }
        : null,
  }));
}

const partText = (out: ModelOutputT, part: Part) =>
  out.sentences
    .filter((s) => s.part === part)
    .map((s) => s.source)
    .join(' ');

export function toRecord(
  out: ModelOutputT,
  headline: string,
  body: string,
  target: Lang,
): TranslationRecord {
  for (const [part, original] of [
    ['headline', headline],
    ['body', body],
  ] as const) {
    if (collapse(partText(out, part)) !== collapse(original)) {
      throw new RecordMismatch(`${part} sentences do not rebuild the original text`);
    }
  }
  const quoted = {
    headline: quotedRanges(partText(out, 'headline')),
    body: quotedRanges(partText(out, 'body')),
  };
  const offsets = { headline: 0, body: 0 };
  const sentences: SentenceRecord[] = out.sentences.map((s) => {
    const base = offsets[s.part];
    offsets[s.part] += s.source.length + 1;
    return {
      part: s.part,
      source: s.source,
      candidates: keptCandidates(s, target, quoted[s.part], base),
      translation: tokens(s, target),
    };
  });
  return { sentences };
}
