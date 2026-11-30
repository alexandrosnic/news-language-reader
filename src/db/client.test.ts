import { afterEach, describe, expect, it, vi } from 'vitest';

describe('db client', () => {
  const saved = process.env.DATABASE_URL;
  afterEach(() => {
    process.env.DATABASE_URL = saved;
    vi.resetModules();
  });

  it('importing without DATABASE_URL is fine; first use throws a clear error', async () => {
    delete process.env.DATABASE_URL;
    vi.resetModules();
    const { db } = await import('./client');
    const { users } = await import('./schema');
    // Drizzle wraps a failed query; the clear message is the error itself or its cause.
    const said = (e: unknown) => {
      const err = e as Error & { cause?: Error };
      return `${err.message} ${err.cause?.message ?? ''}`;
    };
    expect(said(await db.select().from(users).catch((e) => e))).toContain('DATABASE_URL is not set');
    expect(said(await db.transaction(async () => {}).catch((e) => e))).toContain('DATABASE_URL is not set');
  });
});
