# Guesses replace reveal and verdict, and old saved progress maps in

Origin used to ask readers to "Reveal the answer" and then say whether they already knew it. It now shows four options; tapping one records the guess and shows the answer. The guess is final and is the reader's verdict.

Readers already have progress saved in `localStorage` under `origin:v1` as `{ days: { "<n>": { isRevealed, maybeVerdict } } }`. Bumping the key would wipe their streaks, so the key stays and the decoder accepts both shapes, day by day.

## Decision

- A day is a tagged union, `Untouched | Guessed { choice, answer } | LegacyRevealed`, not booleans.
- `Guessed` stores the answer index alongside the choice, so "right" and "missed" can be tallied for every edition without fetching each fact again.
- An old day with `isRevealed: true` or any verdict decodes to `LegacyRevealed`; anything else decodes to `Untouched`. Days are always written back in the new shape, so a reader's data migrates on their next guess.
- `LegacyRevealed` counts toward the streak like a guess, and the edition shows its answer without a guess. It counts toward neither "right" nor "missed".

## Consequences

- The old "I knew it" / "New to me" verdicts are dropped on the first save after the update; nothing reads them any more.
- A past edition that only carried a verdict (never revealed) now counts toward the streak. Past editions showed their answer straight away, so the reader had seen it.
- Facts gain `options` and `answer` from `worker/choices.json`, aligned by position with `facts.json`. The build fails if any fact lacks a well-formed entry.
