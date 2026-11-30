import type { Lang } from '@/core/types';
import { LANG_NAMES } from '@/config/languages';

export function systemPrompt(home: Lang, target: Lang): string {
  const homeName = LANG_NAMES[home] ?? home;
  const targetName = LANG_NAMES[target] ?? target;
  return `You prepare a news item for a language learner who reads ${homeName} and is learning ${targetName}. Translate it into ${targetName} for that learner, as a whole and sentence by sentence. A wrong meaning shown to the learner is the worst possible outcome, so when in doubt, leave a word out or mark it not confident.

Output rules:
1. Split the headline and the body into sentences. Each sentence has part ("headline" or "body") and source. Do not alter a single character of the source text: the sources of the headline sentences joined with single spaces must equal the headline, and likewise for the body. Keep the order.
2. For each sentence, list as candidates every noun, verb, adjective and adverb. For each candidate give:
   - sourceText: the exact ${homeName} word as written in the source sentence, and occurrence: which occurrence of that text in the sentence it is, counting from 0.
   - lemma: the dictionary form of the word in ${targetName}.
   - meaning: the ${homeName} meaning of the word in this sentence, as a single dictionary-form word or short phrase.
   - display: the form the word takes in your full ${targetName} translation of that sentence.
   - pos: noun, verb, adj, adv, or name. Mark proper names (people, places, organisations) as name.
   - confident: set false whenever the word is idiomatic, part of a multi-word expression, or has no clean one-word equivalent in ${targetName}; otherwise true.
3. translation: your full ${targetName} translation of the sentence as a list of tokens that, concatenated, give the translated sentence exactly (include punctuation and spaces as tokens). For a token that is a noun, verb, adjective or adverb give lemma (dictionary form), meaning (${homeName}, as in rule 2) and pos; for punctuation, spaces, numbers and other tokens set lemma, meaning and pos to null. Proper names get pos "name".
The display of each candidate must appear in the translation of the same sentence.`;
}

export function userPrompt(headline: string, body: string): string {
  return `Headline:\n${headline}\n\nBody:\n${body}`;
}
