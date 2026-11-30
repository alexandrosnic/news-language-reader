import { beforeEach, describe, expect, it, vi } from 'vitest';

const authMock = vi.hoisted(() => vi.fn());
const verdictMock = vi.hoisted(() => vi.fn());
vi.mock('@/auth', () => ({ auth: authMock }));
vi.mock('@/reader/service', () => ({ recordVerdict: verdictMock }));

import { POST } from './route';

const req = (body: unknown) =>
  new Request('http://localhost/api/words/verdict', { method: 'POST', body: JSON.stringify(body) });
const good = { lemma: 'Regierung', meaning: 'government', verdict: 'got' };

describe('POST /api/words/verdict', () => {
  beforeEach(() => {
    authMock.mockReset();
    verdictMock.mockReset();
  });

  it('signed out: 401 and nothing recorded', async () => {
    authMock.mockResolvedValue(null);
    expect((await POST(req(good))).status).toBe(401);
    expect(verdictMock).not.toHaveBeenCalled();
  });

  it("signed in: records for the session's user, ignoring a body userId", async () => {
    authMock.mockResolvedValue({ user: { id: 'u1' } });
    verdictMock.mockResolvedValue({ key: 'k' });
    const res = await POST(req({ ...good, userId: 'other' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ key: 'k' });
    expect(verdictMock).toHaveBeenCalledWith(
      'u1',
      { lemma: 'Regierung', meaning: 'government' },
      'got',
      new Date().toISOString().slice(0, 10),
    );
  });

  it.each([
    ['bad verdict', { ...good, verdict: 'maybe' }],
    ['missing lemma', { meaning: 'x', verdict: 'got' }],
    ['empty meaning', { ...good, meaning: '' }],
    ['not an object', null],
  ])('%s: 400', async (_n, body) => {
    authMock.mockResolvedValue({ user: { id: 'u1' } });
    expect((await POST(req(body))).status).toBe(400);
    expect(verdictMock).not.toHaveBeenCalled();
  });
});
