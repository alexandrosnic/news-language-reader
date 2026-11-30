# Changelog

## 2026-11-30 - Task 1: scaffold and word scheduling rules
- Scaffolded Next.js (App Router, TypeScript, `src/`, ESLint) in place; added Vitest (`npm test` = `vitest run`, passes with no test files).
- Added `src/config/tuning.ts` (all tunable constants), `src/config/languages.ts` (home/target languages, display names) and `src/core/types.ts` (shared types, `wordKey`).
- Added `src/core/schedule.ts`: `applyVerdict`, `isConfirmed`, `isDue`, `addDays`, with tests in `src/core/schedule.test.ts`.
- `.superpowers/` added to `.gitignore`.
