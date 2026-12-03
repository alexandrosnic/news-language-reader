# Changelog

## 2026-11-30 - Task 1: scaffold and word scheduling rules
- Scaffolded Next.js (App Router, TypeScript, `src/`, ESLint) in place; added Vitest (`npm test` = `vitest run`, passes with no test files).
- Added `src/config/tuning.ts` (all tunable constants), `src/config/languages.ts` (home/target languages, display names) and `src/core/types.ts` (shared types, `wordKey`).
- Added `src/core/schedule.ts`: `applyVerdict`, `isConfirmed`, `isDue`, `addDays`, with tests in `src/core/schedule.test.ts`.
- `.superpowers/` added to `.gitignore`.

## 2026-11-30 - Task 2: choosing what is foreign
- Added `src/core/select.ts`: `selectForReader` (new-word picking within sentence/item/pool budgets, foreign display, sentence flips, stored-choice reuse) and `plainView`.
- Added test helpers `src/core/fixtures.ts` (`sent`, `state`) and `src/core/select.test.ts` (15 tests).

## 2026-11-30 - Task 3: database
- Added Postgres 16 `docker-compose.yml` (host port 5544; databases `nlr`, `nlr_test`), `.env.example`, Drizzle config and the first migration under `drizzle/`.
- Added `src/db/schema.ts` (Auth.js tables as defined by `@auth/drizzle-adapter`, plus `profiles`, `user_sources`, `items`, `translations`, `word_states`, `reader_items`), `src/db/client.ts`, `src/db/testing.ts` (`resetTestDb`, refuses non-`_test` databases) and `src/db/schema.test.ts`.
- Vitest runs files serially and applies migrations to the test database in a global setup (clear error if Postgres is down). Added `db:generate` / `db:migrate` scripts, README database section; `.gitignore` now keeps `.env.example`.

## 2026-11-30 - Task 4: sources and feed ingestion
- Added `src/feeds/sources.ts` (`Source`, `SOURCES`, `sourcesFor`, `getSource`, pure `approvedFor(list, lang)`), `src/feeds/clean.ts` (`cleanText`, `textHash`) and `src/feeds/ingest.ts` (`ingestSource`, upsert by url via rss-parser; optional third `database` argument for tests).
- English Wikinews is the one candidate source, `approved: false`. Licence (CC BY 4.0) filled from Wikinews:Copyright; feed address and `fullText` left as `TODO: verify` because the documented `Special:NewsFeed` address no longer exists on the live site.
- Added `rss-parser` dependency, fixture `src/feeds/fixtures/sample.xml` and tests.

## 2026-11-30 - Task 4 fix round 1
- `cleanText` now decodes entities with the `entities` package (added as a direct dependency) instead of a six-entry table.
- Ingest falls back to the feed `summary` (then `contentSnippet`) for the body, so Atom feeds with only a summary work.
- Ingest is a single `insert ... on conflict (url) do update ... where textHash differs` per item; one failing item is logged and counted in a new `errors` field instead of aborting the run.

## 2026-11-30 - Task 5: translation service
- Added `src/translate/`: `schema.ts` (`ModelOutput` Zod schema), `validate.ts` (`toRecord`, `RecordMismatch`: rebuilds-the-source check, offsets from `sourceText`/`occurrence`, drops not-found / overlapping / digit / quoted candidates and candidates with blank lemma, meaning or display), `frequency.ts` (`rankOf`, lazy per-language lists), `prompt.ts` and `translate.ts` (`translateItem` with optional `call` and `database` arguments; one retry, then `failed`; default `ModelCall` uses the Anthropic SDK structured output, model from `TRANSLATE_MODEL`, untested against the live API).
- Vendored top-50,000 frequency lists for de, es, fr, it, el from FrequencyWords (content CC BY-SA 4.0) in `data/frequency/`, with `LICENCE.md`.
- Added dependencies `@anthropic-ai/sdk` and `zod`; `.env.example` gains `ANTHROPIC_API_KEY` and `TRANSLATE_MODEL`.
- Task 5 fix round 1: failed translations are retried after `FAILED_RETRY_HOURS` (24h, `src/config/tuning.ts`); `translateItem` takes an optional `now`; quotation detection spans the sentences of a part and drops candidates straddling a quotation; schema-invalid model output is validated in `translateItem` and the default call maps only the SDK's structured-output parse errors to bad output.

