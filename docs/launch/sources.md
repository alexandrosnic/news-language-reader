# Launch sources: proposal for the product owner

Prepared 2026-11-30. Nothing here is approved: every source in `src/feeds/sources.ts` stays `approved: false` until you decide. This is a research summary, not legal advice. Each licence claim below carries the wording and the page it came from; I fetched every page and feed myself on 2026-11-30.

## What was asked, and the short answer

Sources whose licence explicitly allows **modifying** the text and **public, including commercial, reuse**. English-language, current news. The app shows each item with a translation and a word-by-word gloss, which is a modification of the text, so "you may read and quote it" licences do not count.

**Five sources qualify on licence. Four of them have a feed I confirmed returns current items. The fifth (Wikipedia "In the news") qualifies on licence but has no RSS/Atom feed and carries only one-sentence blurbs.** I did not find ten. English Wikinews, the obvious first choice, closed in May 2026 and has no current news (see its section).

| # | Source | Licence | Feed (checked 2026-11-30) | Text in feed | Share-alike | My view |
|---|---|---|---|---|---|---|
| 1 | Global Voices | CC BY 3.0 | RSS, 15 items | full article | no | Good fit; feature journalism, not breaking news |
| 2 | GOV.UK news and communications | Open Government Licence v3.0 | Atom, 20 items | short summary | no | Good licence; summaries are one or two sentences |
| 3 | European Commission press corner | CC BY 4.0 | RSS, 10 items | short summary | no | Good licence; official statements, dry text |
| 4 | 360info | CC BY 4.0 | RSS, 10 items | full article | no | Good fit; expert explainers on current events, not news reports |
| 5 | Wikipedia "In the news" | CC BY-SA 4.0 | JSON API, 4 items, no RSS/Atom | one sentence each | **yes** | Weak fit; needs an adapter |

If you want real news-agency style reporting, none of the open-licence sources provide it at volume: the news outlets I checked that publish under Creative Commons all forbid changes or commercial use (see "Considered and rejected").

How the app would handle the common duties: each item already stores a "Read original" link and an attribution string. The licences below mostly ask for the same three things: credit the source, link the licence, and say the text was changed (a translation and gloss count as a change). Wording per source is given so the item footer can carry it.

---

## 1. Global Voices (English)

