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
