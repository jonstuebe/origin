# Seasonal sections live in the same site

Christmas Origin, a December Advent calendar, could have shipped as its own site or Worker. It lives inside Origin instead, at `/advent`, served by the same Worker and installed as part of the same PWA.

- **One deploy, one domain, one install.** Readers who added Origin to their home screen get Advent without installing anything, and it works offline the same way.
- **Same gate.** Advent content sits in the Worker (`worker/advent-2026.json`) and is served only once its December date has begun somewhere on Earth, the rule ADR 0001 set for facts. Both use `worker/dateGate.ts`.
- **Kept apart in the code.** Advent is a Foldkit Submodel in `src/advent/` with one field, one Message and three routes in the root app. Its styles are scoped under `.advent` in `src/advent.css`, and its guesses use their own storage key (`origin:advent:2026`), so the daily fact’s look, data and streaks are untouched.

## Consequences

- Advent’s fonts and CSS ship with the main bundle and are precached, adding about 110 kB of fonts to the first install.
- A later season can follow the same shape: a content file and routes module in `worker/`, a Submodel in `src/<season>/`, scoped CSS and its own storage key.
- The content file is per year. A new December needs a new file and an updated `ADVENT_YEAR` in `shared/advent.ts`; readers’ old guesses stay under the old key.
