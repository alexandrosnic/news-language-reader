import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Lang } from '@/core/types';

// One list per language, loaded on first use. null = no list for that language.
const lists = new Map<Lang, Map<string, number> | null>();

function load(lang: Lang): Map<string, number> | null {
  if (!/^[a-z]{2,3}$/.test(lang)) return null;
  let text: string;
  try {
    text = readFileSync(join(process.cwd(), 'data', 'frequency', `${lang}.txt`), 'utf8');
  } catch {
    return null;
  }
  const ranks = new Map<string, number>();
  let rank = 0;
  for (const line of text.split('\n')) {
    const word = line.trim().toLowerCase();
    if (!word) continue;
    rank++;
    if (!ranks.has(word)) ranks.set(word, rank);
  }
  return ranks;
}

// 1 = most common. Case-insensitive. null when the language has no list or the word is not in it.
export function rankOf(lang: Lang, lemma: string): number | null {
  if (!lists.has(lang)) lists.set(lang, load(lang));
  return lists.get(lang)?.get(lemma.trim().toLowerCase()) ?? null;
}
