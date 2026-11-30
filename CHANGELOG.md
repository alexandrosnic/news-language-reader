# Changelog

## 2026-11-30 - Task 1: scaffold and word scheduling rules
- Scaffolded Next.js (App Router, TypeScript, `src/`, ESLint) in place; added Vitest (`npm test` = `vitest run`, passes with no test files).
- Added `src/config/tuning.ts` (all tunable constants), `src/config/languages.ts` (home/target languages, display names) and `src/core/types.ts` (shared types, `wordKey`).
- Added `src/core/schedule.ts`: `applyVerdict`, `isConfirmed`, `isDue`, `addDays`, with tests in `src/core/schedule.test.ts`.
- `.superpowers/` added to `.gitignore`.

## 2026-11-30 - Task 2: choosing what is foreign
- Added `src/core/select.ts`: `selectForReader` (new-word picking within sentence/item/pool budgets, foreign display, sentence flips, stored-choice reuse) and `plainView`.
- Added test helpers `src/core/fixtures.ts` (`sent`, `state`) and `src/core/select.test.ts` (15 tests).
