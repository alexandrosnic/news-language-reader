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
