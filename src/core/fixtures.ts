import type { Candidate, Part, Pos, SentenceRecord, TargetToken, WordState } from './types';

// sent('The government said so.', [['government', 'Regierung', 10], ['said', 'sagte', 40, 'verb']])
// builds a SentenceRecord: candidates located by first indexOf, lemma = display,
// meaning = the English word, pos default 'noun', confident true,
// translation = one TargetToken per candidate joined by spaces plus a final '.' token.
export function sent(
  source: string,
  words: [en: string, target: string, rank: number | null, pos?: Pos][],
  opts: { part?: Part; lowConfidence?: string[] } = {},
): SentenceRecord {
  const candidates: Candidate[] = [];
  const translation: TargetToken[] = [];
  words.forEach(([en, target, rank, pos = 'noun'], i) => {
    const start = source.indexOf(en);
    const word = { lemma: target, meaning: en, pos, rank };
    candidates.push({
      start,
      end: start + en.length,
      display: target,
      word,
      confident: !(opts.lowConfidence ?? []).includes(en),
    });
    if (i > 0) translation.push({ text: ' ', word: null });
    translation.push({ text: target, word });
  });
  translation.push({ text: '.', word: null });
  return { part: opts.part ?? 'body', source, candidates, translation };
}

export function state(key: string, over: Partial<WordState> = {}): WordState {
  const [lemma, meaning] = key.split('|');
  return {
    key,
    lemma,
    meaning,
    status: 'learning',
    step: 1,
    dueOn: '2099-01-01',
    gotItCount: 1,
    lastVerdict: 'got',
    pooled: true,
    ...over,
  };
}
