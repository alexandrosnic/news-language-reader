import { HOME_LANGS } from '@/config/languages';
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
const SOURCE_CANDIDATES: Source[] = [
  {
    id: 'wikinews-en',
    name: 'Wikinews (English)',
    homeLang: 'en',
    // No working feed. Checked 2026-11-30: the documented Special:NewsFeed address answers 404, and
    // Wikinews went read-only on 2026-05-04 (Wikinews:Closure of Wikinews); the newest published
    // article is dated 2026-05-03. It has no current news, so it does not meet the "current news" bar.
    // See docs/launch/sources.md. fullText is therefore unconfirmed (false is a placeholder).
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

// Fixture for the end-to-end test only: present when NLR_E2E=1, never in production.
const E2E_SOURCE: Source = {
  id: 'e2e-test',
  name: 'E2E Test Source (fake)',
  homeLang: HOME_LANGS[0],
  feedUrl: 'about:blank',
  licence: 'Fake licence for tests',
  licenceUrl: 'about:blank',
  attribution: 'Fake attribution for tests',
  fullText: false,
  approved: true,
};

export const SOURCES: Source[] = [
  ...SOURCE_CANDIDATES,
  ...(process.env.NLR_E2E === '1' ? [E2E_SOURCE] : []),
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
