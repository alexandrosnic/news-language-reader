# News language reader: design

Date: 2026-11-30
Status: awaiting approval
Working name: "news language reader" (no product name chosen yet)

## Intent

People who want to learn a language rarely keep up a study habit, but most
already read the news every day. This product puts the learning inside that
habit. The reader sees news in the language they already know, with a few
words shown in the language they are learning. As they come to know more
words, more of the text is shown in the new language, until whole sentences
and eventually whole items are foreign.

It is a product for the public: accounts, many language pairs, a choice of
news sources.

## Terms

- **Home language**: the language the reader already knows. The news is
  sourced in this language.
- **Target language**: the language the reader is learning.
- **Item**: one news entry from a feed (headline, summary, link).
- **Word**: a dictionary form in the target language together with its
  home-language meaning (for example the German "gehen" = "go", whatever
  ending it carries in a given sentence). "Bank" = "bank" and "Bank" =
  "bench" are two different words, each tracked on its own. (Designer's
  call, made because a wrong meaning is the main anti-goal.)

## Goals

1. A reader signs in, picks a home language, a target language and news
   sources, and gets a feed of current items.
2. Each item is shown in the home language with some words replaced by their
   target-language equivalents, correct for the meaning in that sentence.
3. For each foreign word the reader can see the original and say "Practise
   more" or "Got it". That verdict drives when the word is asked about again,
   in the manner of Anki.
4. The share of foreign text grows with the reader's known-word list: more
   words per sentence first, then whole sentences.
5. The design holds for any language pair; adding a pair needs no code change
   beyond configuration and, if needed, a source list in the new home
   language.

## Non-goals (this version)

- Points, streaks, badges, leaderboards, visible levels. The flashcard
  verdict is the only game mechanic (decided by the product owner).
- A native Android or iOS app. A phone-friendly website is enough (decided).
- News from mainstream publishers. The first version uses openly licensed
  sources only. Where a source's licence allows the full text to be reused,
  the full text may be shown; otherwise the item is headline and summary
  with a link to the original.
- The browser extension (approach C below). Possible later companion.
- Readers adding arbitrary feed addresses. Sources come from a curated list.
- Audio, pronunciation, grammar lessons, typed answers.
- Payments and subscriptions.

## Anti-goals

- A wrong meaning shown with confidence. A learner cannot tell, so a wrong
  translation does damage. Quality of the in-context word meaning matters
  more than coverage: when unsure, leave the word in the home language.
- Reading that feels like a quiz. Verdicts are offered, never forced; the
  reader can always just read.
- Stale news. If the feed is hours behind the publisher, the habit this rides
  on is gone.
- Republishing publishers' content beyond what their feeds and terms allow.

## Constraints

- News rights: only text the source's licence allows is stored and shown,
  always with the publisher's name and a link to the original. Each source on
  the curated list must have terms that permit this use, and "this use"
  includes showing the text altered (words swapped, sentences translated) in
  a public product. That check is part of adding a source, and the product
  owner signs off on each source (decided).
- The first version uses openly licensed sources only: ones whose licence
  explicitly allows modification and public reuse, such as Wikinews and
  public broadcasters with open terms (decided). The builder proposes
  candidates with their licence text; the owner approves. Attribution and
  any share-alike duty the licence carries must be met in the item display.
  Mainstream publishers come later, by agreement.
- Launch scale (decided): about ten sources, five target languages, a
  private beta of tens to hundreds of readers. No monthly budget figure is
  set; the cost per item is measured on a sample of real items during
  planning and the daily caps are sized from that, for the owner to confirm.
- Translation cost scales with (items x target languages), not with readers.
  It must be bounded (see "Translation service").
- Word-by-word substitution only works while most of the sentence is in the
  home language. Past that point grammar and word order differ, so the
  sentence must switch to a real translation.

## Approaches considered

**A. Web app with pre-translated items (chosen).** The server pulls each
feed and has an AI model translate every item once per target language,
recording each word's meaning in its sentence plus a full translation of each
sentence. Each reader's view is assembled from that shared translation and
their own word list. Trade-off: a running cost per item per target language;
summaries only until publishers agree to more.

**B. Same app with dictionary lookup.** No running cost, but a fixed
dictionary picks wrong meanings for ambiguous words, mishandles endings, and
cannot produce whole-sentence translations. It breaks the "wrong meaning"
anti-goal and stalls at the early stage.

**C. Browser extension.** Swaps words on any news site the reader visits.
Full articles with no rights problem, but in practice desktop-only, with no
news picker, and most news reading happens on phones.

The product owner chose A. It is the only one that delivers both the news
picker and the path from single words to whole sentences. C could follow
later using the same translation service and word lists.

## How it works

### The reader's experience

```
 Sources: Wikinews                English -> German
 ───────────────────────────────────────────────────
 Markets rally as central bank holds rates
 Wikinews · 2h ago · Read original ->

 The [Regierung] said on Monday that the new
 budget would protect small [Unternehmen].

        ┌─ Regierung = government ─┐
        │ [Practise more] [Got it] │
        └──────────────────────────┘
```

- Onboarding: sign in, choose home language, target language, and sources
  from the curated list for that home language. All three can be changed
  later in settings. A reader has one active target language at a time; word
  lists are kept per target language, so switching back loses nothing.
- The feed lists recent items from the chosen sources, newest first.
- Foreign words are visually distinct. Tapping one shows the original and
  the two buttons. Tapping elsewhere dismisses without a verdict.
