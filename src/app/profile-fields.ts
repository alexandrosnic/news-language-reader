import { HOME_LANGS, LANG_NAMES, TARGET_LANGS } from '@/config/languages';
import { sourcesFor } from '@/feeds/sources';

// Props shared by onboarding and settings for ProfileForm.
export function formOptions() {
  const named = (codes: string[]) => codes.map((code) => ({ code, name: LANG_NAMES[code] ?? code }));
  return {
    homeLangs: named(HOME_LANGS),
    targetLangs: named(TARGET_LANGS),
    sourcesByHome: Object.fromEntries(
      HOME_LANGS.map((h) => [h, sourcesFor(h).map((s) => ({ id: s.id, name: s.name, licence: s.licence }))]),
    ),
  };
}
