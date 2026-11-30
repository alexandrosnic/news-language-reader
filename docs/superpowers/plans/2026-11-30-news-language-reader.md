# News Language Reader Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A phone-friendly website where a signed-in reader sees openly licensed news in English with words, then sentences, shown in the language they are learning, paced by "Practise more" / "Got it" verdicts.

**Architecture:** One Next.js application. A scheduled script pulls feeds and has a Claude model produce one shared translation record per (item, target language). A pure core (`src/core`) turns (translation record, reader's word states, date) into the view and turns verdicts into new word states; everything else is storage and glue around it. An item's view is computed when it scrolls into view, inside a per-reader transaction, which is what makes "shown" and the pace limit exact.

**Tech Stack:** TypeScript, Next.js (App Router), PostgreSQL 16, Drizzle ORM + drizzle-kit, Auth.js with the Drizzle adapter (email link via SMTP, Google), Zod, rss-parser, Anthropic TypeScript SDK, Vitest, Docker Compose for local Postgres.

**Spec:** `docs/superpowers/specs/2026-11-30-news-language-reader-design.md`

## Global Constraints

- Project root: `/home/alex/projects/news-language-reader`. Task 1 runs `git init` there; work on a branch, not `main`.
- No points, streaks, badges, leaderboards or visible levels anywhere in the UI. The only progress display is one line in settings: `N words known`.
- Button copy is exactly `Practise more` and `Got it`.
- Home language at launch: `en`. Target languages at launch: `de`, `es`, `fr`, `it`, `el`. Both are plain fields everywhere; no code may branch on a specific language.
- Sources: openly licensed only, each approved by the product owner before it is enabled (`approved: true`). Every item display carries the source name, its attribution text, and a link to the original.
- Never show a low-confidence word as foreign. When unsure, leave it in the home language.
- No AI call at read time. Views are assembled from stored records only.
- Tunable numbers live in `src/config/tuning.ts` and nowhere else: `NEW_PER_SENTENCE = 1`, `NEW_PER_ITEM = 5`, `OFFERED_POOL_LIMIT = 20`, `FLIP_THRESHOLD = 0.8`, `LADDER_DAYS = [1, 3, 7, 16, 35, 75]`, `KNOWN_GAP_DAYS = 60`, `FEED_INTERVAL_MINUTES = 15`, `ITEMS_PER_SOURCE_PER_DAY = 30`, `ACTIVE_READER_DAYS = 14`, `MAX_SUMMARY_CHARS = 1500`, `MAX_FULLTEXT_CHARS = 6000`.
- Dates are UTC calendar dates as `YYYY-MM-DD` strings. "Today" is always passed in, never read inside `src/core`.
- `src/core` imports nothing from the database, network, or Next.js.
- Maintain `CHANGELOG.md` at the project root; each task adds an entry.
- Before writing any code that calls the Anthropic SDK, load the `claude-api` skill and follow it for model ids, structured output and SDK usage. Do not write SDK calls from memory.

## Review Focus

1. **A word that occurs several times in one item.** Expected: it is one new word against the budget, and every occurrence is shown foreign. Test in Task 2.
2. **The model returns a candidate that is not in the sentence, overlaps another, contains a digit, or sits inside quotation marks.** Expected: that candidate is dropped and the rest of the record is kept. Test in Task 5.
3. **Two items scroll into view at the same moment.** Expected: the reader's pool of unjudged words never exceeds 20. Test in Task 6.
4. **An item has no translation yet, or its translation failed, or its text changed after the reader first saw it.** Expected: the item shows in plain English (never an error), and stored offers that no longer match any word are ignored. Tests in Tasks 2 and 6.
5. **Feed text containing HTML tags, entities, or nothing but whitespace.** Expected: tags stripped, entities decoded, empty items skipped. Test in Task 4.

## File Structure

```
src/config/tuning.ts        tunable numbers (Global Constraints)
src/config/languages.ts     HOME_LANGS, TARGET_LANGS, display names
src/core/types.ts           shared types (below)
src/core/schedule.ts        verdict -> word state; isConfirmed; isDue
src/core/select.ts          record + states -> ItemView + what to store
src/db/schema.ts            Drizzle tables
src/db/client.ts            db connection
src/feeds/sources.ts        curated source list
src/feeds/clean.ts          HTML -> plain text
src/feeds/ingest.ts         fetch feeds, upsert items
src/translate/frequency.ts  word -> frequency rank
src/translate/schema.ts     Zod schema of the model's output
src/translate/validate.ts   model output -> TranslationRecord
src/translate/translate.ts  call the model, store the record
src/reader/service.ts       getFeed, viewItem, recordVerdict, countKnown
src/auth.ts                 Auth.js config
src/app/...                 pages and API routes (Tasks 8, 9)
scripts/ingest.ts           scheduled job entry point
scripts/cost-sample.ts      cost and quality sample
data/frequency/{lang}.txt   vendored frequency lists
```

Shared types, defined once in `src/core/types.ts` (Task 1 creates the file with all of them):

```ts
export type Lang = string;                       // 'en', 'de', ...
export type Pos = 'noun' | 'verb' | 'adj' | 'adv' | 'name' | 'other';
export type Verdict = 'more' | 'got';
export type Status = 'offered' | 'learning' | 'known';
export type Part = 'headline' | 'body';

export interface WordRef { lemma: string; meaning: string; pos: Pos; rank: number | null }
export function wordKey(w: { lemma: string; meaning: string }): string; // `${lemma.toLowerCase()}|${meaning.toLowerCase()}`

export interface Candidate { start: number; end: number; display: string; word: WordRef; confident: boolean }
export interface TargetToken { text: string; word: WordRef | null }   // null: punctuation, spaces, names, numbers
export interface SentenceRecord { part: Part; source: string; candidates: Candidate[]; translation: TargetToken[] }
export interface TranslationRecord { sentences: SentenceRecord[] }

export interface WordState {
  key: string; lemma: string; meaning: string;
  status: Status; step: number; dueOn: string | null;
  gotItCount: number; lastVerdict: Verdict | null; pooled: boolean;
}

export type Segment =
  | { kind: 'text'; text: string }
  | { kind: 'word'; text: string; original: string; key: string; lemma: string; meaning: string; due: boolean };
export interface SentenceView { part: Part; flipped: boolean; original: string; segments: Segment[] }
export interface ItemView { sentences: SentenceView[] }
export interface StoredChoice { offers: string[]; flipped: number[] }  // word keys; sentence indexes
```

In a flipped sentence, a word segment's `original` is the word's `meaning`; the whole English sentence is `SentenceView.original`.

---

### Task 1: Project scaffold and scheduling rules

**Files:**
- Create: project scaffold (`package.json`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`, `CHANGELOG.md`), `src/config/tuning.ts`, `src/config/languages.ts`, `src/core/types.ts`, `src/core/schedule.ts`
- Test: `src/core/schedule.test.ts`

**Interfaces:**
- Produces: everything in `src/core/types.ts` above; the constants in Global Constraints; and
  - `applyVerdict(prev: WordState | undefined, word: { lemma: string; meaning: string }, verdict: Verdict, today: string): WordState`
  - `isConfirmed(s: WordState | undefined): boolean`
  - `isDue(s: WordState | undefined, today: string): boolean`
  - `addDays(date: string, days: number): string`

Rules `applyVerdict` implements (spec, "Word states and scheduling"):
- `more`, from any status including `known` or undefined: `status 'learning'`, `step 0`, `dueOn = today + 1`, `lastVerdict 'more'`, `gotItCount` unchanged (0 if undefined).
- `got`, when prev is undefined or `offered`: `status 'learning'`, `step 0`, `dueOn = today + 1`, `gotItCount 1`.
- `got`, when `learning` and `dueOn <= today`: `step + 1`; if `LADDER_DAYS[step + 1]` is undefined or `> KNOWN_GAP_DAYS`, `status 'known'`, `dueOn null`; else `dueOn = today + LADDER_DAYS[step + 1]`. `gotItCount + 1`.
- `got`, when `learning` and not due, or when `known`: only `gotItCount + 1` and `lastVerdict 'got'` change.
- `pooled` is carried over from prev (false if undefined).
- `isConfirmed`: `status === 'known'`, or `gotItCount >= 1 && lastVerdict === 'got'`.
- `isDue`: `status === 'learning' && dueOn !== null && dueOn <= today`.

- [ ] **Step 1: Scaffold.** `git init`; create a Next.js App Router TypeScript app in place (`create-next-app`, no Tailwind choice required, `src/` directory, ESLint on); add Vitest with `npm test` mapped to `vitest run`; create the config and types files above. Verify: `npm test` exits 0 with "no test files" and `npx tsc --noEmit` is clean.

- [ ] **Step 2: Write the failing tests** in `src/core/schedule.test.ts`:

```ts
const W = { lemma: 'Regierung', meaning: 'government' };
const T = '2026-12-01';

test('first Got it starts learning, due tomorrow', () => {
  const s = applyVerdict(undefined, W, 'got', T);
  expect(s).toMatchObject({ key: 'regierung|government', status: 'learning', step: 0,
    dueOn: '2026-12-02', gotItCount: 1, lastVerdict: 'got', pooled: false });
  expect(isConfirmed(s)).toBe(true);
});
test('first Practise more starts learning, not confirmed', () => {
  const s = applyVerdict(undefined, W, 'more', T);
  expect(s).toMatchObject({ status: 'learning', step: 0, dueOn: '2026-12-02', gotItCount: 0 });
  expect(isConfirmed(s)).toBe(false);
});
test('Got it before due does not lengthen the gap', () => {
  const a = applyVerdict(undefined, W, 'got', T);
  const b = applyVerdict(a, W, 'got', T);
  expect(b).toMatchObject({ step: 0, dueOn: '2026-12-02', gotItCount: 2 });
});
test('ladder: due Got its walk 3, 7, 16, 35 days then Known', () => {
  let s = applyVerdict(undefined, W, 'got', T);
  const gaps: (string | null)[] = [];
  for (let i = 0; i < 5; i++) { const day = s.dueOn!; s = applyVerdict(s, W, 'got', day);
    gaps.push(s.dueOn && String(daysBetween(day, s.dueOn))); }
  expect(gaps).toEqual(['3', '7', '16', '35', null]);
  expect(s.status).toBe('known');
});
test('Practise more sends a Known word back to learning', () => {
  const known: WordState = { key: 'regierung|government', ...W, status: 'known', step: 5,
    dueOn: null, gotItCount: 6, lastVerdict: 'got', pooled: true };
  const s = applyVerdict(known, W, 'more', T);
  expect(s).toMatchObject({ status: 'learning', step: 0, dueOn: '2026-12-02', pooled: true });
  expect(isConfirmed(s)).toBe(false);
});
test('isDue only for learning words on or after dueOn', () => {
  const s = applyVerdict(undefined, W, 'got', T);
  expect(isDue(s, '2026-12-01')).toBe(false);
  expect(isDue(s, '2026-12-02')).toBe(true);
  expect(isDue(undefined, T)).toBe(false);
});
```

(`daysBetween` is a local test helper.)

- [ ] **Step 3: Run** `npx vitest run src/core/schedule.test.ts`. Expected: FAIL, `applyVerdict` not defined.
- [ ] **Step 4: Implement** `src/core/schedule.ts` to the signatures and rules above.
- [ ] **Step 5: Run** the same command. Expected: 6 passed.
- [ ] **Step 6: Commit** `feat: scaffold and word scheduling rules`.

---

### Task 2: Choosing what is foreign

**Files:**
- Create: `src/core/select.ts`
- Test: `src/core/select.test.ts`, `src/core/fixtures.ts` (test helper)

**Interfaces:**
- Consumes: types, `isConfirmed`, `isDue`, tuning constants.
- Produces:

```ts
export interface SelectInput {
  record: TranslationRecord;
  states: Map<string, WordState>;   // this reader, this target language
  stored: StoredChoice | null;      // null on first showing
  pooledOfferedCount: number;       // reader's states with status 'offered' && pooled
  today: string;
}
export interface SelectResult {
  view: ItemView;
  store: StoredChoice;              // to persist (unchanged offers on reopen; flipped may grow)
  newPooled: WordRef[];             // become Offered, pooled: true
  newUnpooled: WordRef[];           // unmet words in flipped sentences: Offered, pooled: false
}
export function selectForReader(input: SelectInput): SelectResult;
export function plainView(headline: string, body: string): ItemView; // no record: one text segment per part
```

Algorithm (spec, "Choosing what is foreign in an item"):
1. A candidate is **eligible** if `confident` and `pos` is `noun`, `verb`, `adj` or `adv`.
2. A sentence is **flipped** if its index is in `stored.flipped`, or it has at least one eligible candidate and (distinct eligible word keys that are confirmed) / (distinct eligible word keys) `>= FLIP_THRESHOLD`.
3. New words are chosen only when `stored` is null. Budget = `max(0, min(NEW_PER_ITEM, OFFERED_POOL_LIMIT - pooledOfferedCount))`. For each non-flipped sentence in order, take its eligible candidate with no state and not already picked, lowest `rank` first (`null` rank last, ties by `start`); at most `NEW_PER_SENTENCE`. If picks exceed the budget, keep the lowest-ranked, ties by sentence order. A word key is picked once per item.
4. When `stored` is not null, `offers = stored.offers`; keys that match no candidate are ignored.
5. In a non-flipped sentence, an eligible candidate is shown foreign (`display`, with `original` = the source slice) when its key has any state or is in `offers`. All occurrences. Non-eligible candidates are never shown foreign, even if the key has a state.
6. A flipped sentence's segments come from `translation`: tokens with `word` become word segments, others text. Words there with no state go to `newUnpooled`.
7. `due` on a word segment is `isDue(state, today)`.
8. Adjacent text is merged into one text segment; concatenating segment `text` of a non-flipped sentence with every word replaced by its `original` reproduces `source` exactly.

- [ ] **Step 1: Write the fixture helper** `src/core/fixtures.ts`:

```ts
// sent('The government said so.', [['government', 'Regierung', 10], ['said', 'sagte', 40, 'verb']])
// builds a SentenceRecord: candidates located by first indexOf, lemma = display,
// meaning = the English word, pos default 'noun', confident true,
// translation = one TargetToken per candidate joined by spaces plus a final '.' token.
export function sent(source: string, words: [en: string, target: string, rank: number | null, pos?: Pos][],
  opts?: { part?: Part; lowConfidence?: string[] }): SentenceRecord;
export function state(key: string, over?: Partial<WordState>): WordState; // default: confirmed learning, not due
```

- [ ] **Step 2: Write the failing tests** in `src/core/select.test.ts`. Each calls `selectForReader` and asserts as stated:

```ts
const rec = { sentences: [
  sent('The government said the budget helps firms.', [['government','Regierung',900],['budget','Haushalt',2500],['firms','Unternehmen',700]]),
  sent('Critics doubt the plan.', [['Critics','Kritiker',3000],['plan','Plan',400]]),
] };
const base = { record: rec, states: new Map(), stored: null, pooledOfferedCount: 0, today: '2026-12-01' };

test('new reader gets one new word per sentence, the most common', () => {
  const r = selectForReader(base);
  expect(r.store).toEqual({ offers: ['unternehmen|firms', 'plan|plan'], flipped: [] });
  expect(r.newPooled.map(w => w.lemma)).toEqual(['Unternehmen', 'Plan']);
  const words = r.view.sentences[0].segments.filter(s => s.kind === 'word');
  expect(words).toEqual([expect.objectContaining({ text: 'Unternehmen', original: 'firms', due: false })]);
});
test('segments reproduce the source', () => {
  const r = selectForReader(base);
  const back = r.view.sentences[0].segments.map(s => s.kind === 'word' ? s.original : s.text).join('');
  expect(back).toBe(rec.sentences[0].source);
});
test('full pool means no new words', () => {
  const r = selectForReader({ ...base, pooledOfferedCount: 20 });
  expect(r.store.offers).toEqual([]);
  expect(r.newPooled).toEqual([]);
});
test('pool with 19 leaves room for one: the most common across the item', () => {
  expect(selectForReader({ ...base, pooledOfferedCount: 19 }).store.offers).toEqual(['plan|plan']);
});
test('item budget is five', () => {
  const many = { sentences: Array.from({ length: 8 }, (_, i) => sent(`Word${i} here.`, [[`Word${i}`, `Wort${i}`, i]])) };
  expect(selectForReader({ ...base, record: many }).store.offers).toHaveLength(5);
});
test('words with a state are always foreign and do not use the budget', () => {
  const states = new Map([['regierung|government', state('regierung|government')]]);
  const r = selectForReader({ ...base, states });
  const texts = r.view.sentences[0].segments.filter(s => s.kind === 'word').map(s => s.text);
  expect(texts).toEqual(['Regierung', 'Unternehmen']);
});
test('a due word is marked due', () => {
  const states = new Map([['regierung|government', state('regierung|government', { dueOn: '2026-11-30' })]]);
  const seg = selectForReader({ ...base, states }).view.sentences[0].segments.find(s => s.kind === 'word' && s.text === 'Regierung');
  expect(seg).toMatchObject({ due: true });
});
test('reopening is stable: stored offers are reused, nothing new is offered', () => {
  const stored = { offers: ['haushalt|budget'], flipped: [] };
  const r = selectForReader({ ...base, stored });
  expect(r.store.offers).toEqual(['haushalt|budget']);
  expect(r.newPooled).toEqual([]);
});
test('sentence flips at 80% confirmed, not below', () => {
  const five = sent('A b c d e.', [['A','Ä',1],['b','bb',2],['c','cc',3],['d','dd',4],['e','ee',5]]);
  const conf = (n: number) => new Map(five.candidates.slice(0, n).map(c => [wordKey(c.word), state(wordKey(c.word))]));
  const three = selectForReader({ ...base, record: { sentences: [five] }, states: conf(3) });
  const four = selectForReader({ ...base, record: { sentences: [five] }, states: conf(4) });
  expect(three.view.sentences[0].flipped).toBe(false);
  expect(four.view.sentences[0].flipped).toBe(true);
  expect(four.store.flipped).toEqual([0]);
  expect(four.newUnpooled.map(w => w.lemma)).toEqual(['ee']);
  expect(four.newPooled).toEqual([]);
  expect(four.view.sentences[0].original).toBe('A b c d e.');
});
test('Offered or Practise-more words do not count towards a flip', () => {
  const two = sent('A b.', [['A','Ä',1],['b','bb',2]]);
  const states = new Map([
    ['ä|a', state('ä|a', { status: 'offered', gotItCount: 0, lastVerdict: null })],
    ['bb|b', state('bb|b', { lastVerdict: 'more' })]]);
  expect(selectForReader({ ...base, record: { sentences: [two] }, states }).view.sentences[0].flipped).toBe(false);
});
test('a stored flip stays flipped', () => {
  const r = selectForReader({ ...base, stored: { offers: [], flipped: [1] } });
  expect(r.view.sentences[1].flipped).toBe(true);
});
test('low-confidence and name candidates are never foreign or offered', () => {
  const s = sent('Berlin approved the measure.', [['Berlin','Berlin',5,'name'],['measure','Maßnahme',800]], { lowConfidence: ['measure'] });
  const r = selectForReader({ ...base, record: { sentences: [s] } });
  expect(r.store.offers).toEqual([]);
  expect(r.view.sentences[0].segments).toEqual([{ kind: 'text', text: 'Berlin approved the measure.' }]);
});
// Review Focus 1
test('a word occurring twice is offered once and shown at every occurrence', () => {
  const s1 = sent('The plan is a plan.', [['plan','Plan',400]]);            // helper locates first occurrence
  s1.candidates.push({ ...s1.candidates[0], start: 14, end: 18 });
  const s2 = sent('Another plan failed.', [['plan','Plan',400]]);
  const r = selectForReader({ ...base, record: { sentences: [s1, s2] } });
  expect(r.store.offers).toEqual(['plan|plan']);
  expect(r.view.sentences[0].segments.filter(s => s.kind === 'word')).toHaveLength(2);
  expect(r.view.sentences[1].segments.filter(s => s.kind === 'word')).toHaveLength(1);
});
// Review Focus 4
test('stored offers that match no candidate are ignored', () => {
  const r = selectForReader({ ...base, stored: { offers: ['gone|gone'], flipped: [7] } });
  expect(r.view.sentences).toHaveLength(2);
  expect(r.view.sentences.every(s => !s.flipped)).toBe(true);
});
test('plainView returns headline and body as plain text', () => {
  expect(plainView('H', 'B').sentences).toEqual([
    { part: 'headline', flipped: false, original: 'H', segments: [{ kind: 'text', text: 'H' }] },
    { part: 'body', flipped: false, original: 'B', segments: [{ kind: 'text', text: 'B' }] }]);
});
```

- [ ] **Step 3: Run** `npx vitest run src/core/select.test.ts`. Expected: FAIL, `selectForReader` not defined.
- [ ] **Step 4: Implement** `src/core/fixtures.ts` and `src/core/select.ts` to the algorithm above.
- [ ] **Step 5: Run** the same command. Expected: 15 passed.
- [ ] **Step 6: Commit** `feat: selection of foreign words and sentence flips`.

---

### Task 3: Database

**Files:**
- Create: `docker-compose.yml` (Postgres 16, databases `nlr` and `nlr_test`), `.env.example`, `drizzle.config.ts`, `src/db/schema.ts`, `src/db/client.ts`, `src/db/testing.ts`, generated migration under `drizzle/`
- Test: `src/db/schema.test.ts`

**Interfaces:**
- Produces: `db` (Drizzle client from `DATABASE_URL`); `resetTestDb(): Promise<void>` (truncates all app tables; refuses unless the database name ends in `_test`); `npm run db:migrate`; and these tables:

| Table | Columns (primary key in bold) |
|---|---|
| Auth.js tables | exactly as the Auth.js Drizzle adapter documents for Postgres (`user`, `account`, `session`, `verificationToken`) |
| `profiles` | **`userId`** → user, `homeLang` text, `targetLang` text, `lastActiveAt` timestamptz |
| `user_sources` | **`userId`**, **`sourceId`** text |
| `items` | **`id`** uuid, `sourceId` text, `url` text unique, `headline` text, `body` text, `textHash` text, `publishedAt` timestamptz, `fetchedAt` timestamptz; index on (`sourceId`, `publishedAt` desc) |
| `translations` | **`itemId`** → items, **`targetLang`**, `status` text (`'ok'` \| `'failed'`), `textHash` text, `record` jsonb null, `createdAt` |
| `word_states` | **`userId`**, **`targetLang`**, **`wordKey`**, `lemma`, `meaning`, `status`, `step` int, `dueOn` date null, `gotItCount` int, `lastVerdict` text null, `pooled` boolean |
| `reader_items` | **`userId`**, **`itemId`**, **`targetLang`**, `offers` jsonb, `flipped` jsonb, `textHash` text, `firstShownAt` |

Sources are not a table; they live in `src/feeds/sources.ts` (Task 4) and are referenced by string id.

- [ ] **Step 1: Write the failing test** `src/db/schema.test.ts`: after `resetTestDb()`, insert a user, a profile, an item, a translation with a `TranslationRecord` in `record`, a word state and a reader item; read each back and `expect` deep equality of the jsonb values and that inserting a second item with the same `url` rejects.
- [ ] **Step 2: Run** `docker compose up -d && npx vitest run src/db/schema.test.ts`. Expected: FAIL, schema module missing.
- [ ] **Step 3: Implement** schema, client, `resetTestDb`, generate and apply the migration (`db:migrate` runs against `DATABASE_URL`; tests use `DATABASE_URL_TEST`). Configure Vitest so database test files run serially.
- [ ] **Step 4: Run** the same test. Expected: PASS.
- [ ] **Step 5: Commit** `feat: database schema`.

---

### Task 4: Sources and feed ingestion

**Files:**
- Create: `src/feeds/sources.ts`, `src/feeds/clean.ts`, `src/feeds/ingest.ts`
- Test: `src/feeds/clean.test.ts`, `src/feeds/ingest.test.ts`, fixture `src/feeds/fixtures/sample.xml`

**Interfaces:**
- Produces:

```ts
export interface Source { id: string; name: string; homeLang: Lang; feedUrl: string;
  licence: string; licenceUrl: string; attribution: string; fullText: boolean; approved: boolean }
export const SOURCES: Source[];
export function sourcesFor(homeLang: Lang): Source[];          // approved only
export function getSource(id: string): Source | undefined;
export function cleanText(html: string, maxChars: number): string;
export function textHash(headline: string, body: string): string;   // sha256 hex
export async function ingestSource(source: Source, fetchXml?: (url: string) => Promise<string>):
  Promise<{ inserted: number; updated: number; skipped: number }>;
```

`cleanText`: strip tags, decode entities, collapse whitespace, trim; if longer than `maxChars`, cut at the last sentence end (`.`, `!`, `?`) at or before `maxChars`, or at the last space if there is none. `ingestSource` parses with rss-parser, uses `MAX_FULLTEXT_CHARS` when `source.fullText` else `MAX_SUMMARY_CHARS`, upserts by `url`, and updates `headline`, `body`, `textHash` only when the hash changed.

`SOURCES` starts with English Wikinews as the one candidate, `approved: false`. The implementer looks up its current feed address and licence (name, URL, required attribution wording) from the Wikinews site, fills them in, and checks whether the feed carries full article text (`fullText`). Do not guess these from memory.

- [ ] **Step 1: Write the failing tests.**

```ts
// clean.test.ts
test('strips tags and decodes entities', () =>
  expect(cleanText('<p>Fish &amp; chips&nbsp;<b>rise</b></p>', 100)).toBe('Fish & chips rise'));
test('cuts at a sentence end within the limit', () =>
  expect(cleanText('One two. Three four. Five six.', 22)).toBe('One two. Three four.'));
test('whitespace only becomes empty', () => expect(cleanText(' <br/> \n', 100)).toBe(''));

// ingest.test.ts (test database; fetchXml returns the fixture)
test('inserts items, skips ones with empty headline or body', ...)   // fixture: 3 items, 1 with empty description -> { inserted: 2, updated: 0, skipped: 1 }
test('second run with same feed changes nothing', ...)               // { inserted: 0, updated: 0, skipped: 3 }, counting unchanged as skipped
test('changed summary updates body and textHash, keeps id', ...)     // { inserted: 0, updated: 1, ... }
test('sourcesFor returns only approved sources', ...)
```

- [ ] **Step 2: Run** `npx vitest run src/feeds`. Expected: FAIL, modules missing.
- [ ] **Step 3: Implement** the three modules and the fixture.
- [ ] **Step 4: Run** the same command. Expected: 7 passed.
- [ ] **Step 5: Commit** `feat: source list and feed ingestion`.

---

### Task 5: Translation service

**Files:**
- Create: `src/translate/frequency.ts`, `src/translate/schema.ts`, `src/translate/validate.ts`, `src/translate/translate.ts`, `data/frequency/{de,es,fr,it,el}.txt`, `data/frequency/LICENCE.md`
- Test: `src/translate/validate.test.ts`, `src/translate/frequency.test.ts`, `src/translate/translate.test.ts`

**Interfaces:**
- Consumes: types; `items`, `translations` tables; `textHash`.
- Produces:

```ts
export function rankOf(lang: Lang, lemma: string): number | null;   // 1 = most common; case-insensitive
export const ModelOutput: z.ZodType<ModelOutputT>;
export interface ModelOutputT { sentences: { part: Part; source: string;
  candidates: { sourceText: string; occurrence: number; lemma: string; meaning: string; display: string; pos: Pos; confident: boolean }[];
  translation: { text: string; lemma: string | null; meaning: string | null; pos: Pos | null }[] }[] }
export function toRecord(out: ModelOutputT, headline: string, body: string, target: Lang): TranslationRecord; // throws RecordMismatch
export type ModelCall = (args: { headline: string; body: string; home: Lang; target: Lang }) => Promise<ModelOutputT>;
export async function translateItem(itemId: string, target: Lang, call?: ModelCall): Promise<'ok' | 'failed' | 'fresh'>;
```

`toRecord` rules:
- Joining the headline sentences' `source` with single spaces must equal `headline`, and likewise for body, after collapsing whitespace on both sides. Otherwise throw `RecordMismatch`.
- A candidate's offsets are computed by finding the `occurrence`-th (0-based) match of `sourceText` in `source` at word boundaries. Drop the candidate if not found, if it overlaps an earlier kept candidate, if `sourceText` contains a digit, or if it lies between a pair of quotation marks (`"…"`, `“…”`, `‘…’`, `«…»`) in `source`.
- `rank` comes from `rankOf(target, lemma)`.
- A translation token with `lemma` and `meaning` gets a `WordRef`; with pos `name` or null lemma, `word: null`.

`translateItem`: returns `'fresh'` without calling the model when a row exists with the item's current `textHash`. Otherwise call, `toRecord`, store `status 'ok'`. On schema failure or `RecordMismatch`, retry once, then store `status 'failed'`, `record null`. The default `ModelCall` uses the Anthropic SDK with structured output against `ModelOutput` (load the `claude-api` skill first); the model id comes from env `TRANSLATE_MODEL`, set by Task 10. The prompt must state: translate for a learner; split into sentences without altering a character of the source; list every noun, verb, adjective and adverb as a candidate with the dictionary form, the English meaning in this sentence as a single dictionary-form word or short phrase, and the form the word takes in your full translation of that sentence; mark proper names `name`; set `confident: false` whenever the word is idiomatic, part of a multi-word expression, or has no clean one-word equivalent.

Frequency lists: vendor a top-50,000 word list per launch language from an openly licensed source (candidate: the FrequencyWords project). Confirm its licence permits redistribution, record source and attribution in `data/frequency/LICENCE.md`. One word per line, most common first.

- [ ] **Step 1: Write the failing tests.**

```ts
// validate.test.ts — out(...) builds a ModelOutputT for headline 'Bank raises rates' and body 'The bank said "rates will rise" in 2026. Rates matter.'
test('computes offsets from sourceText and occurrence', ...)   // candidate 'bank' occurrence 0 in 'The bank said…' -> start 4, end 8
test('record mismatch when sentences do not rebuild the body', () => expect(() => toRecord(altered, h, b, 'de')).toThrow(RecordMismatch));
test('whitespace differences are tolerated', ...)
// Review Focus 2
test('drops candidate not found in the sentence, keeps the others', ...)
test('drops overlapping candidate', ...)                       // 'central bank' then 'bank' -> only the first
test('drops candidate containing a digit', ...)
test('drops candidate inside quotation marks', ...)            // 'rise' inside "rates will rise"
test('name tokens in the translation carry no word', ...)

// frequency.test.ts
test('rankOf is case-insensitive and null for unknown', () => {
  expect(rankOf('de', 'Und')).toBe(rankOf('de', 'und')); expect(rankOf('de', 'und')).toBeLessThan(50);
  expect(rankOf('de', 'zzzzqqq')).toBeNull(); });

// translate.test.ts (test database, stub ModelCall)
test('stores ok record', ...)                                   // returns 'ok'; row has status 'ok' and the item's textHash
test('does not call the model again for unchanged text', ...)   // second call returns 'fresh'; stub called once
test('retranslates when the item text changed', ...)            // stub called twice
test('two bad outputs store failed with null record', ...)      // returns 'failed'; stub called twice
```

- [ ] **Step 2: Run** `npx vitest run src/translate`. Expected: FAIL, modules missing.
- [ ] **Step 3: Implement** the four modules and vendor the lists.
- [ ] **Step 4: Run** the same command. Expected: 13 passed.
- [ ] **Step 5: Commit** `feat: translation records`.

---

### Task 6: Reader service

**Files:**
- Create: `src/reader/service.ts`
- Test: `src/reader/service.test.ts`

**Interfaces:**
- Consumes: `selectForReader`, `plainView`, `applyVerdict`, `isConfirmed`, tables, `getSource`.
- Produces:

```ts
export interface FeedEntry { itemId: string; sourceName: string; attribution: string; url: string; publishedAt: string }
export async function getFeed(userId: string, before?: string, limit = 20): Promise<FeedEntry[]>;  // reader's sources, newest first; `before` is a publishedAt cursor
export async function viewItem(userId: string, itemId: string, today: string): Promise<ItemView>;
export async function recordVerdict(userId: string, word: { lemma: string; meaning: string }, verdict: Verdict, today: string): Promise<WordState>;
export async function countKnown(userId: string): Promise<number>;   // confirmed words in the active target language
```

`viewItem`, in one transaction that first locks the reader's `profiles` row (`SELECT … FOR UPDATE`):
1. Load the translation for (item, profile.targetLang). If none or `status 'failed'`: return `plainView(headline, body)`, write nothing.
2. Load the reader's word states for that language and the `reader_items` row. If the row's `textHash` differs from the translation's, treat `stored` as null and overwrite the row.
3. `selectForReader`; upsert `reader_items` with `store`; insert `word_states` rows with `status 'offered'` for `newPooled` (`pooled true`) and `newUnpooled` (`pooled false`), ignoring keys that already exist.
4. Set `profiles.lastActiveAt = now()`.

`recordVerdict` loads the state for the active target language, applies `applyVerdict`, upserts, returns it.

- [ ] **Step 1: Write the failing tests** (test database; a helper seeds a user with profile `en`→`de`, one item, and an `'ok'` translation built with `sent(...)` fixtures):

```ts
test('first view offers new words and stores the choice', ...)       // offered rows == store.offers, all pooled
test('second view returns the same view and adds no rows', ...)
test('verdict moves offered to learning; word stays foreign on next view', ...)
test('pool limit holds across items', ...)                           // 6 items x 5 candidates viewed in turn -> exactly 20 offered pooled rows; items 5 and 6 show no new words
test('judging words frees the pool', ...)                            // after 3 verdicts, a further item offers 3
// Review Focus 3
test('concurrent views never exceed the pool', async () => {         // Promise.all over 8 items x 5 candidates
  await Promise.all(itemIds.map(id => viewItem(userId, id, T)));
  expect(await pooledOfferedCount(userId)).toBe(20); });
// Review Focus 4
test('no translation -> plain English, nothing written', ...)
test('failed translation -> plain English', ...)
test('text changed since first view -> choice is recomputed without error', ...)
test('word states are per target language', ...)                     // switch profile to 'es', view, switch back: 'de' states unchanged
test('getFeed returns only the sources the reader chose, newest first, paged by cursor', ...)
test('countKnown counts confirmed words only', ...)
```

- [ ] **Step 2: Run** `npx vitest run src/reader`. Expected: FAIL, module missing.
- [ ] **Step 3: Implement** `src/reader/service.ts`.
- [ ] **Step 4: Run** the same command. Expected: 12 passed.
- [ ] **Step 5: Commit** `feat: reader service`.

---

### Task 7: Scheduled ingest job

**Files:**
- Create: `scripts/ingest.ts`, `src/feeds/plan.ts`
- Test: `src/feeds/plan.test.ts`

**Interfaces:**
- Consumes: `SOURCES`, `ingestSource`, `translateItem`, tables.
- Produces: `npm run ingest` (one pass, exits); and

```ts
export async function activePairs(now: Date): Promise<{ sourceId: string; targetLang: Lang }[]>;
   // distinct (user_sources.sourceId, profiles.targetLang) for readers with lastActiveAt within ACTIVE_READER_DAYS
export async function itemsToTranslate(sourceId: string, targetLang: Lang, now: Date): Promise<string[]>;
   // item ids of this source fetched in the last 24h with no translation at the current textHash, newest first,
   // capped so that translations created for this (source, target) in the last 24h + result <= ITEMS_PER_SOURCE_PER_DAY
```

`scripts/ingest.ts`: for each approved source, `ingestSource`; then for each active pair, `translateItem` for each id from `itemsToTranslate`, sequentially; log one summary line per source and per pair; a failure in one source or item is logged and does not stop the pass. The README documents running it every `FEED_INTERVAL_MINUTES` with cron.

- [ ] **Step 1: Write the failing tests** `src/feeds/plan.test.ts`:

```ts
test('pairs come only from readers active in the last 14 days', ...)
test('pair is listed once however many readers share it', ...)
test('already translated items are excluded; changed items are included', ...)
test('daily cap: 28 translated today + 10 pending -> 2 ids, newest first', ...)
```

- [ ] **Step 2: Run** `npx vitest run src/feeds/plan.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `src/feeds/plan.ts` and `scripts/ingest.ts`.
- [ ] **Step 4: Run** the same command. Expected: 4 passed. Then `npm run ingest` against the dev database with no approved sources. Expected: exits 0, logs "0 sources".
- [ ] **Step 5: Commit** `feat: scheduled ingest job`.

---

### Task 8: Accounts, onboarding, settings

**Files:**
- Create: `src/auth.ts`, `src/app/api/auth/[...nextauth]/route.ts`, `src/app/page.tsx` (landing with sign-in), `src/app/onboarding/page.tsx`, `src/app/settings/page.tsx`, `src/app/api/profile/route.ts`, `src/reader/profile.ts`, `src/middleware.ts`
- Test: `src/reader/profile.test.ts`

**Interfaces:**
- Produces:

```ts
export const ProfileInput: z.ZodType<{ homeLang: Lang; targetLang: Lang; sourceIds: string[] }>;
export async function saveProfile(userId: string, input: unknown): Promise<void>;   // throws ProfileError with a reader-facing message
export async function getProfile(userId: string): Promise<{ homeLang: Lang; targetLang: Lang; sourceIds: string[] } | null>;
```

`saveProfile` rejects: `homeLang` not in `HOME_LANGS`; `targetLang` not in `TARGET_LANGS` or equal to `homeLang`; empty `sourceIds`; any id that is not an approved source for `homeLang`. It replaces the reader's `user_sources` rows and leaves `word_states` untouched.

Auth.js: Drizzle adapter, database sessions, Google provider and an email-link provider over SMTP (env: `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `EMAIL_SERVER`, `EMAIL_FROM`). Follow the current Auth.js documentation rather than memory. Middleware: signed-out visitors to `/feed`, `/onboarding`, `/settings` go to `/`; signed-in readers with no profile go to `/onboarding`.

Pages: onboarding and settings share one form (home language, target language, source checkboxes showing each source's name and licence). Settings also shows the line `N words known` from `countKnown` and a sign-out button. Nothing else.

- [ ] **Step 1: Write the failing tests** `src/reader/profile.test.ts`:

```ts
test('saves and reads back a profile', ...)
test('rejects target equal to home', ...)
test('rejects unknown or unapproved source', ...)
test('rejects empty source list', ...)
test('changing target language keeps existing word states', ...)
```

- [ ] **Step 2: Run** `npx vitest run src/reader/profile.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** profile module, auth, route, pages, middleware.
- [ ] **Step 4: Run** the same command. Expected: 5 passed. Then by hand with `npm run dev`: sign in by email link (use a local SMTP catcher), land on onboarding, save, land on `/feed` (a placeholder until Task 9), open settings, see `0 words known`.
- [ ] **Step 5: Commit** `feat: accounts, onboarding and settings`.

---

### Task 9: Reading screen

**Files:**
- Create: `src/app/feed/page.tsx`, `src/app/feed/ItemCard.tsx`, `src/app/feed/Sentence.tsx`, `src/app/feed/WordPopover.tsx`, `src/app/api/feed/route.ts`, `src/app/api/items/[id]/view/route.ts`, `src/app/api/words/verdict/route.ts`, `src/app/feed/feed.css`
- Test: `src/app/feed/Sentence.test.tsx` (add `@testing-library/react` and `jsdom`), `e2e/read.spec.ts` (Playwright)

**Interfaces:**
- Consumes: `getFeed`, `viewItem`, `recordVerdict`; `ItemView`, `Segment`.
- Produces: `GET /api/feed?before=` → `FeedEntry[]`; `POST /api/items/:id/view` → `ItemView`; `POST /api/words/verdict` body `{ lemma, meaning, verdict }` → `WordState`. All three return 401 when signed out. "Today" is the server's UTC date.

Behaviour:
- `/feed` lists `FeedEntry` shells (source name, relative time, attribution, "Read original" link opening the source URL in a new tab) and loads the next page when the end is reached.
- An `ItemCard` requests its view the first time at least half of it is on screen (IntersectionObserver), once. Until then it shows a fixed-height placeholder. This request is what counts as "shown".
- Word segments render as buttons, visually distinct; `due` ones more strongly (for example a solid underline against a dotted one). Tapping one opens the popover: `text = original`, then `Practise more` and `Got it`. Tapping elsewhere or pressing Escape closes it with no request.
- A verdict posts, closes the popover, and clears the `due` mark on every occurrence of that key on the page. It does not reload or reflow the item.
- A flipped sentence has a small control that toggles showing `original` beneath it.
- Phone first: readable at 360 px wide with no horizontal scroll; tap targets at least 44 px high; works in light and dark colour schemes.

- [ ] **Step 1: Write the failing component tests** `Sentence.test.tsx`:

```ts
test('renders text and foreign words in order', ...)                 // 'The ' + button 'Regierung' + ' said.'
test('tapping a word shows the original and both buttons', ...)      // 'Regierung = government', 'Practise more', 'Got it'
test('Got it calls onVerdict with lemma, meaning, got and closes', ...)
test('Escape closes without calling onVerdict', ...)
test('due word has the due class; it is removed after a verdict', ...)
test('flipped sentence can reveal its original', ...)
```

- [ ] **Step 2: Run** `npx vitest run src/app/feed`. Expected: FAIL.
- [ ] **Step 3: Implement** components, routes, page and styles.
- [ ] **Step 4: Run** the same command. Expected: 6 passed.
- [ ] **Step 5: End-to-end test** `e2e/read.spec.ts` at a 390x844 viewport against a seeded test database (one approved test source, three items with stub translations, a signed-in session inserted directly): open `/feed`; first item shows exactly one foreign word per sentence; tap it, press `Got it`; reload; the word is still foreign; `/settings` shows `1 words known`; the page has no horizontal scroll. Run `npx playwright test`. Expected: 1 passed.
- [ ] **Step 6: Commit** `feat: reading screen`.

---

### Task 10: Sources, model choice and caps (owner sign-off)

This task ends in decisions by the product owner. Do not enable a source or set launch caps without them.

**Files:**
- Create: `scripts/cost-sample.ts`, `docs/launch/sources.md`, `docs/launch/translation-sample.md`
- Modify: `src/feeds/sources.ts`, `src/config/tuning.ts`, `.env.example`, `README.md`

**Interfaces:**
- Consumes: `ingestSource`, the default `ModelCall`, `toRecord`.
- Produces: `npm run cost-sample -- --source <id> --items 20 --targets de,es,fr,it,el --models <id,id>`; prints, per model and target: items translated, failures, candidates kept and dropped, input and output tokens, and cost per item computed from current prices looked up through the `claude-api` skill (not from memory). Writes the records to `work/cost-sample/` for reading.

- [ ] **Step 1: Propose sources.** Write `docs/launch/sources.md`: for each candidate openly licensed English-language source (start with Wikinews; look for others, such as public broadcasters publishing under an open licence), give the feed address, the licence name and link, the licence wording that permits modification and public reuse, the attribution and any share-alike duty, and whether full text is available. Aim for up to ten; list fewer if fewer qualify, and say so.
- [ ] **Step 2: Owner approves sources.** Set `approved: true` only for the ones the owner approves.
- [ ] **Step 3: Run the sample** on 20 real items from an approved source for all five targets, on two model tiers (a smaller and a larger current Claude model, ids from the `claude-api` skill).
- [ ] **Step 4: Check quality by hand.** For each target language and model, read 50 kept candidates in context and count wrong meanings. Record counts, the cost per item, and the projected monthly cost at `sources x 5 targets x ITEMS_PER_SOURCE_PER_DAY` in `docs/launch/translation-sample.md`, with a recommendation. A model whose wrong-meaning count is above 1 in 50 for any language is not recommended; if none passes, say so and propose a tighter prompt before anything launches.
- [ ] **Step 5: Owner confirms** the model and `ITEMS_PER_SOURCE_PER_DAY`. Set `TRANSLATE_MODEL` in `.env.example` and the cap in `tuning.ts`.
- [ ] **Step 6: Verify the whole loop** on the dev database: `npm run ingest`, sign in, read real items on a phone-sized window, give verdicts across two days of feed. Expected: items appear within 15 minutes of the feed, new words stop after 20 unjudged, attribution and "Read original" are on every item.
- [ ] **Step 7: Commit** `chore: approved sources, model and caps`.

Hosting and deployment are left open by the spec and are not in this plan.
