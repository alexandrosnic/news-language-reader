# Frequency word lists

Files: `de.txt`, `es.txt`, `fr.txt`, `it.txt`, `el.txt`. One word per line, most common first (rank 1 = line 1), top 50,000 words per language, occurrence counts stripped.

## Source

- Project: FrequencyWords by Hermit Dave, https://github.com/hermitdave/FrequencyWords
- Files used: `content/2018/{lang}/{lang}_50k.txt` (e.g. https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/de/de_50k.txt)
- Derived from the OpenSubtitles 2018 corpus (http://opus.nlpl.eu/OpenSubtitles2018.php).
- Downloaded: 2026-11-30.

## Licence

The project README states: "MIT License for code. CC-by-sa-4.0 for content." The word lists are content, so they are licensed under
Creative Commons Attribution-ShareAlike 4.0 International (https://creativecommons.org/licenses/by-sa/4.0/). Redistribution is permitted
provided we give attribution, indicate changes and share the files under the same licence.

- Attribution: (c) Hermit Dave, FrequencyWords, CC BY-SA 4.0.
- Changes: the occurrence count was removed from each line; only the word column is kept. Order is unchanged.
- Share-alike: these files remain CC BY-SA 4.0 whatever the licence of the rest of this repository.

The repository's code licence (MIT, Copyright (c) 2016 Hermit Dave) covers only the generator code, which is not vendored here.
