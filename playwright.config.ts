import { defineConfig } from '@playwright/test';
import 'dotenv/config';

const PORT = 3100;
const e2eDb = process.env.DATABASE_URL_E2E;
if (!e2eDb) throw new Error('DATABASE_URL_E2E is not set (copy it from .env.example to .env).');

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/globalSetup.ts',
  workers: 1,
  use: { baseURL: `http://localhost:${PORT}`, viewport: { width: 390, height: 844 } },
  // The app runs against its own e2e database (not npm test's) with the fixture source enabled;
  // port 3000 is left alone.
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/`,
    timeout: 300_000,
    reuseExistingServer: false,
    env: {
      NLR_E2E: '1',
      DATABASE_URL: e2eDb,
      AUTH_SECRET: process.env.AUTH_SECRET || 'e2e-secret',
      AUTH_TRUST_HOST: 'true',
    },
  },
});
