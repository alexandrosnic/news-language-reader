export type Lang = string; // 'en', 'de', ...
export type Pos = 'noun' | 'verb' | 'adj' | 'adv' | 'name' | 'other';
export type Verdict = 'more' | 'got';
export type Status = 'offered' | 'learning' | 'known';
export type Part = 'headline' | 'body';

export interface WordRef {
  lemma: string;
  meaning: string;
  pos: Pos;
  rank: number | null;
}

export function wordKey(w: { lemma: string; meaning: string }): string {
  return `${w.lemma.toLowerCase()}|${w.meaning.toLowerCase()}`;
}

export interface Candidate {
  start: number;
  end: number;
  display: string;
  word: WordRef;
  confident: boolean;
}
export interface TargetToken {
  text: string;
  word: WordRef | null; // null: punctuation, spaces, names, numbers
}
export interface SentenceRecord {
  part: Part;
  source: string;
  candidates: Candidate[];
  translation: TargetToken[];
}
export interface TranslationRecord {
  sentences: SentenceRecord[];
}

export interface WordState {
  key: string;
  lemma: string;
  meaning: string;
  status: Status;
  step: number;
  dueOn: string | null;
  gotItCount: number;
  lastVerdict: Verdict | null;
  pooled: boolean;
}

export type Segment =
  | { kind: 'text'; text: string }
  | {
      kind: 'word';
      text: string;
      original: string;
      key: string;
      lemma: string;
      meaning: string;
      due: boolean;
    };
export interface SentenceView {
  part: Part;
  flipped: boolean;
  original: string;
  segments: Segment[];
}
export interface ItemView {
  sentences: SentenceView[];
}
export interface StoredChoice {
  offers: string[]; // word keys
  flipped: number[]; // sentence indexes
}
