# Code-switching engine: design

Date: 2026-12-03
Status: design; no engine code exists yet.

## Problem

Grammatical code-switching under a vocabulary budget.

Given an English sentence, its German translation, and the set of German
words one reader knows, produce a sentence that is partly English and partly
German and is still grammatical. Three rules define "grammatical" here:

1. **Equivalence constraint.** A switch between languages is allowed only at
   a point where the word order of both languages agrees on either side of it
   (Poplack's Equivalence Constraint).
2. **Agreement units move together.** An article, its adjectives and their
   noun agree in case, gender and number in German, so they switch as one
   block or not at all.
3. **Vocabulary budget.** The reader meets at most one unknown word per
   sentence.

Example, for "The government protects the small companies" /
"Die Regierung schützt die kleinen Unternehmen":

| Reader knows | Output |
|---|---|
| nothing | The **Regierung** protects the small companies. |
| Regierung | The Regierung protects **die kleinen Unternehmen**. |
| Regierung, klein, Unternehmen | Die Regierung **schützt** die kleinen Unternehmen. |

The purpose is language learning by reading: a reader sees text in the
language they know, with more of it in the language they are learning as
their vocabulary grows.

## The system

Built from scratch. No natural-language libraries, no model calls, no
network, no database.

| Part | Does |
|---|---|
| Treebank reader | Reads CoNLL-U: tokens, dictionary forms, grammar features, dependency trees, multiword tokens. |
| Aligner | Links each English word to its German counterpart, using the two trees. |
| Inflection interpreter | Produces a word form from a dictionary form and features, driven by a per-language rule file in a small rule language with its own interpreter. |
| Planner | Chooses which blocks switch language so that all three rules above hold, preferring the output with the most German. |
| Simulation | Plays five reader levels through 30 days of reading with spaced review, deterministically, to show behaviour over time. |

A local web page displays results. It is a viewer only.

## Data

- A parallel English-German set written by the author and released under
  CC0: about 300 original news-style sentences, annotated in CoNLL-U.
- About 60 of those are held out: annotated in a separate pass and not looked
  at while the rule files are written.
- About 120 sentences are word-aligned by hand to score the aligner.
- The held-out sentences and all hand alignments are the author's own work,
  with no helper, so that the scores measure the engine.
- German first. Spanish follows as a second rule file and a second set.

## The bar

Checked by a program.

Held first:

- **Round trip.** With every word known, the output equals the German
  sentence token for token. With no word known, it equals the English one.
- **Invariants, 100% of emitted sentences.** At most one unknown word; no
  agreement unit split; no switch where the equivalence constraint forbids
  one.

Then:

- **Inflection.** Exact match between generated forms and the annotated
  forms on the held-out sentences.
- **Aligner.** Scored against the hand alignments.
- **Simulation.** Over 30 days the share of German rises at every reader
  level and no invariant is ever broken.
- **Second language.** Spanish reaches the same bars with a new rule file
  and no change to the engine.

Pass marks for inflection and the aligner are set from a first baseline.

## Not in scope

- Sign-in, accounts, a news feed, live news.
- Any call to an AI model or translation service. The translations are part
  of the hand-written data.
- A database, Docker, hosting.

## Stack

TypeScript on Node. Vitest for tests. Everything runs offline.

## Order of work

1. Treebank reader and the round-trip harness.
2. Rule interpreter and German agreement.
3. Planner with the invariants.
4. Aligner, scored against the hand alignments.
5. Spanish as a second rule file.
6. Simulation and the viewer page.

## About this repository

The branch `first-version` holds an earlier, separate project: a news reader
web app with sign-in, a feed importer and AI translation. The engine reuses
none of its code. It is kept only as history.
