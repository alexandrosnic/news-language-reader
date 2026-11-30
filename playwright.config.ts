import { defineConfig } from '@playwright/test';
import 'dotenv/config';

const PORT = 3100;
const testDb = process.env.DATABASE_URL_TEST;
if (!testDb) throw new Error('DATABASE_URL_TEST is not set (copy .env.example to .env).');

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  use: { baseURL: `http://localhost:${PORT}`, viewport: { width: 390, height: 844 } },
  // The app runs against the test database with the fixture source enabled; port 3000 is left alone.
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/`,
    timeout: 300_000,
    reuseExistingServer: false,
    env: {
      NLR_E2E: '1',
      DATABASE_URL: testDb,
      AUTH_SECRET: process.env.AUTH_SECRET || 'e2e-secret',
      AUTH_TRUST_HOST: 'true',
    },
  },
});
