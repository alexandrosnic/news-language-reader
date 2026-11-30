import { describe, expect, it } from 'vitest';
import { lockTestDatabase } from './globalSetup';

describe('test database lock', () => {
  it('a second concurrent run fails fast with a clear message', async () => {
    // This run's global setup holds the lock, so taking it again must fail at once.
    await expect(lockTestDatabase(process.env.DATABASE_URL_TEST!)).rejects.toThrow(/another `npm test` run/i);
  });
});