- **Feed:** `https://globalvoices.org/feed/` (RSS 2.0). Fetched 2026-11-30: HTTP 200, **15 items**, dated 2026-11-19 to 2026-11-30.
- **Licence:** Creative Commons Attribution 3.0 (CC BY 3.0), https://creativecommons.org/licenses/by/3.0/
- **Wording that permits modification and public (including commercial) reuse.**
  Global Voices Republishing Guidelines (http://globalvoicesonline.org/about/global-voices-attribution-policy/, updated 9 April 2025):
  > "Unless otherwise stated, all content created by Global Voices is published under a Creative Commons Attribution-Only license. This means that anyone, anywhere has the right to: Share — copy and redistribute the material in any medium or format. Adapt — remix, transform, and build upon the material for any purpose, even commercially."

  The site footer on https://globalvoices.org/ says: "This site is licensed as Creative Commons Attribution 3.0." The CC BY 3.0 deed (https://creativecommons.org/licenses/by/3.0/) says: "Adapt — remix, transform, and build upon the material for any purpose, even commercially."
- **Attribution required.** Global Voices: "When you share, republish or translate our stories, you must include a link to the original Global Voices story and the name of the author at the top of the republished post. Example: This story by Lahar Sarsen originally appeared on Global Voices on March 10, 2014." The licence adds: "You must give appropriate credit, provide a link to the license, and indicate if changes were made." The CC BY 3.0 legal code (https://creativecommons.org/licenses/by/3.0/legalcode) says an adaptation, "including any translation in any medium, takes reasonable steps to clearly label, demarcate or otherwise identify that changes were made to the original Work", e.g. "The original work was translated from English to Spanish." Global Voices also asks (not a condition): "Please let us know when you republish our stories".
- **Share-alike:** none. The modified text does not have to carry any particular licence.
- **Text in the feed:** full article. `content:encoded` is the whole story as HTML (median about 14,000 characters); `description` is a one-sentence teaser. The app would set `fullText: true`; at 14,000 characters the stories are longer than `MAX_FULLTEXT_CHARS` (6000), which cuts at a sentence end.
- **Doubts:**
  - Pictures, video and audio: "Photos, video, audio sourced from other creators may not always be available on the same terms." The app uses text only, so this only matters if images are ever shown.
  - The feed includes appeals that are not stories (for example "Support Global Voices' January Spotlight" was in the 2026-11-30 feed); these would be translated unless filtered.
  - Global Voices has a "Policy on AI" (https://globalvoices.org/about/global-voices-policy-on-ai/) that limits LLM use in its **own** writing and translation. It does not restrict reusers, and the licence says no more than quoted above, but it shows the publisher dislikes machine translation. Worth a courtesy note to them, which they ask for anyway.
  - Stories are features and analysis from around the world, published about one a day, so they are not "breaking news".
  - The footer says CC BY 3.0 while the guidelines read like the 4.0 text. Both permit adaptation; I would cite 3.0 as the stricter, stated one.

## 2. GOV.UK news and communications (UK government)

- **Feed:** `https://www.gov.uk/search/news-and-communications.atom` (Atom). Fetched 2026-11-30: HTTP 200, **20 entries**, all from 2026-11-30 (10:00 to 15:14 UTC). Department-specific feeds exist on the same pattern.
- **Licence:** Open Government Licence v3.0 (OGL), https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/
- **Wording.** GOV.UK Terms and conditions (https://www.gov.uk/help/terms-conditions): "Most content on GOV.UK is subject to Crown copyright protection and is published under the Open Government Licence (OGL), which also sets out which content is exempt." The OGL v3.0: "You are free to: copy, publish, distribute and transmit the Information; adapt the Information; exploit the Information commercially and non-commercially for example, by combining it with other Information, or by including it in your own product or application."
- **Attribution required.** OGL: "acknowledge the source of the Information in your product or application by including or linking to any attribution statement specified by the Information Provider(s) and, where possible, provide a link to this licence. If the Information Provider does not provide a specific attribution statement, you must use the following: Contains public sector information licensed under the Open Government Licence v3.0." Also: "This licence does not grant you any right to use the Information in a way that suggests any official status or that the Information Provider and/or Licensor endorse you or your use of the Information." A translation and gloss should not be presented as the Government's own words.
- **Share-alike:** none.
- **Text in the feed:** summary only (median about 130 characters, one sentence). Full text exists: each item's JSON at `https://www.gov.uk/api/content/<path>` carries the body (the one I tried, a `news_story`, had 3,164 characters of body HTML). Using it would need a small adapter; the feed alone gives only the summary line.
- **Doubts:**
  - OGL exemptions: "personal data in the Information; ... departmental or public sector organisation logos, crests and the Royal Arms ...; military insignia; third party rights the Information Provider is not authorised to license; other intellectual property rights". The GOV.UK terms add: "If any content is not subject to Crown copyright protection or published under the OGL, we'll usually credit the author or copyright holder." Individual pages (photos, quoted material) can be exceptions, so per-item checks are not possible at scale; the risk is mainly images, which the app does not use.
  - These are government announcements (policy, awards, funding), not independent journalism. Some are speeches.

## 3. European Commission press corner

- **Feed:** `https://ec.europa.eu/commission/presscorner/api/rss?language=en` (RSS 2.0). Fetched 2026-11-30: HTTP 200, **10 items**, dated 2026-11-27 to 2026-11-30.
- **Licence:** Creative Commons Attribution 4.0 (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/
- **Wording.** European Commission legal notice (https://commission.europa.eu/legal-notice_en): "Unless otherwise indicated (e.g. in individual copyright notices), content owned by the EU on this website is licensed under the Creative Commons Attribution 4.0 International (CC BY 4.0) licence. This means that reuse is allowed, provided appropriate credit is given and changes are indicated." The CC BY 4.0 deed (https://creativecommons.org/licenses/by/4.0/): "Adapt — remix, transform, and build upon the material for any purpose, even commercially."
- **Attribution required:** "appropriate credit", link to the licence, "indicate if changes were made" (CC BY 4.0 deed: "You must give appropriate credit, provide a link to the license, and indicate if changes were made."). Credit "European Commission" and link the press release.
- **Share-alike:** none.
- **Text in the feed:** a short summary, about 240 characters, which starts with a header ("European Commission Press release Brussels, 30 Nov 2026 Today, ..."). The full text of a release is available as JSON from `https://ec.europa.eu/commission/presscorner/api/documents?reference=IP/26/2621&language=en` (field `htmlContent`; I fetched it, HTTP 200). That needs a small adapter.
- **Doubts:**
  - I confirmed the CC BY 4.0 statement on the Commission's legal notice page. The press corner is a separate JavaScript site; I did not find a licence notice on the press corner itself, so I am relying on the Commission-wide notice.
  - The legal notice excludes "logos and names" and says "You may be required to clear additional rights if a specific content depicts identifiable private individuals or includes third-party works." Text-only use avoids most of this.
  - The feed mixes press releases, statements and a "Daily News" digest. Content is official and formal (state aid, payment requests), not general news.

## 4. 360info

- **Feed:** `https://360info.org/feed/` (RSS 2.0). Fetched 2026-11-30: HTTP 200, **10 items**, dated 2026-11-05 to 2026-11-30 (so roughly two to three a week).
- **Licence:** Creative Commons Attribution 4.0 International, https://creativecommons.org/licenses/by/4.0/
- **Wording.** 360info Terms of Use (https://360info.org/about-us/terms-of-use/): "We support open access and licence all content created and distributed by 360info under the terms of the Creative Commons Attribution 4.0 International Licence (CCL) except for: The 360 logo. Third party copyright for materials for which consent must be obtained." and "Adapt — remix, transform, and build upon content and data for any purpose, even commercially." Disclaimer and copyright page (https://360info.org/about-us/disclaimer-and-copyright/): "Except where otherwise noted, content on this site is licensed under a Creative Commons Attribution 4.0 International license."
- **Attribution required** (Terms of Use): "You must give appropriate credit, provide a link to the licence, and indicate if changes were made." "If you republish an article, you must always attribute the Author/s and 360info as the creator of the material." "You must indicate if changes were made by saying, depending on the situation, 'by 360info' or 'with 360info', preferably in the byline." Their example for an article with changes: "Written by Jane Smith, ... Originally published under Creative Commons with 360info".
- **Share-alike:** none.
- **Text in the feed:** full article (`content:encoded`, median about 10,500 characters). `description` is a roughly 650-character lead.
- **Doubts:**
  - "You must make sure you are licensed to republish any images or graphics. Copyright terms will be listed in the image caption." Text only avoids this.
  - These are expert analysis pieces by academics (for example on Victorian election disinformation), not news reports. Fewer items than other sources.

## 5. Wikipedia "In the news" (licence qualifies, format does not)

- **Route:** no RSS/Atom. The Wikimedia REST feed `https://en.wikipedia.org/api/rest_v1/feed/featured/2026/11/30` returns JSON with a `news` array. Fetched 2026-11-30: HTTP 200, **4 news blurbs** (for example, one sentence on the New Zealand general election result). Each blurb is one sentence of HTML with links to Wikipedia articles.
- **Licence:** Creative Commons Attribution-ShareAlike 4.0 (CC BY-SA 4.0), https://creativecommons.org/licenses/by-sa/4.0/
- **Wording.** Wikimedia Foundation Terms of Use (https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use): contributors "agree to license it under: Creative Commons Attribution-ShareAlike 4.0 International License ('CC BY-SA 4.0'), and GNU Free Documentation License ... Reusers may comply with either license or both." and "Please note that these licenses do allow commercial uses of your contributions". CC BY-SA 4.0 deed: "Adapt — remix, transform, and build upon the material for any purpose, even commercially."
- **Attribution required** (Terms of Use): hyperlink or URL to the article, or to a stable online copy that credits the authors, or a list of all authors.
- **Share-alike: yes.** CC BY-SA 4.0 deed: "ShareAlike — If you remix, transform, or build upon the material, you must distribute your contributions under the same license as the original." **What it would mean for us:** the translated and glossed text shown to readers would have to be offered under CC BY-SA 4.0 as well, and we could not add terms that restrict it ("No additional restrictions"). That is manageable (a licence line in the item footer) but it means readers could copy and reshare those translations freely, and it is the only candidate with this duty.
- **Text:** one-sentence blurbs, no body. Four a day. Not enough text to learn from, and an adapter for a JSON API is needed.
- **Doubts:** the blurbs are Wikipedia editors' own sentences, but the news stories they summarise belong to other publishers; the licence covers the Wikipedia text only. I would not launch with this.

---

## Wikinews: closed, with no current news

You asked specifically about Wikinews. Findings, all fetched 2026-11-30:

- **`Special:NewsFeed` is dead.** `https://en.wikinews.org/w/index.php?title=Special:NewsFeed&feed=atom` and `https://en.wikinews.org/wiki/Special:NewsFeed?feed=atom` both return HTTP 404.
- **Wikinews has been read-only since 2026-05-04.** The newest article in `Category:Published` is "Wikimedia Foundation closes Wikinews after 21 years", dated 2026-05-03; the one before it is dated 2026-04-24. Source: https://en.wikinews.org/wiki/Wikinews:Closure_of_Wikinews: "March 30, 2026: The Board of Trustees made their final decision to close Wikinews. All Wikinews language editions will be read-only from May 4, 2026." The same page says "The future of Wikinews is unclear as of May 2026." The article of 2026-05-03 quotes the Foundation giving reasons including "long-term sustainability, levels of community activity".
- **Routes that still respond, and what they return today:**
  - MediaWiki API: `https://en.wikinews.org/w/api.php?action=query&list=categorymembers&cmtitle=Category:Published&cmsort=timestamp&cmdir=desc&cmprop=title%7Ctimestamp&format=json&cmlimit=5` returns JSON with the five newest published articles, newest 2026-05-03. Article text is available through `action=query&prop=extracts`. Not RSS or Atom.
  - Atom recent changes: `https://en.wikinews.org/w/api.php?action=feedrecentchanges&feedformat=atom&namespace=0&limit=5` returns valid Atom with **0 entries** (no article edits since the close). Without `namespace=0` it returns entries, but only user-page and log activity.
- **Licence (for the record):** https://en.wikinews.org/wiki/Wikinews:Copyright: "All material published on Wikinews after December 16, 2024 is licensed under the terms of the Creative Commons Attribution 4.0 License. Material published prior December 16, 2024 but after September 25, 2005 is licensed under the terms of the Creative Commons Attribution 2.5 License. This work may be attributed to 'Wikinews'."
- **What an adapter would need, if you wanted the archive anyway** (not built): a function that calls the API category listing, fetches `extracts` (plain text) per title, and maps each page to `{ url: https://en.wikinews.org/wiki/<title>, headline, body, publishedAt }`. It would only ever return the same frozen set of articles from before May 2026, so it cannot supply "current news". **Recommendation: do not use Wikinews.**

---

## Considered and rejected

| Source | Reason | Evidence (fetched 2026-11-30) |
|---|---|---|
| **English Wikinews** | Closed; no news after 2026-05-03; dead feed. | See the Wikinews section above. |
| **The Conversation** (`https://theconversation.com/uk/articles.atom`, working feed, 50 items) | Licence is **No Derivatives**: edits and translations are not allowed without each author's approval. | Republishing guidelines (https://theconversation.com/republishing-guidelines): "We publish under a Creative Commons — Attribution/No derivatives licence." "You can't edit our material, except to reflect relative changes in time, location and editorial style. If you do wish to make material edits, you will need to run them by the author for approval prior to publication." "Translations: are technically a derivative under our Creative Commons licence and so require author approval." |
| **RNZ** (`https://www.rnz.co.nz/rss/national.xml`, working feed, 37 items) | All rights reserved; a Creative Commons licence applies only to programme schedules. Also bars AI use. | https://www.rnz.co.nz/about/legal: "Unless otherwise stated the content may not be copied or used on other internet sites, apps, publications ... without the express permission of Radio New Zealand in writing. The content may not be crawled, scraped, data mined, or otherwise used ... for the training, development, enhancement or operation of large language models or other artificial intelligence models, without the express permission of Radio New Zealand in writing." The CCANZ BY-ND licence named there is for "programme schedules". |
| **ProPublica** (`https://feeds.propublica.org/propublica/main`, working feed) | Non-commercial and no-derivatives. | https://www.propublica.org/steal-our-stories/ says articles can be republished "under a Creative Commons license"; the licence link on an article page and in the feed is https://creativecommons.org/licenses/by-nc-nd/3.0/ (BY-NC-ND 3.0). |
| **Democracy Now!** (`https://www.democracynow.org/democracynow.rss`, working feed, 34 items) | Non-commercial and no-derivatives. | The feed's own licence element is `http://creativecommons.org/licenses/by-nc-nd/3.0/us/`. |
| **NASA** (`https://www.nasa.gov/feed/`, working feed, 10 items) | No licence that explicitly allows modification. NASA's guidelines are about images and media, say content is "generally not subject to copyright in the United States" and carve out third-party material. A "not copyrighted" statement is not the explicit permission you asked for, and the feed mixes in third-party items. | https://www.nasa.gov/nasa-brand-center/images-and-media/ : "NASA content ... generally are not subject to copyright in the United States." "NASA occasionally uses copyright-protected material of third parties with permission on its website." Reopen if you accept US public domain as enough. |
| **United Nations News** (`https://news.un.org/feed/subscribe/en/news/all/rss.xml`, working feed, 30 items) | All rights reserved; no permission to adapt. | https://www.un.org/en/about-us/copyright: "Copyright © United Nations All rights reserved. None of the materials provided on this web site may be used, reproduced or transmitted ... without permission in writing from the publisher. News-related material can be used as long as the appropriate credit is given and the United Nations is advised." That allows use with credit but says nothing about modification. |
| **European Parliament "Top stories"** (`https://www.europarl.europa.eu/rss/doc/top-stories/en.xml`) | Not current: newest item in the feed is dated 2023-11-08. I did not check its licence. | Feed fetched, 10 items, dates 2023-07-20 to 2023-11-08. |

### Not checked to a conclusion (not proposed)

- **Canada News Centre** (`https://api.io.canada.ca/io-server/gc/news/en/v2?...&format=atom`): the Atom feed returns 20 current entries, but canada.ca's terms-of-use page timed out from here twice, so I could not read its licence. Not proposed.
- **Mongabay, SciDev.Net, Scottish and Welsh governments, Beehive (NZ):** feed or terms pages were unreachable from here, returned a bot-check page, or returned 404; not checked further.

## Decisions for you

1. Which of sources 1 to 4 to approve (all four have a working feed today; none has share-alike). Source 5 needs an adapter and a share-alike duty, and I do not recommend it.
2. Whether summary-only feeds (GOV.UK, European Commission) are acceptable, or whether to build a small adapter to fetch full text from their JSON APIs (not built).
3. Whether to accept that "current news" at launch means official announcements and feature journalism, because open-licence general-news sources do not exist in the set I could verify.
4. Whether to message Global Voices before using their text, given their AI policy and their request to be told.

When you decide, the matching `Source` entries get added to `src/feeds/sources.ts` with `approved: true` (they are not added now). Proposed values are the feed addresses, licence names and attribution wording above.
