# News language reader

## Database

Postgres 16 runs in Docker on host port 5544 (databases `nlr` and `nlr_test`).

```bash
cp .env.example .env        # once
docker compose up -d        # start Postgres
npm run db:migrate          # apply migrations to DATABASE_URL
npm run db:generate         # after editing src/db/schema.ts, generate a migration
```

`npm test` applies migrations to `DATABASE_URL_TEST` itself (and fails with a message
if Postgres is not up). Database tests run serially and only touch the `_test` database.

## Scheduled ingest

`npm run ingest` makes one pass and exits: it pulls every approved source, then translates new
items for each (source, target language) pair that has an active reader, within the daily cap.
Exit code is 1 if any source or translation call errored, otherwise 0.

It needs `DATABASE_URL`, `ANTHROPIC_API_KEY` and `TRANSLATE_MODEL` (read from `.env`). Run it every
`FEED_INTERVAL_MINUTES` (15, in `src/config/tuning.ts`) with cron:

```cron
*/15 * * * * cd /path/to/news-language-reader && npm run ingest >> ingest.log 2>&1
```

## Sign-in

Readers sign in with an emailed link (Auth.js, database sessions); Google is optional.

```bash
cp .env.example .env     # then set AUTH_SECRET (for example: openssl rand -base64 32)
docker compose up -d     # also starts Mailpit, a local SMTP catcher
npm run db:migrate
npm run dev
```

- `EMAIL_SERVER` / `EMAIL_FROM`: SMTP settings for the sign-in email. Locally they point at Mailpit
  (SMTP on host port 1026); open http://localhost:8026 to read the emails and click the link.
- `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET`: leave empty to hide Google sign-in. To enable it, create an
  OAuth client in Google Cloud with redirect URI `<site>/api/auth/callback/google`.
- Signed-out visitors to `/feed`, `/onboarding` and `/settings` go to `/`; readers without a profile go
  to `/onboarding`. (Next.js 16 calls this convention `proxy`; the file is `src/proxy.ts`.)
- Onboarding and settings list only approved sources (`approved: true` in `src/feeds/sources.ts`);
  until one is approved the form says no sources are available and cannot be saved.

## End-to-end test

`npm run e2e` builds the app, starts it on port 3100 against `DATABASE_URL_TEST` with `NLR_E2E=1`
(which adds an approved fake source, `e2e-test`), seeds a signed-in reader directly in that database,
and drives the reading screen in a phone-sized Chromium. Needs Postgres up (`docker compose up -d`)
and, once, `npx playwright install chromium`. `npm test` does not run it.
