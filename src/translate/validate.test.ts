import { describe, expect, it } from 'vitest';
import type { Pos } from '@/core/types';
import type { ModelOutputT } from './schema';
import { RecordMismatch, toRecord } from './validate';

const h = 'Bank raises rates';
const b = 'The bank said "rates will rise" in 2026. Rates matter.';

type Cand = ModelOutputT['sentences'][number]['candidates'][number];
const cand = (sourceText: string, over: Partial<Cand> = {}): Cand => ({
  sourceText,
  occurrence: 0,
  lemma: 'Bank',
  meaning: 'bank',
  display: 'Bank',
  pos: 'noun',
  confident: true,
  ...over,
});
type Tok = ModelOutputT['sentences'][number]['translation'][number];
const tok = (text: string, lemma: string | null = null, meaning: string | null = null, pos: Pos | null = null): Tok => ({
  text,
  lemma,
  meaning,
  pos,
});

function out(bodyCands: Cand[] = [], bodyTranslation: Tok[] = [tok('Die Bank sagte')]): ModelOutputT {
  return {
    sentences: [
      { part: 'headline', source: h, candidates: [], translation: [tok('Bank erhöht Zinsen')] },
      {
        part: 'body',
        source: 'The bank said "rates will rise" in 2026.',
        candidates: bodyCands,
        translation: bodyTranslation,
      },
      { part: 'body', source: 'Rates matter.', candidates: [], translation: [tok('Zinsen zählen')] },
    ],
  };
}
const cands = (o: ModelOutputT) => toRecord(o, h, b, 'de').sentences[1].candidates;

