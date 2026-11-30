import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { resetTestDb, testDb } from '@/db/testing';
import { profiles, userSources, users } from '@/db/schema';
import { ProfileError } from '@/reader/profile';

const { db, pool } = testDb();
const authMock = vi.hoisted(() => vi.fn());
const saveMock = vi.hoisted(() => vi.fn());
vi.mock('@/auth', () => ({ auth: authMock }));
vi.mock('@/reader/profile', async (orig) => ({
  ...(await orig<typeof import('@/reader/profile')>()),
  saveProfile: saveMock,
}));

import { POST } from './route';

const req = (body: unknown) =>
  new Request('http://localhost/api/profile', { method: 'POST', body: JSON.stringify(body) });

describe('POST /api/profile', () => {
  beforeEach(async () => {
    await resetTestDb();
    await db.insert(users).values([{ id: 'u1' }, { id: 'other' }]);
    authMock.mockReset();
    saveMock.mockReset();
  });
  afterAll(() => pool.end());

  it('signed out: 401 and nothing written', async () => {
    authMock.mockResolvedValue(null);
    const res = await POST(req({ homeLang: 'en', targetLang: 'de', sourceIds: ['a'] }));
    expect(res.status).toBe(401);
    expect(saveMock).not.toHaveBeenCalled();
    expect(await db.select().from(profiles)).toHaveLength(0);
    expect(await db.select().from(userSources)).toHaveLength(0);
  });

  it("signed in: saves for the session's user, ignoring a body userId", async () => {
    authMock.mockResolvedValue({ user: { id: 'u1' } });
    const body = { homeLang: 'en', targetLang: 'de', sourceIds: ['a'], userId: 'other' };
    const res = await POST(req(body));
    expect(res.status).toBe(200);
    expect(saveMock).toHaveBeenCalledTimes(1);
    expect(saveMock.mock.calls[0][0]).toBe('u1');
    expect(await db.select().from(profiles).where(eq(profiles.userId, 'other'))).toHaveLength(0);
  });

  it('ProfileError: 400 with its message', async () => {
    authMock.mockResolvedValue({ user: { id: 'u1' } });
    saveMock.mockRejectedValue(new ProfileError('Choose at least one source.'));
    const res = await POST(req({}));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Choose at least one source.' });
  });
});
