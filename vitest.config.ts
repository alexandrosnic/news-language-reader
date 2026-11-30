import { defineConfig } from 'vitest/config';
import path from 'node:path';
import 'dotenv/config';

export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  test: {
    passWithNoTests: true,
    include: ['src/**/*.test.{ts,tsx}'],
    fileParallelism: false,
    globalSetup: ['./src/db/globalSetup.ts'],
  },
});