## 2026-11-30 - Task 6: reader service
- Added `src/reader/service.ts`: `getFeed` (reader's `user_sources`, newest first, `publishedAt` cursor; source name and attribution via `getSource`, or a lookup function passed by tests), `viewItem` (one transaction that locks the `profiles` row, so the 20-word pool limit holds under concurrent views; plain view when the translation is missing or failed; recomputes the stored choice when the text hash changed), `recordVerdict` and `countKnown`. All take an optional trailing database argument.
- Added `src/reader/service.test.ts` (12 tests, including a concurrency test over 8 items).

## 2026-11-30 - Task 7: scheduled ingest job
- Added `src/feeds/plan.ts`: `activePairs` (distinct source/target pairs of readers active in `ACTIVE_READER_DAYS`) and `itemsToTranslate` (items fetched in the last 24h that `translateItem` would not treat as fresh, newest first, capped by `ITEMS_PER_SOURCE_PER_DAY` minus translation rows of any status created in the last 24h). Both take an optional trailing `database` argument.
- Added `src/feeds/run.ts` (`runPass` with injectable dependencies: one source or item failing is logged and does not stop the pass) and `scripts/ingest.ts` (`npm run ingest`, via `tsx`; exits 1 if anything errored or threw). Per-source line includes the `errors` count.
- Added `tsx` dev dependency; README section on running the job with cron.
- Tests in `src/feeds/plan.test.ts` and `src/feeds/run.test.ts`.

## 2026-11-30 - Task 8: accounts, onboarding, settings
- Added `src/reader/profile.ts` (`ProfileInput`, `ProfileError`, `saveProfile`, `getProfile`; optional trailing database and source-list arguments for tests) with `src/reader/profile.test.ts`.
- Added Auth.js (`src/auth.ts`, `/api/auth/[...nextauth]`): Drizzle adapter, database sessions, email-link sign-in over SMTP, Google only when its variables are set. New dependency `nodemailer`; dev dependencies `playwright`, `jsdom` and `@testing-library/react`.
- Added `src/proxy.ts` (Next.js 16 name for middleware): signed-out visitors to `/feed`, `/onboarding`, `/settings` go to `/`; readers without a profile go to `/onboarding`.
- Added the landing page (replaces create-next-app boilerplate), onboarding, settings (`N words known`, sign out), `POST /api/profile`, shared `ProfileForm`, and a placeholder `/feed`.
- Added a Mailpit service to `docker-compose.yml` (host ports 1026 SMTP, 8026 web), auth variables to `.env.example`, README sign-in section.

## 2026-11-30 - Task 9: reading screen
- Added `/feed` (replaces the placeholder): `FeedList` pages the feed as the end comes into view; `ItemCard` asks for its view (`POST /api/items/:id/view`, which is what counts as "shown") the first time half the card is on screen, once, with a retry control if that fails; `Sentence` renders foreign words as buttons (due ones with a solid underline and bold, others dotted), and a flipped sentence has a small control that shows its original; `WordPopover` is a non-modal bottom sheet (`original`, `Practise more`, `Got it`) that closes on Escape or an outside tap, returns focus to the word, and stays open with a message if the verdict request fails. A verdict clears the due mark on every occurrence of that word on the page without reloading. Styles in `src/app/feed/feed.css` (plain CSS, light and dark).
- Added `GET /api/feed?before=`, `POST /api/items/:id/view` and `POST /api/words/verdict`; each checks the session with `auth()` and answers 401 when signed out. "Today" is the server's UTC date.
- `getFeed` now pages by (`publishedAt`, `id`) with an opaque cursor (base64url of `<publishedAt ISO>|<item id>`); each `FeedEntry` carries its `cursor`, and the next page is `before=<last entry's cursor>`. This fixes items sharing a timestamp being skipped at a page boundary. A malformed cursor throws (the route answers 400).
- `src/feeds/sources.ts` gains a fixture source `e2e-test` (approved, fake name and licence) that exists only when `NLR_E2E=1`; production behaviour is unchanged.
- Added the Playwright end-to-end test `e2e/read.spec.ts` (`npm run e2e`, config in `playwright.config.ts`; dev dependency `@playwright/test`). It builds and starts the app on port 3100 against `DATABASE_URL_TEST` with `NLR_E2E=1`, seeds a user, session, three items and translations, and cleans up. `npm test` does not run it.
- Task 9 fix round 1: `ingestSource` skips entries whose link is not an absolute http(s) URL (`src/feeds/url.ts`), and `ItemCard` renders "Read original" without a link for a stored non-http(s) URL; `viewItem` throws `ItemNotFound` (item missing, or its source not in the reader's `user_sources`; nothing written) and `POST /api/items/:id/view` answers 404; test clean-ups (sources test no longer asserts on the real list, e2e without logging or screenshots, `FeedList` test for clearing a due word in every card).

## 2026-11-30 - Task 10 (part 1): source proposal and cost-sample script
- Added `docs/launch/sources.md`: five sources that qualify on licence (Global Voices CC BY 3.0, GOV.UK OGL v3.0, European Commission press corner CC BY 4.0, 360info CC BY 4.0, Wikipedia "In the news" CC BY-SA 4.0), four of them with a confirmed working RSS/Atom feed; rejected sources with reasons. English Wikinews is closed (read-only since 2026-05-04, newest article 2026-05-03), so it does not qualify. All sources remain unapproved; the owner decides.
- Added `npm run cost-sample` (`scripts/cost-sample.ts`, logic in `src/translate/costSample.ts`): per model and target, prints items translated, failures, candidates kept and dropped, tokens and cost per item, and writes records to `work/cost-sample/` (git-ignored). Price table with date and source; no cost is printed for a model not in it. Not run against the live API (no key).
- Added `src/feeds/read.ts` (`readFeed`, feed parsing without the database), now used by `ingestSource`; behaviour unchanged. Split `defaultModelCall` into `callModel(model, args)` returning `{ output, usage }`, which it wraps; `BadModelOutput` can carry the usage of an unusable answer. `translateItem` is unchanged.
- Updated the Wikinews entry comment in `src/feeds/sources.ts`; still `approved: false`, `feedUrl` still unconfirmed.

## 2026-11-30 - Task 10 (part 1) fix round 1
- `cost-sample` gains `--feed-url <http(s) url>` (with optional `--full-text`) as an alternative to `--source`; exactly one is required, a non-http(s) address is refused. It samples through a stand-in source (`feedSource`) that is never added to `SOURCES` or written to the database. README says plainly that `--source` only knows entries in `SOURCES` and gives a worked example with the Global Voices feed.
- Price table rows re-checked against the claude-api skill's "Current Models" table (all eight rows are in it); the printed footer now says prices come from that table (cached 2026-11-03) and are not verified against live pricing.


## 2026-11-30 - Whole-branch review fixes
- **Readers become active (C1).** `saveProfile`, `viewItem` (before the plain-view return) and `getFeed` stamp `profiles.lastActiveAt`; `itemsToTranslate` takes the newest items by `publishedAt` however long ago they were fetched. Integration test `src/feeds/activation.test.ts`: saveProfile -> ingest -> pass -> viewItem shows foreign words.
- **Stale records (I1).** `viewItem` shows the current text plain when the translation's `textHash` differs from the item's.
- **Cost bound (I2).** New table `translation_attempts` (migration 0001): one row per model call, retries, bad output and thrown errors included. `ITEMS_PER_SOURCE_PER_DAY` counts those rows over `CAP_WINDOW_HOURS`, both in `itemsToTranslate` and before each call in `translateItem` (new result `'capped'`). `runExclusive` holds a Postgres advisory lock for the pass (`npm run ingest` uses it); a second pass logs and exits 0. A thrown error stops its pair for the pass. The bound is stated once, in `src/config/tuning.ts`.
- **Newest first (I3).** `itemsToTranslate` orders by `publishedAt desc, id desc`.
- **Flip ruling (I4).** The sentence-flip denominator counts every distinct noun/verb/adjective/adverb candidate, confident or not.
- **Licence display (I5).** `items.author` (migration 0002) filled by ingest from dc:creator / RSS author / Atom author; feed entries carry licence name, licence URL and author; every card shows source, author when known, attribution, licence link, Read original and a fixed "Modified for language learning" notice.
- **Output limit (I6).** `MODEL_MAX_OUTPUT_TOKENS` in tuning; `BadModelOutput` carries the stop reason, recorded in the attempts log; the cost sample prints failures by reason and average/maximum output tokens per item.
- **Text cleaning (M1).** Inline tags are stripped to nothing, block tags to a space; an empty content field falls through to the next.
- **Quotes (M2).** Single quotes (‘…’, '…') and German „…“ mark quotations; apostrophes inside words neither open nor close.
- **Access (M3, M4).** A chosen source that is unknown or no longer approved is hidden by `getFeed` and `viewItem`. `recordVerdict` accepts only words that already have a state (`WordNotOffered` -> 404) and throws `NoProfile` (-> 409).
- **Test infrastructure (M5).** `npm run e2e` uses its own database `nlr_e2e` (`DATABASE_URL_E2E`, created and migrated by `e2e/globalSetup.ts`); `npm test` holds an advisory lock so a second concurrent run stops at once with a message.
- **Consistency (M6).** One freshness predicate (`needsTranslation`, `src/translate/budget.ts`); one UUID pattern (`src/reader/ids.ts`); `FEED_PAGE_SIZE`, `FEED_FETCH_TIMEOUT_MS`, `CAP_WINDOW_HOURS`, `MODEL_MAX_OUTPUT_TOKENS` in tuning; `src/db/client.ts` imports without `DATABASE_URL` and fails at first use with a clear message; feed fetches (`fetchFeed`) use a timeout and a generic User-Agent; README gains `npm install` and logs cron output outside the repository.

## Licence

- Added the MIT licence (`LICENSE`, and `license` in `package.json`). The word-frequency lists under `data/frequency/` keep their own CC BY-SA 4.0 licence, recorded in `data/frequency/LICENCE.md`.
