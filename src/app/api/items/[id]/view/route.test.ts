import { beforeEach, describe, expect, it, vi } from 'vitest';

const authMock = vi.hoisted(() => vi.fn());
const viewMock = vi.hoisted(() => vi.fn());
vi.mock('@/auth', () => ({ auth: authMock }));
vi.mock('@/reader/service', () => {
  class ItemNotFound extends Error {}
  return { viewItem: viewMock, ItemNotFound };
});

import { ItemNotFound } from '@/reader/service';
import { POST } from './route';

const ID = '3f1e2d4c-0000-4000-8000-000000000001';
const call = (id: string) =>
  POST(new Request(`http://localhost/api/items/${id}/view`, { method: 'POST' }), { params: Promise.resolve({ id }) });

describe('POST /api/items/:id/view', () => {
  beforeEach(() => {
    authMock.mockReset();
    viewMock.mockReset();
  });

  it('signed out: 401 and nothing recorded', async () => {
    authMock.mockResolvedValue(null);
    expect((await call(ID)).status).toBe(401);
    expect(viewMock).not.toHaveBeenCalled();
  });

  it("signed in: views for the session's user with today's UTC date", async () => {
    authMock.mockResolvedValue({ user: { id: 'u1' } });
    viewMock.mockResolvedValue({ sentences: [] });
    const res = await call(ID);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sentences: [] });
    expect(viewMock).toHaveBeenCalledWith('u1', ID, new Date().toISOString().slice(0, 10));
  });

  it('an item that is missing or not the reader\'s: 404', async () => {
    authMock.mockResolvedValue({ user: { id: 'u1' } });
    viewMock.mockRejectedValue(new ItemNotFound('x'));
    const res = await call(ID);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'No such item.' });
  });

  it('an id that is not a uuid is a 404', async () => {
    authMock.mockResolvedValue({ user: { id: 'u1' } });
    expect((await call('nope')).status).toBe(404);
    expect(viewMock).not.toHaveBeenCalled();
  });
});
