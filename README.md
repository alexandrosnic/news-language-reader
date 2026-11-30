# News language reader

## Database

Postgres 16 runs in Docker on host port 5544 (databases `nlr`, `nlr_test` and `nlr_e2e`).

```bash
npm install                 # once, and after pulling dependency changes
cp .env.example .env        # once
docker compose up -d        # start Postgres
npm run db:migrate          # apply migrations to DATABASE_URL
npm run db:generate         # after editing src/db/schema.ts, generate a migration
```

`npm test` applies migrations to `DATABASE_URL_TEST` itself (and fails with a message
if Postgres is not up). Database tests run serially and only touch the `_test` database. A run holds
a lock on that database, so a second `npm test` started meanwhile stops at once with a message.

## Scheduled ingest

`npm run ingest` makes one pass and exits: it pulls every approved source, then translates new
items for each (source, target language) pair that has an active reader, within the daily cap.
Exit code is 1 if any source or translation call errored, otherwise 0.

It needs `DATABASE_URL`, `ANTHROPIC_API_KEY` and `TRANSLATE_MODEL` (read from `.env`). Run it every
`FEED_INTERVAL_MINUTES` (15, in `src/config/tuning.ts`) with cron, logging outside the repository:

```cron
*/15 * * * * cd /path/to/news-language-reader && npm run ingest >> "$HOME/logs/news-language-reader-ingest.log" 2>&1
```

Cost bound: at most `ITEMS_PER_SOURCE_PER_DAY` model calls per (source, target language) in any
24 hours, retries and errors included. Every call is logged in the `translation_attempts` table and
the cap counts those rows. A pass holds a Postgres advisory lock; a pass started while another runs
logs that and exits 0 without doing anything. A pair whose model call throws is stopped for that pass.

## Cost sample

```sh
npm run cost-sample -- --source <id>       --items 20 --targets de,es,fr,it,el --models <id,id>
npm run cost-sample -- --feed-url <url> [--full-text] --items 20 --targets de,es,fr,it,el --models <id,id>
```

This is the owner's evaluation tool for choosing a model and a daily cap. It fetches up to `--items`
current items from a feed, translates each with each model for each target through the same prompt,
schema and checks as the app (`toRecord`, one retry), and prints per model and target: items
translated, failures, candidates kept and dropped, input and output tokens and cost per item. It does
not touch the database. The records are written to `work/cost-sample/<model>/<target>/NN.json`
(git-ignored) for reading by hand.

Give exactly one of `--source` and `--feed-url`. **`--source` only works for entries in `SOURCES`**
(`src/feeds/sources.ts`), which today holds only the closed Wikinews entry with no usable feed, so for
the candidates in `docs/launch/sources.md` use `--feed-url`. It samples straight from that feed through a
stand-in source that is never added to `SOURCES`; approval is irrelevant. The address must be http(s).
Add `--full-text` for feeds that carry whole articles (Global Voices, 360info); without it the
summary is used, as for a `fullText: false` source. Worked example (Global Voices, full text; three
items, two targets, two models, so at least 12 paid calls):

```sh
npm run cost-sample -- --feed-url https://globalvoices.org/feed/ --full-text --items 3 \
  --targets de,es --models claude-haiku-5-5,claude-sonnet-5-5
```

It makes **live, paid** API calls (items x models x targets) and needs `ANTHROPIC_API_KEY` in `.env`;
without it the script stops with a message. `--items` defaults to 20 and `--targets` to all five.
Model ids are Anthropic API ids such as `claude-sonnet-5-5` and `claude-haiku-5-5`. Costs come from
the price table `PRICES_USD_PER_MTOK` in `src/translate/costSample.ts` (dated, with its source); a
model that is not in the table gets tokens only, with a note. Costs count every attempt, including
retries and failed items. A source without a confirmed feed address (`feedUrl` not an http(s) URL)
is refused. Candidate sources are listed in `docs/launch/sources.md`.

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

`npm run e2e` creates (if missing) and migrates its own database `DATABASE_URL_E2E` (`nlr_e2e`), builds
the app, starts it on port 3100 against that database with `NLR_E2E=1`
(which adds an approved fake source, `e2e-test`), seeds a signed-in reader directly in that database,
and drives the reading screen in a phone-sized Chromium. Needs Postgres up (`docker compose up -d`)
and, once, `npx playwright install chromium`. `npm test` does not run it.
