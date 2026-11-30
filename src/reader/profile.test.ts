import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { resetTestDb, testDb } from '@/db/testing';
import { profiles, users, wordStates } from '@/db/schema';
import type { Source } from '@/feeds/sources';
import { getProfile, ProfileError, saveProfile } from './profile';

const { db, pool } = testDb();

const src = (id: string, over: Partial<Source> = {}): Source => ({
  id,
  name: id,
  homeLang: 'en',
  feedUrl: 'https://example.com/feed',
  licence: 'CC BY 4.0',
  licenceUrl: 'https://example.com/licence',
  attribution: id,
  fullText: true,
  approved: true,
  ...over,
});
const list = [src('a'), src('b'), src('draft', { approved: false })];
const input = { homeLang: 'en', targetLang: 'de', sourceIds: ['a'] };

describe('profile', () => {
  beforeEach(async () => {
    await resetTestDb();
    await db.insert(users).values({ id: 'u1' });
  });
  afterAll(() => pool.end());

  it('saving a profile marks the reader active', async () => {
    await saveProfile('u1', input, db, list);
    const [p] = await db.select().from(profiles);
    expect(p.lastActiveAt).not.toBeNull();
  });

  it('saves and reads back a profile', async () => {
    expect(await getProfile('u1', db, list)).toBeNull();
    await saveProfile('u1', { ...input, sourceIds: ['a', 'b'] }, db, list);
    const p = await getProfile('u1', db, list);
    expect(p).toMatchObject({ homeLang: 'en', targetLang: 'de' });
    expect(p?.sourceIds.sort()).toEqual(['a', 'b']);
    await saveProfile('u1', { ...input, sourceIds: ['b'] }, db, list);
    expect((await getProfile('u1', db, list))?.sourceIds).toEqual(['b']);
  });

  it('rejects target equal to home', async () => {
    await expect(saveProfile('u1', { ...input, targetLang: 'en' }, db, list)).rejects.toBeInstanceOf(ProfileError);
    await expect(saveProfile('u1', { ...input, targetLang: 'xx' }, db, list)).rejects.toBeInstanceOf(ProfileError);
    await expect(saveProfile('u1', { ...input, homeLang: 'xx' }, db, list)).rejects.toBeInstanceOf(ProfileError);
    expect(await getProfile('u1', db, list)).toBeNull();
  });

  it('rejects unknown or unapproved source', async () => {
    await expect(saveProfile('u1', { ...input, sourceIds: ['nope'] }, db, list)).rejects.toBeInstanceOf(ProfileError);
    await expect(saveProfile('u1', { ...input, sourceIds: ['a', 'draft'] }, db, list)).rejects.toBeInstanceOf(ProfileError);
    expect(await getProfile('u1', db, list)).toBeNull();
  });

  it('rejects empty source list', async () => {
    await expect(saveProfile('u1', { ...input, sourceIds: [] }, db, list)).rejects.toBeInstanceOf(ProfileError);
    await expect(saveProfile('u1', { homeLang: 'en' }, db, list)).rejects.toBeInstanceOf(ProfileError);
  });

  it('changing target language keeps existing word states', async () => {
    await saveProfile('u1', input, db, list);
    await db.insert(wordStates).values({
      userId: 'u1',
      targetLang: 'de',
      wordKey: 'haus',
      lemma: 'Haus',
      meaning: 'house',
      status: 'offered',
    });
    await saveProfile('u1', { ...input, targetLang: 'fr' }, db, list);
    expect((await getProfile('u1', db, list))?.targetLang).toBe('fr');
    const rows = await db.select().from(wordStates).where(eq(wordStates.userId, 'u1'));
    expect(rows).toHaveLength(1);
    expect(rows[0].targetLang).toBe('de');
  });
});
