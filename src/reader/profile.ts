import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Lang } from '@/core/types';
import { HOME_LANGS, TARGET_LANGS } from '@/config/languages';
import { db as defaultDb } from '@/db/client';
import { profiles, userSources } from '@/db/schema';
import { approvedFor, SOURCES, type Source } from '@/feeds/sources';

type Db = typeof defaultDb;

export interface ProfileData {
  homeLang: Lang;
  targetLang: Lang;
  sourceIds: string[];
}

export class ProfileError extends Error {}

export const ProfileInput = z.object({
  homeLang: z.string(),
  targetLang: z.string(),
  sourceIds: z.array(z.string()),
});

export async function saveProfile(
  userId: string,
  input: unknown,
  database: Db = defaultDb,
  sources: Source[] = SOURCES,
): Promise<void> {
  const parsed = ProfileInput.safeParse(input);
  if (!parsed.success) throw new ProfileError('Please fill in every field.');
  const { homeLang, targetLang } = parsed.data;
  const sourceIds = [...new Set(parsed.data.sourceIds)];

  if (!HOME_LANGS.includes(homeLang)) throw new ProfileError('That home language is not available.');
  if (!TARGET_LANGS.includes(targetLang)) throw new ProfileError('That language is not available to learn.');
  if (targetLang === homeLang) throw new ProfileError('Choose a language different from your own.');
  if (sourceIds.length === 0) throw new ProfileError('Choose at least one source.');
  const approved = new Set(approvedFor(sources, homeLang).map((s) => s.id));
  if (!sourceIds.every((id) => approved.has(id))) throw new ProfileError('One of those sources is not available.');

  await database.transaction(async (tx) => {
    await tx
      .insert(profiles)
      .values({ userId, homeLang, targetLang, lastActiveAt: sql`now()` })
      .onConflictDoUpdate({ target: profiles.userId, set: { homeLang, targetLang, lastActiveAt: sql`now()` } });
    await tx.delete(userSources).where(eq(userSources.userId, userId));
    await tx.insert(userSources).values(sourceIds.map((sourceId) => ({ userId, sourceId })));
  });
}

export async function getProfile(
  userId: string,
  database: Db = defaultDb,
  sources: Source[] = SOURCES,
): Promise<ProfileData | null> {
  const [profile] = await database.select().from(profiles).where(eq(profiles.userId, userId));
  if (!profile) return null;
  const rows = await database.select().from(userSources).where(eq(userSources.userId, userId));
  const approved = new Set(approvedFor(sources, profile.homeLang).map((s) => s.id));
  return {
    homeLang: profile.homeLang,
    targetLang: profile.targetLang,
    sourceIds: rows.map((r) => r.sourceId).filter((id) => approved.has(id)),
  };
}
