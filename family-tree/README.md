# Family tree

An interactive family tree: a fan chart for up to 12 generations, a profile for every person with
facts, stories, sources and notes, scanned records with transcriptions and translations, a timeline,
a map, and GEDCOM in and out. It can open with the family's story, to watch or to read. React and
TypeScript, no server.

This folder holds the app only. No family's data belongs in this repository, which may be public:
`.gitignore` leaves out `.ged` files, zip files and anything in `private/`.

## Two ways to run it

One code base makes two builds to work in, and a third that only shows a tree. Everything works the same in both except where things are kept and
how Claude is reached.

| | Private Claude artifact | Your own copy |
|---|---|---|
| Build | `npm run build:page` → `dist-page/` | `npm run build` → `dist/` |
| Tree and scans are kept in | the artifact's own database and file storage | this browser, on this device only (IndexedDB) |
| Who can change the tree | its owner; anyone they share it with can only look | whoever uses that browser |
| Reading records and writing stories | the viewer's own Claude account, after they allow it | an Anthropic API key you enter, billed to you |
| Reading clear print without Claude | – | on the device, English and German |
| Saving a GEDCOM file | inside a small zip | directly |

Your own copy keeps everything in one browser, so save a backup now and then (More > Back up or
export). Safari can clear a site's storage after about a week without a visit unless the site is on
the Home Screen.

### Run your own copy

Needs Node 22.12 or later.

```sh
npm ci
npm run dev        # http://localhost:5173, for working on it
npm run build      # dist/, which any static web server can serve
npm run preview    # serves dist/ on this computer
```

Open it through a web server, since browsers block parts of it when `index.html` is opened as a file.

### A site that only shows a tree

`npm run build:view` makes `dist-view/`. It reads `tree/tree.json` next to it, `{ "tree": {...},
"files": { "<key>": "<name in tree/files/>" } }`, and has no way to change anything. It doesn't check
who is looking, so put it behind a login before adding a tree, and keep the tree out of this
repository. `_headers` asks search engines to stay away, on hosts that read that file.

**Don't host it under the same address as the workout logger in this repository.** That app's service
worker (`../sw.js`) answers every page under its address with its own `index.html`, and saves the last
page visited in its place. Give this app its own site.

## Getting records in

Drop files anywhere on the page, or use Add.

- **GEDCOM** (`.ged`, 5.5, 5.5.1 or 7.0, or a zip with its pictures). Import matches people who are
  already in the tree and shows what it will join before it changes anything. Lines the app has no
  field for are kept and written back on export.
- **Scans and photos** (JPEG, PNG, WebP, GIF, PDF, TIFF, and HEIC where the browser can open it). Each
  becomes a document. One whose file name mentions someone in the tree is linked to that person, and
  pictures that an imported GEDCOM only names find their record by file name when you add them later.
- **A backup** made by the app: a zip with `tree.json`, `family-tree.ged` and a `scans` folder.

## How records are read

"Read with Claude" sends the picture of the page and general instructions. The answer is a
transcription, an English translation and a list of facts the record states, each with the words that
say so. Uncertain words are marked `[?]` and unreadable ones `[illegible]`. Nothing reaches a profile
until someone accepts it, and each accepted fact cites the document and its words.

| Button | What is sent |
|---|---|
| Read with Claude | the page as a picture, with no names from the tree |
| Translate and find facts | the text on that page |
| Write this up with Claude | that person's facts, relatives' names, stories and notes |
| Read printed text offline | nothing |

Old handwriting is hard and transcriptions can be wrong, so check names and dates against the scan.
Offline reading suits clear print and can't read handwriting.

With an API key, requests go straight from the browser to `api.anthropic.com`. The model and its
settings are in `src/ai/claude.ts`. That model needs an account with 30-day data retention, and the
request allows a fallback to another model if a safety check stops it. The key is kept in this browser
only if you tick the box, where anyone using the same browser profile could read it, so give it a
spending limit.

## The family's story