describe('toRecord', () => {
  it('computes offsets from sourceText and occurrence', () => {
    const [c] = cands(out([cand('bank')]));
    expect(c).toMatchObject({ start: 4, end: 8, display: 'Bank', confident: true });
    expect(c.word).toMatchObject({ lemma: 'Bank', meaning: 'bank', pos: 'noun' });
    expect(c.word.rank).not.toBeNull();
  });

  it('uses the occurrence-th match at word boundaries', () => {
    const o = out();
    o.sentences[1].source = 'A bank near a bank, not a banker.';
    o.sentences[1].candidates = [cand('bank', { occurrence: 1 })];
    const body = 'A bank near a bank, not a banker. Rates matter.';
    const [c] = toRecord(o, h, body, 'de').sentences[1].candidates;
    expect(c.start).toBe(14);
    // 'banker' must not count as a match of 'bank'
    o.sentences[1].candidates = [cand('bank', { occurrence: 2 })];
    expect(toRecord(o, h, body, 'de').sentences[1].candidates).toEqual([]);
  });

  it('record mismatch when sentences do not rebuild the body', () => {
    const altered = out();
    altered.sentences[2].source = 'Rates matter a lot.';
    expect(() => toRecord(altered, h, b, 'de')).toThrow(RecordMismatch);
  });

  it('record mismatch when sentences do not rebuild the headline', () => {
    const altered = out();
    altered.sentences[0].source = 'Bank raises interest';
    expect(() => toRecord(altered, h, b, 'de')).toThrow(RecordMismatch);
  });

  it('whitespace differences are tolerated', () => {
    expect(() => toRecord(out(), '  Bank   raises\nrates ', 'The bank said "rates will rise"  in 2026.\n Rates   matter.', 'de')).not.toThrow();
  });

  it('drops candidate not found in the sentence, keeps the others', () => {
    const r = cands(out([cand('cat'), cand('bank'), cand('said', { lemma: 'sagen', meaning: 'say', pos: 'verb' })]));
    expect(r.map((c) => c.word.lemma)).toEqual(['Bank', 'sagen']);
  });

  it('drops overlapping candidate', () => {
    const o = out();
    o.sentences[1].source = 'The central bank said so.';
    o.sentences[1].candidates = [cand('central bank', { lemma: 'Zentralbank' }), cand('bank')];
    const body = 'The central bank said so. Rates matter.';
    const r = toRecord(o, h, body, 'de').sentences[1].candidates;
    expect(r).toHaveLength(1);
    expect(r[0].word.lemma).toBe('Zentralbank');
  });

  it('drops candidate containing a digit', () => {
    expect(cands(out([cand('2026', { lemma: 'Jahr' })]))).toEqual([]);
  });

  it('drops candidate inside quotation marks', () => {
    const r = cands(out([cand('rise', { lemma: 'steigen', pos: 'verb' }), cand('bank')]));
    expect(r.map((c) => c.word.lemma)).toEqual(['Bank']);
  });

  it('drops candidate inside typographic quotation marks', () => {
    const o = out();
    o.sentences[1].source = 'He said “rates will rise” and «more» too.';
    o.sentences[1].candidates = [cand('rise'), cand('more'), cand('too')];
    const body = 'He said “rates will rise” and «more» too. Rates matter.';
    const r = toRecord(o, h, body, 'de').sentences[1].candidates;
    expect(r.map((c) => c.start)).toEqual([body.indexOf('too')]);
  });

  it('name tokens in the translation carry no word', () => {
    const o = out([], [
      tok('Die '),
      tok('Bank', 'Bank', 'bank', 'noun'),
      tok(' von '),
      tok('England', 'England', 'England', 'name'),
      tok('.'),
      tok('x', null, 'x', 'noun'),
    ]);
    const t = toRecord(o, h, b, 'de').sentences[1].translation;
    expect(t.map((x) => x.word?.lemma ?? null)).toEqual([null, 'Bank', null, null, null, null]);
    expect(t[1].word).toMatchObject({ meaning: 'bank', pos: 'noun' });
  });

  describe('quotations across sentences', () => {
    const run = (sources: string[], cs: Cand[][]) => {
      const o: ModelOutputT = {
        sentences: sources.map((source, i) => ({
          part: 'body' as const,
          source,
          candidates: cs[i],
          translation: [],
        })),
      };
      o.sentences.unshift({ part: 'headline', source: h, candidates: [], translation: [] });
      return toRecord(o, h, sources.join(' '), 'de').sentences.slice(1).map((s) => s.candidates.map((c) => c.word.lemma));
    };

    it('drops candidates inside a quotation spanning two sentences', () => {
      const r = run(
        ['He said "Rates will rise.', 'Banks will fail." Then left.'],
        [[cand('Rates', { lemma: 'R' }), cand('said', { lemma: 'S' })], [cand('Banks', { lemma: 'B' }), cand('left', { lemma: 'L' })]],
      );
      expect(r).toEqual([['S'], ['L']]);
    });

    it('an unpaired mark opens nothing', () => {
      const r = run(['He said "Rates will rise.', 'Banks will fail.'], [[cand('Rates', { lemma: 'R' })], [cand('Banks', { lemma: 'B' })]]);
      expect(r).toEqual([['R'], ['B']]);
    });

    it('single typographic quotes: an apostrophe inside a word neither opens nor closes', () => {
      const r = run(
        ['He said ‘I don’t trust the government’ and left.'],
        [[cand('government', { lemma: 'G' }), cand('left', { lemma: 'L' })]],
      );
      expect(r).toEqual([['L']]);
    });

    it("straight single quotes count as a quotation; bank's does not", () => {
      const r = run(
        ["The bank's chief said 'I don't trust the government' and left."],
        [[cand('chief', { lemma: 'C' }), cand('government', { lemma: 'G' }), cand('left', { lemma: 'L' })]],
      );
      expect(r).toEqual([['C', 'L']]);
    });

    it("apostrophes alone open nothing: the students' plan, the bank's chief", () => {
      const r = run(
        ["The students' plan and the bank's chief agreed."],
        [[cand('plan', { lemma: 'P' }), cand('chief', { lemma: 'C' }), cand('agreed', { lemma: 'A' })]],
      );
      expect(r).toEqual([['P', 'C', 'A']]);
    });

    it('German „…“ quotations are protected', () => {
      const r = run(['Er sagte „die Regierung lügt“ und ging.'], [[cand('Regierung', { lemma: 'R' }), cand('ging', { lemma: 'G' })]]);
      expect(r).toEqual([['G']]);
    });

    it('drops a candidate straddling a quotation boundary', () => {
      const r = run(['He said "rates will rise" soon.'], [[cand('said "rates', { lemma: 'X' }), cand('soon', { lemma: 'Y' })]]);
      expect(r).toEqual([['Y']]);
    });
  });
});