- A sentence shown wholly in the target language can be tapped to show the
  original sentence. Its individual words can still be tapped and judged.
- A plain progress line (for example "214 words known") is allowed in
  settings. Nothing more.

### Word states and scheduling

Each reader has, per target-language word, one of:

- **Unseen**: never shown as foreign.
- **Offered**: shown as foreign in an item the reader opened, but not yet
  judged. Keeps appearing as foreign wherever it occurs.
- **Learning**: the reader has given at least one verdict. Shown as foreign
  whenever it occurs. Has a "due" date.
- **Known**: shown as foreign whenever it occurs; no longer asked about.

Progress follows verdicts, never mere display (designer's call). A reader who
scrolls without tapping must not drift into text they cannot read.

Rules:

- A word becomes Offered when it is shown as foreign in an item the reader
  opened or scrolled into view; the client reports this.
- A word becomes Learning on its first verdict, whichever button is pressed.
- "Got it" lengthens the gap before the word is due again (builder's choice
  of schedule; a simple doubling ladder such as 1, 3, 7, 16, 35 days is
  enough). After the gap exceeds about two months, the word becomes Known.
- "Got it" on a word that is not yet due is recorded but does not lengthen
  the gap, so a word cannot reach Known in one sitting.
- "Practise more" resets the gap to the shortest step.
- A word counts as **confirmed** once it has at least one "Got it" and its
  latest verdict is not "Practise more". Known words are confirmed.
- Unlike Anki, a word can only be reviewed when it turns up in an item. "Due"
  therefore means "ask next time it occurs on or after this date". A due word
  is marked a little more strongly than other foreign words to invite a tap.
- No verdict means no change. A reader who only reads is never penalised.
- A Known word can be tapped and sent back to Learning with "Practise more".

### Choosing what is foreign in an item

For a given reader and item:

1. Every Offered, Learning or Known word that occurs is shown foreign.
2. New words are introduced up to a budget: at most one new word per
   sentence and a small number per item (start at five; tune later). On top
   of that, a reader may hold only a limited number of Offered words at once
   (start at twenty). When that pool is full, no new words are introduced
   until the reader judges some. This is the pace limit: it needs no daily
   cap and it stops for a reader who stops tapping. Among candidates, prefer
   words that are more common in the target language, so the reader learns
   useful words first.
3. Only nouns, verbs, adjectives and adverbs are candidates at first. Names,
   numbers, and quoted speech are never swapped. Small grammatical words
   (articles, prepositions) only appear through whole-sentence flips.
4. A sentence flips to its full target-language translation when at least
   80% of its candidate words are confirmed for this reader (threshold
   tunable). Words in a flipped sentence that the reader has not met become
   Offered, and do not count against the Offered pool limit.

The choice must be stable: reopening an item shows the same foreign words,
plus any the reader has since learned. The new words chosen for a reader in
an item are therefore stored the first time the item is shown to them.

A brand-new reader has no known words, so their first items show only the
new-word budget: roughly one foreign word per sentence. That is the "one
word of a sentence" starting point from the original idea.

### Translation service

For each item and each target language that has at least one active reader
subscribed to that item's source, the server produces one shared record:

- the item split into sentences;
- for each candidate word in each sentence: its position in the home-language
  text, the target-language dictionary form, the form it should be displayed
  in, and its part of speech;
- a full target-language translation of each sentence, with each of its words
  linked to a dictionary form so they can be tapped and tracked;
- a confidence flag per word; low-confidence words are not offered as
  candidates.

This is done once and reused for every reader of that language pair. Readers'
views are assembled from this record plus their word states, with no AI call
at read time.

Cost bounds: translate only for (source, target language) combinations that
have active readers; cap items per source per day; never re-translate an
item unless the feed text changed.

### Builder's calls made here (not decided by the product owner)

These are the designer's choices and can be changed at planning time:

- TypeScript throughout; one Next.js application serving pages and the API.
- PostgreSQL for accounts, word states, sources, items and translations.
- Sign-in by email link and Google, through an established auth library
  rather than hand-rolled.
- A scheduled background job pulls feeds every 10 to 15 minutes and queues
  translation.
- Translation uses a Claude model through the Anthropic API with structured
  output; the specific model is picked at planning time on a cost and quality
  test over a sample of real items.
- Launch content: English as the home language, with a curated list of
  openly licensed English-language sources, and German, Spanish, French, Italian and Greek as
  target languages. The data model treats home and target language as plain
  fields so other pairs are configuration.
- Display form of a swapped single word: the form the word takes in the full
  sentence translation; nouns keep target-language capitalisation.

## Left to the builder

- Database schema, API shape, page structure, visual design within the
  sketch above.
- The exact review schedule and the tunable numbers (new-word budget, flip
  threshold, feed interval, daily caps).
- The word-frequency source used to rank new-word candidates.
- The translation prompt, its output format, and how its quality is checked
  before launch (a hand-reviewed sample per target language is the minimum).
- Which specific publishers go on the launch list, subject to the rights
  check.
- Hosting and deployment.
- Test strategy. The logic that picks foreign words and the scheduling rules
  are pure functions of (translation record, word states, date) and should be
  tested as such.

## Open items for later versions

- Full articles, by agreement with publishers.
- Browser extension sharing the same word lists.
- Home languages other than English.
- An installable app if the website proves the habit.
