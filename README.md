# Origin

One question a day about where everyday words and things come from. Pick one of four answers, see whether you got it, and share a spoiler-free line. Past questions live in the archives, with a search that forgives typos.

Live at **https://origin.jonstuebe.com**.

- One fact per day, the same for everyone, chosen by the reader's **local** date. No. 1 was November 5, 2026.
- A small Cloudflare Worker serves facts one at a time and refuses any edition whose date hasn't started somewhere on Earth, so future facts can't be read from the page or the API (see [ADR 0001](docs/adr/0001-facts-served-by-worker.md)).
- The client is a [Foldkit](https://foldkit.dev) app (Effect + The Elm Architecture). Guesses and streaks live in `localStorage` under `origin:v1`; progress saved before guessing existed still decodes (see [ADR 0002](docs/adr/0002-guesses-replace-reveal-and-verdict.md)).
- Installable PWA. API responses are cached network-first, so anything already read stays readable offline.
- Through December, Origin pages show a note linking to the Advent calendar at `/advent`.
- After a deploy, open pages show a toast (“A new version of Origin is ready. Reload · Later”). The new version only takes over when the reader taps Reload, so a page never reloads on its own (`src/serviceWorker.ts`).

## Develop

```sh
npm install
npm run dev          # Vite dev server, with the Worker API running in workerd
npm run build        # typecheck + build into dist/client (site) and dist/origin (Worker)
npm run preview      # serve the production build, Worker and service worker included
```

## Check

```sh
npm test             # Vitest: Worker date gate and choices check, streaks/storage, Foldkit story + scene tests
npm run lint         # oxlint with the Foldkit and Effect rule sets
npm run format       # oxfmt
```

## Deploy

Cloudflare Workers Builds deploys `main` automatically. Connect the repo in the Cloudflare dashboard (Workers & Pages → Create → Import a repository) with:

| Setting        | Value                 |
| -------------- | --------------------- |
| Build command  | `npm run build`       |
| Deploy command | `npx wrangler deploy` |
| Root directory | `/`                   |

`wrangler.jsonc` names the Worker `origin` and attaches the custom domain `origin.jonstuebe.com` (the `jonstuebe.com` zone must be on the same Cloudflare account). Node comes from `.node-version`. To deploy by hand instead: `npm run deploy`.

## API

| Route                      | Returns                                                                             |
| -------------------------- | ----------------------------------------------------------------------------------- |
| `GET /api/fact/:number`    | `{ number, date, question, options, answer, headline, body }`                       |
| `GET /api/archive/:number` | `{ entries: [{ number, date, question }] }` for every earlier edition, newest first |

`options` is the four choices in display order (A to D) and `answer` is the index of the right one (0 to 3). The client keeps the answer out of the page until the reader guesses.

Both 404 when `:number`'s date hasn't begun in any time zone (UTC+14 is first), before launch, or, for facts, after the list runs out. Readers then see "Back tomorrow"; facts never loop.

## Adding facts

Facts live in `worker/facts.json`, in publishing order: entry _n_ is edition No. _n_, published on launch date + _n_ − 1. Their multiple choices live in `worker/choices.json`, aligned by position: entry _n_ belongs to fact _n_. Neither ships in the client bundle. Append a new entry to **both** files and push to `main`. Every build warns when fewer than 14 facts are left after today, and **fails** when `choices.json` has fewer entries than `facts.json` or an entry is malformed.

Each fact has:

- `question`: the hook, phrased as a question the reader can guess at.
- `headline`: a one-line answer shown in italics after the reveal.
- `body`: two to four sentences of explanation. Use curly quotes and apostrophes (’ “ ”).

Each choices entry has:

- `options`: exactly four non-empty strings, shown as A to D. One is true; the other three should be plausible.
- `answer`: the index (0 to 3) of the true option.

Never reorder or edit published entries in either file: numbers, dates and readers' saved guesses are tied to position.

## Christmas Origin (Advent)

A felt Advent calendar at **/advent**: one pocket a day from December 1 to 24, 2026. Readers pick one of four answers, then read the story behind the tradition. It lives in the same site and PWA as the daily fact (see [ADR 0003](docs/adr/0003-seasonal-sections-in-the-same-site.md)).

- Content lives in `worker/advent-2026.json`, server only, one entry per day: `{ day, category, question, options: [4], answer, story: [paragraphs] }`. `answer` is the index of the right option. Use curly quotes and apostrophes, as in `facts.json`.
- Pockets open by the reader’s local date: in December, days 1 to the date (up to 24); in January, all 24; otherwise none. The Worker gate is the real protection: a pocket is served only once its December date has begun somewhere on Earth (UTC+14 first), the same rule as daily facts.
- Guesses are final and saved in `localStorage` under `origin:advent:2026`, apart from the daily fact’s `origin:v1`.
- Pages: `/advent` (today’s pocket, or the newest open one), `/advent/:day`, `/advent/archive`.
- The client is a Foldkit Submodel in `src/advent/`; its styles are in `src/advent.css`, all scoped under `.advent`, light-only by design. Fonts are Baloo 2 and Caveat from `@fontsource-variable`, precached for offline use.

| Route                  | Returns                                                                                        |
| ---------------------- | ---------------------------------------------------------------------------------------------- |
| `GET /api/advent/:day` | `{ year, day, date, category, question, options, answer, story }`; 404 until the day has begun |
| `GET /api/advent`      | `{ year, entries: [{ day, category, question }] }` for every pocket that has opened            |

## Structure

```
shared/edition.ts    launch date, edition number <-> date
shared/advent.ts     Advent year, pockets open on a date
worker/
  index.ts           the fact routes; hands /api/advent to advent.ts
  dateGate.ts        "has this date begun anywhere?" (UTC+14)
  facts.ts           publish gate, archive listing
  facts.json         every fact (server only)
  choices.json       four options + answer per fact, same order (server only)
  advent.ts          the Advent routes and gate
  advent-2026.json   every Advent pocket (server only)
src/                 Foldkit app
  advent/            Christmas Origin Submodel (model, update, view, commands, tests)
  advent.css         felt styles, scoped under .advent
  entry.ts           boots the runtime, fonts, service worker
  main.ts            Flags (clock + saved progress) and init
  model.ts           Model schema
  message.ts         Messages
  update.ts          update + route loading
  command.ts         fetch, save, share, navigation Commands
  subscription.ts    one-second clock tick (countdown + midnight rollover), update detection
  serviceWorker.ts   registers the service worker; activates a waiting update on Reload
  view.ts            pages: today, past edition, archives
  domain.ts          Fact/Archive/Progress schemas, saved-progress migration, streak and tallies
  search.ts          typo-tolerant archive search by question, number and date
  season.ts          December Advent note
  route.ts           /, /archive, /no/:number
  *.test.ts          story (update) and scene (view) tests
tests/*.test.ts      Worker tests (facts and Advent gates)
scripts/make-icons.mjs  renders public/icons from public/favicon.svg (needs Playwright)
```
