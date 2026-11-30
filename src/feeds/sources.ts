import type { Lang } from '@/core/types';

export interface Source {
  id: string;
  name: string;
  homeLang: Lang;
  feedUrl: string;
  licence: string;
  licenceUrl: string;
  attribution: string;
  fullText: boolean;
  approved: boolean;
}

// Candidates only: the product owner approves sources later (approved stays false until then).
export const SOURCES: Source[] = [
  {
    id: 'wikinews-en',
    name: 'Wikinews (English)',
    homeLang: 'en',
    // TODO: verify. Wikinews:Syndication (checked 2026-11-30) still lists
    // https://en.wikinews.org/w/index.php?title=Special:NewsFeed&feed=rss&categories=Published&notcategories=No%20publish%7CArchived%7cAutoArchived%7cdisputed&namespace=0&count=15&ordermethod=categoryadd&stablepages=only
    // but the live site answers "No such special page" for Special:NewsFeed, so no working
    // feed address is confirmed. fullText is likewise unconfirmed (false is a placeholder).
    feedUrl: 'TODO: verify',
    // Wikinews:Copyright (checked 2026-11-30): articles after 2024-12-16 are CC BY 4.0
    // (earlier ones CC BY 2.5); the page says the work "may be attributed to 'Wikinews'".
    // Images can carry different terms.
    licence: 'Creative Commons Attribution 4.0 (CC BY 4.0)',
    licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
    attribution: 'Wikinews',
    fullText: false,
    approved: false,
  },
];

export function approvedFor(sources: Source[], homeLang: Lang): Source[] {
  return sources.filter((s) => s.approved && s.homeLang === homeLang);
}

export function sourcesFor(homeLang: Lang): Source[] {
  return approvedFor(SOURCES, homeLang);
}

export function getSource(id: string): Source | undefined {
  return SOURCES.find((s) => s.id === id);
}
