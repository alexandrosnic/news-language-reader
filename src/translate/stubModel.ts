import type { ModelOutputT } from './schema';

// Test helper: a model stand-in that answers any headline/body with a well-formed output.
// Each part is one sentence; its first whole word of four or more letters is a confident noun.
const WORD = /(?<![\p{L}\p{N}])\p{L}{4,}(?![\p{L}\p{N}])/u;

function sentence(part: 'headline' | 'body', source: string): ModelOutputT['sentences'][number] {
  const word = source.match(WORD)?.[0];
  return {
    part,
    source,
    candidates: word
      ? [
          {
            sourceText: word,
            occurrence: 0,
            lemma: `X${word.toLowerCase()}`,
            meaning: word.toLowerCase(),
            display: `X${word.toLowerCase()}`,
            pos: 'noun',
            confident: true,
          },
        ]
      : [],
    translation: [{ text: `T ${source}`, lemma: null, meaning: null, pos: null }],
  };
}

export function stubOutput({ headline, body }: { headline: string; body: string }): ModelOutputT {
  return { sentences: [sentence('headline', headline), sentence('body', body)] };
}
