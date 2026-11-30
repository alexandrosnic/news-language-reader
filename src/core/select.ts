import { FLIP_THRESHOLD, NEW_PER_ITEM, NEW_PER_SENTENCE, OFFERED_POOL_LIMIT } from '@/config/tuning';
import { isConfirmed, isDue } from './schedule';
import { wordKey } from './types';
import type {
  Candidate,
  ItemView,
  Segment,
  SentenceRecord,
  SentenceView,
  StoredChoice,
  TranslationRecord,
  WordRef,
  WordState,
} from './types';

export interface SelectInput {
  record: TranslationRecord;
  states: Map<string, WordState>; // this reader, this target language
  stored: StoredChoice | null; // null on first showing
  pooledOfferedCount: number; // reader's states with status 'offered' && pooled
  today: string;
}
export interface SelectResult {
  view: ItemView;
  store: StoredChoice; // to persist (unchanged offers on reopen; flipped may grow)
  newPooled: WordRef[]; // become Offered, pooled: true
  newUnpooled: WordRef[]; // unmet words in flipped sentences: Offered, pooled: false
}

const ELIGIBLE_POS = new Set(['noun', 'verb', 'adj', 'adv']);

function eligible(c: Candidate): boolean {
  return c.confident && ELIGIBLE_POS.has(c.word.pos);
}

// The flip ratio's denominator is every distinct noun/verb/adjective/adverb candidate in the
// sentence, confident or not, so a sentence with unsure words does not flip on a few confirmed ones.
function isFlipped(s: SentenceRecord, index: number, stored: StoredChoice | null, states: Map<string, WordState>): boolean {
  if (stored?.flipped.includes(index)) return true;
  const keys = new Set(s.candidates.filter((c) => ELIGIBLE_POS.has(c.word.pos)).map((c) => wordKey(c.word)));
  if (keys.size === 0) return false;
  let confirmed = 0;
  for (const k of keys) if (isConfirmed(states.get(k))) confirmed++;
  return confirmed / keys.size >= FLIP_THRESHOLD;
}

function byRank(a: Candidate, b: Candidate): number {
  const ra = a.word.rank ?? Infinity;
  const rb = b.word.rank ?? Infinity;
  return ra - rb || a.start - b.start;
}

function pushText(segments: Segment[], text: string): void {
  if (!text) return;
  const last = segments[segments.length - 1];
  if (last?.kind === 'text') last.text += text;
  else segments.push({ kind: 'text', text });
}

export function selectForReader(input: SelectInput): SelectResult {
  const { record, states, stored, pooledOfferedCount, today } = input;
  const flipped = record.sentences.map((s, i) => isFlipped(s, i, stored, states));

  let offers: string[];
  const newPooled: WordRef[] = [];
  if (stored) {
    offers = stored.offers;
  } else {
    const budget = Math.max(0, Math.min(NEW_PER_ITEM, OFFERED_POOL_LIMIT - pooledOfferedCount));
    const picked: { c: Candidate; sentence: number }[] = [];
    const seen = new Set<string>();
    record.sentences.forEach((s, i) => {
      if (flipped[i]) return;
      const options = s.candidates
        .filter((c) => eligible(c) && !states.has(wordKey(c.word)))
        .sort(byRank);
      let taken = 0;
      for (const c of options) {
        const k = wordKey(c.word);
        if (taken >= NEW_PER_SENTENCE) break;
        if (seen.has(k)) continue;
        seen.add(k);
        picked.push({ c, sentence: i });
        taken++;
      }
    });
    const kept = picked
      .map((p, order) => ({ ...p, order }))
      .sort((a, b) => (a.c.word.rank ?? Infinity) - (b.c.word.rank ?? Infinity) || a.sentence - b.sentence)
      .slice(0, budget)
      .sort((a, b) => a.order - b.order);
    offers = kept.map((p) => wordKey(p.c.word));
    for (const p of kept) newPooled.push(p.c.word);
  }
  const offered = new Set(offers);

  const newUnpooled: WordRef[] = [];
  const unpooledSeen = new Set<string>();

  const sentences: SentenceView[] = record.sentences.map((s, i) => {
    const segments: Segment[] = [];
    if (flipped[i]) {
      for (const t of s.translation) {
        if (!t.word) {
          pushText(segments, t.text);
          continue;
        }
        const key = wordKey(t.word);
        const st = states.get(key);
        segments.push({
          kind: 'word',
          text: t.text,
          original: t.word.meaning,
          key,
          lemma: t.word.lemma,
          meaning: t.word.meaning,
          due: isDue(st, today),
        });
        if (!st && !offered.has(key) && !unpooledSeen.has(key)) {
          unpooledSeen.add(key);
          newUnpooled.push(t.word);
        }
      }
    } else {
      let cursor = 0;
      for (const c of [...s.candidates].sort((a, b) => a.start - b.start)) {
        const key = wordKey(c.word);
        const st = states.get(key);
        if (!eligible(c) || c.start < cursor || !(st || offered.has(key))) continue;
        pushText(segments, s.source.slice(cursor, c.start));
        segments.push({
          kind: 'word',
          text: c.display,
          original: s.source.slice(c.start, c.end),
          key,
          lemma: c.word.lemma,
          meaning: c.word.meaning,
          due: isDue(st, today),
        });
        cursor = c.end;
      }
      pushText(segments, s.source.slice(cursor));
    }
    return { part: s.part, flipped: flipped[i], original: s.source, segments };
  });

  const flippedIdx = new Set([...(stored?.flipped ?? []), ...flipped.flatMap((f, i) => (f ? [i] : []))]);
  return {
    view: { sentences },
    store: { offers, flipped: [...flippedIdx].sort((a, b) => a - b) },
    newPooled,
    newUnpooled,
  };
}

export function plainView(headline: string, body: string): ItemView {
  const one = (part: 'headline' | 'body', text: string): SentenceView => ({
    part,
    flipped: false,
    original: text,
    segments: [{ kind: 'text', text }],
  });
  return { sentences: [one('headline', headline), one('body', body)] };
}
