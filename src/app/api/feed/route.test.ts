import { beforeEach, describe, expect, it, vi } from 'vitest';

const authMock = vi.hoisted(() => vi.fn());
const feedMock = vi.hoisted(() => vi.fn());
vi.mock('@/auth', () => ({ auth: authMock }));
vi.mock('@/reader/service', async (orig) => ({
  ...(await orig<typeof import('@/reader/service')>()),
  getFeed: feedMock,
}));

import { GET } from './route';

describe('GET /api/feed', () => {
  beforeEach(() => {
    authMock.mockReset();
    feedMock.mockReset();
  });

  it('signed out: 401 and no query', async () => {
    authMock.mockResolvedValue(null);
    expect((await GET(new Request('http://localhost/api/feed'))).status).toBe(401);
    expect(feedMock).not.toHaveBeenCalled();
  });

  it('signed in: returns the entries for the session user, passing the cursor on', async () => {
    authMock.mockResolvedValue({ user: { id: 'u1' } });
    feedMock.mockResolvedValue([{ itemId: 'i' }]);
    const cursor = Buffer.from('2026-11-05T00:00:00.000Z|3f1e2d4c-0000-4000-8000-000000000001').toString('base64url');
    const res = await GET(new Request(`http://localhost/api/feed?before=${cursor}`));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ itemId: 'i' }]);
    expect(feedMock).toHaveBeenCalledWith('u1', cursor);
  });

  it('a malformed cursor is a 400', async () => {
    authMock.mockResolvedValue({ user: { id: 'u1' } });
    expect((await GET(new Request('http://localhost/api/feed?before=nope'))).status).toBe(400);
    expect(feedMock).not.toHaveBeenCalled();
  });
});