A tree can hold one long story, told in chapters of illustrated scenes, maps and close-ups of the
family's own scans. Somebody who opens the plain address meets it first, and can watch it, read it or
skip to the tree. Once they have finished or skipped it, that browser opens on the tree, and the story
stays under More.

The app doesn't write the story, it only tells it. `src/sample/saga.ts` is a short one to copy from, and
open the sample family to see it play. Put yours in the `sagas` table of a `tree.json`, or in the
artifact's database:

- A **chapter** has a title, the line it follows (0 to 3, for its color), a road to draw on the map, and
  its scenes.
- A **scene** names a picture from `src/story/art/scenes.ts`, or `map`, with a time and a place.
- A **beat** is the few sentences on screen at one time. `*Stars*` make italics. `scan` shows part of a
  document, and `show` asks something of the picture, such as the finished chart.
- `records`, `history` and `imagined` fill the panel behind "What's true here?": what the chapter rests
  on, which history was looked up and where, and what the teller made up. Fill in all three.

If there is more than one story, the newest is told. Without one, the app opens on the tree.

## How the data is structured

`src/model/types.ts` describes it. A tree is ten flat tables keyed by id:

| Table | Holds |
|---|---|
| `meta` | the title, and the person the tree starts from |
| `people` | names, life events, notes, portrait |
| `families` | partners, children, and events such as a marriage |
| `places` | the name as the record gives it, and where that is |
| `docs` | scans, photos, books, websites, interviews, and what was found in them |
| `texts` | the words on each page, and their translation |
| `stories` | family stories, and who told them |
| `questions` | what still needs finding out |
| `narratives` | life stories, with a fingerprint of the facts they were written from |
| `sagas` | the whole family's story, in chapters |

Three rules hold throughout:

- **A fact points at its source.** Names, events and parent links can each cite documents, with the
  page and the exact words.
- **Doubt is recorded.** `unsure` can be set on a name, an event or a link to a parent. The chart draws
  such people dashed, labels say "maybe your grandfather", and life stories say what isn't confirmed.
- **Dates keep the precision they had.** "About 1842" and "before 3 May 1901" stay just that. Wording
  that can't be read as a date is kept as it is.

To fill a tree from another program, write GEDCOM. For everything the app can hold, write a
`tree.json` with the shape of `Tree` and open it from the start screen, or later under More > Back up or
export > Choose a backup, where it replaces the tree that is there.

## Finding your way around

| Folder | What it does |
|---|---|
| `src/model` | types, dates, names, relationships, checks for contradictions |
| `src/gedcom` | reading, writing and merging |
| `src/store` | saving, undo, and the two places a tree can be kept |
| `src/fan`, `src/map`, `src/views` | chart, map, people and timeline |
| `src/person`, `src/docs` | profiles, and documents with their viewer |
| `src/ai`, `src/files` | Claude, and opening, storing and backing up files |
| `src/narrative` | life stories from the facts alone, without Claude |
| `src/story` | the family's story: its player, its page to read, and the pictures, which are drawn in code |
| `src/sample` | an invented family, generated in the browser |

## Tests

```sh
npm test                                        # the logic
npm run build:page && npm run test:browser      # the artifact version, in a real browser
npm run build && npm run test:site              # your own copy, in a real browser
npm run build:view && npm run test:view         # the one that only shows a tree
```

The browser checks need Playwright and Chromium:
`npm install --no-save playwright && npx playwright install chromium`. They use invented families and
stand-ins for Claude, so they cost nothing and don't show how well Claude reads a record.

## Refreshing the map data

The place index and outlines in `public/data/` are committed. `scripts/build-places.mjs` and
`scripts/build-shapes.mjs` rebuild them, and each says at the top what it needs.

## Credits

- Places from [GeoNames](https://www.geonames.org/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/),
  cut down and rearranged for this app. US post office towns from the `zipcodes` package.
- Countries and lakes from [Natural Earth](https://www.naturalearthdata.com/). States and counties from the
  US Census Bureau. Both are public domain.
- Instrument Sans, Source Serif 4 and Pinyon Script are under the SIL Open Font License.
