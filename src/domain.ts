import {
  Array,
  Option,
  Record,
  Schema,
  SchemaTransformation,
  pipe,
} from 'effect'
import { AsyncData } from 'foldkit'
import { defineTaggedUnion } from 'foldkit/schema'

/** One day's question and its answer, as the Worker serves it. */
export const Fact = Schema.Struct({
  number: Schema.Number,
  date: Schema.String,
  question: Schema.String,
  options: Schema.Array(Schema.String),
  answer: Schema.Number,
  headline: Schema.String,
  body: Schema.String,
})
export type Fact = typeof Fact.Type

/** A past edition's question in the archives. */
export const ArchiveEntry = Schema.Struct({
  number: Schema.Number,
  date: Schema.String,
  question: Schema.String,
})
export type ArchiveEntry = typeof ArchiveEntry.Type

/** Every edition before `number`, newest first. */
export const Archive = Schema.Struct({
  number: Schema.Number,
  entries: Schema.Array(ArchiveEntry),
})
export type Archive = typeof Archive.Type

/** Why a fact or the archives couldn't be loaded. */
export const FetchError = defineTaggedUnion({
  NotPublished: {},
  Unreachable: {},
})
export type FetchError = typeof FetchError.Type

export const FactAsyncData = AsyncData.Schema(Fact, FetchError)
export const ArchiveAsyncData = AsyncData.Schema(Archive, FetchError)
export type FactState = typeof FactAsyncData.schema.Type
export type ArchiveState = typeof ArchiveAsyncData.schema.Type

/** A verdict from before guessing existed: "Did you already know this?". Only read from old saved progress. */
const LegacyVerdict = Schema.Literals(['Knew', 'New'])

/** What the reader has done with one edition. */
export const DayProgress = defineTaggedUnion({
  Untouched: {},
  Guessed: { choice: Schema.Number, answer: Schema.Number },
  LegacyRevealed: {},
})
export type DayProgress = typeof DayProgress.Type

/** Every edition the reader has touched, keyed by edition number. */
export const Progress = Schema.Struct({
  days: Schema.Record(Schema.String, DayProgress),
})
export type Progress = typeof Progress.Type

/** A day as saved before guessing replaced reveal and verdict. */
const LegacyDay = Schema.Struct({
  isRevealed: Schema.Boolean,
  maybeVerdict: Schema.Option(LegacyVerdict),
})
type LegacyDay = typeof LegacyDay.Type

const isLegacyDay = Schema.is(LegacyDay)

const fromLegacyDay = (day: LegacyDay): DayProgress =>
  day.isRevealed || Option.isSome(day.maybeVerdict)
    ? DayProgress.LegacyRevealed()
    : DayProgress.Untouched()

/** A saved day in either format. Old entries decode to `LegacyRevealed` or `Untouched`; days are always saved in the new format. */
const StoredDay = Schema.Union([DayProgress, LegacyDay]).pipe(
  Schema.decodeTo(
    DayProgress,
    SchemaTransformation.transform<DayProgress, DayProgress | LegacyDay>({
      decode: stored => (isLegacyDay(stored) ? fromLegacyDay(stored) : stored),
      encode: day => day,
    }),
  ),
)

const StoredProgress = Schema.Struct({
  days: Schema.Record(Schema.String, StoredDay),
})

export const ProgressJsonString = Schema.fromJsonString(
  Schema.toCodecJson(StoredProgress),
)

/** Whether a newer version of the site is waiting to take over. */
export const AppUpdate = defineTaggedUnion({
  Current: {},
  Available: {},
  Dismissed: {},
  Applying: {},
})
export type AppUpdate = typeof AppUpdate.Type

export const emptyProgress: Progress = { days: {} }

/** The reader's progress on one edition, untouched when there is none. */
export const dayProgress = (progress: Progress, number: number): DayProgress =>
  Option.getOrElse(Record.get(progress.days, String(number)), () =>
    DayProgress.Untouched(),
  )

/** Records a guess on an edition the reader hasn't played. A guess is final, and legacy reveals stay as they are. */
export const recordGuess =
  (number: number, choice: number, answer: number) =>
  (progress: Progress): Option.Option<Progress> =>
    DayProgress.guards.Untouched(dayProgress(progress, number))
      ? Option.some({
          days: Record.set(
            progress.days,
            String(number),
            DayProgress.Guessed({ choice, answer }),
          ),
        })
      : Option.none()

/** True once the reader has seen the answer to an edition, by guessing or by an old reveal. */
export const isPlayed = (day: DayProgress): boolean =>
  !DayProgress.guards.Untouched(day)

/** Consecutive played days ending today, or ending yesterday while today is still unplayed. */
export const streak = (progress: Progress, todayNumber: number): number => {
  const isPlayedDay = (number: number): boolean =>
    isPlayed(dayProgress(progress, number))
  const start = isPlayedDay(todayNumber) ? todayNumber : todayNumber - 1
  return pipe(
    Array.range(1, Math.max(1, start)),
    Array.reverse,
    Array.takeWhile(isPlayedDay),
    Array.length,
  )
}

/** Whether a guess matched the answer. */
export const GuessOutcome = Schema.Literals(['Right', 'Missed'])
export type GuessOutcome = typeof GuessOutcome.Type

export const guessOutcome = (choice: number, answer: number): GuessOutcome =>
  choice === answer ? 'Right' : 'Missed'

/** How many editions the reader guessed with this outcome. Legacy reveals count toward neither. */
export const countGuesses = (
  progress: Progress,
  outcome: GuessOutcome,
): number =>
  pipe(
    Record.values(progress.days),
    Array.filter(day =>
      DayProgress.match(day, {
        Untouched: () => false,
        LegacyRevealed: () => false,
        Guessed: ({ choice, answer }) =>
          guessOutcome(choice, answer) === outcome,
      }),
    ),
    Array.length,
  )
