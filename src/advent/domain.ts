import { Array, Option, Record, Schema, pipe } from 'effect'
import { AsyncData, Calendar } from 'foldkit'
import { defineTaggedUnion } from 'foldkit/schema'

import {
  ADVENT_YEAR,
  POCKET_COUNT,
  isPocketDay,
  openPocketCount,
} from '../../shared/advent'
import { FetchError } from '../domain'

/** One opened pocket, as the Worker serves it. */
export const AdventDay = Schema.Struct({
  year: Schema.Number,
  day: Schema.Number,
  date: Schema.String,
  category: Schema.String,
  question: Schema.String,
  options: Schema.Array(Schema.String),
  answer: Schema.Number,
  story: Schema.Array(Schema.String),
})
export type AdventDay = typeof AdventDay.Type

/** An opened pocket's question in the archive ledger. */
export const AdventEntry = Schema.Struct({
  day: Schema.Number,
  category: Schema.String,
  question: Schema.String,
})
export type AdventEntry = typeof AdventEntry.Type

/** Every pocket the Worker says has opened. */
export const AdventIndex = Schema.Struct({
  year: Schema.Number,
  entries: Schema.Array(AdventEntry),
})
export type AdventIndex = typeof AdventIndex.Type

export const DayAsyncData = AsyncData.Schema(AdventDay, FetchError)
export const IndexAsyncData = AsyncData.Schema(AdventIndex, FetchError)
export type DayState = typeof DayAsyncData.schema.Type
export type IndexState = typeof IndexAsyncData.schema.Type

/** The reader's guess for one pocket. A guess is final. */
export const DayGuess = defineTaggedUnion({
  Untouched: {},
  Guessed: { choice: Schema.Number, answer: Schema.Number },
})
export type DayGuess = typeof DayGuess.Type

/** Every guess the reader has made, keyed by December day. */
export const AdventProgress = Schema.Struct({
  guesses: Schema.Record(Schema.String, DayGuess),
})
export type AdventProgress = typeof AdventProgress.Type

export const AdventProgressJsonString = Schema.fromJsonString(
  Schema.toCodecJson(AdventProgress),
)

export const emptyAdventProgress: AdventProgress = { guesses: {} }

/** Which part of the calendar the route shows. */
export const Page = defineTaggedUnion({
  Calendar: {},
  Day: { day: Schema.Number },
  Archive: {},
})
export type Page = typeof Page.Type

/** The document title for a page. */
export const documentTitle = (page: Page): string =>
  Page.match(page, {
    Calendar: () => 'Christmas Origin',
    Day: ({ day }) => `Christmas Origin: December ${day}`,
    Archive: () => 'Christmas Origin',
  })

/** What the question patch shows for a calendar page. */
export const Selection = defineTaggedUnion({
  NoneOpen: {},
  Open: { day: Schema.Number },
  Shut: { day: Schema.Number },
  Missing: { day: Schema.Number },
})
export type Selection = typeof Selection.Type

/** A short note at the bottom of the screen. */
export const Toast = defineTaggedUnion({
  Hidden: {},
  LockedPocket: { day: Schema.Number, serial: Schema.Number },
})
export type Toast = typeof Toast.Type

export const LETTERS: ReadonlyArray<string> = ['A', 'B', 'C', 'D']

/** The reader's guess for a pocket, untouched when there is none. */
export const dayGuess = (progress: AdventProgress, day: number): DayGuess =>
  Option.getOrElse(Record.get(progress.guesses, String(day)), () =>
    DayGuess.Untouched(),
  )

/** Records a guess. */
export const withGuess = (
  progress: AdventProgress,
  day: number,
  guess: DayGuess,
): AdventProgress => ({
  guesses: Record.set(progress.guesses, String(day), guess),
})

const isRightGuess = (guess: DayGuess): boolean =>
  DayGuess.match(guess, {
    Untouched: () => false,
    Guessed: ({ choice, answer }) => choice === answer,
  })

/** How many pockets the reader has guessed, and how many of those were right. */
export const tally = (
  progress: AdventProgress,
): Readonly<{ guessed: number; right: number }> => {
  const guesses = pipe(
    Record.values(progress.guesses),
    Array.filter(DayGuess.guards.Guessed),
  )
  return {
    guessed: guesses.length,
    right: pipe(guesses, Array.filter(isRightGuess), Array.length),
  }
}

/** True when the reader guessed this pocket right. */
export const isRight = (progress: AdventProgress, day: number): boolean =>
  isRightGuess(dayGuess(progress, day))

/** How many pockets are open on the reader's local date. */
export const openCount = (today: Calendar.CalendarDate): number =>
  openPocketCount(today)

const isAdventDecember = (today: Calendar.CalendarDate): boolean =>
  today.year === ADVENT_YEAR && today.month === 12

/** Today's pocket, while December 1 to 24 lasts. */
export const maybeTodayPocket = (
  today: Calendar.CalendarDate,
): Option.Option<number> =>
  Option.liftPredicate(
    today.day,
    day => isAdventDecember(today) && day <= POCKET_COUNT,
  )

/** Nights left before Christmas Day, zero once December 25 arrives. */
export const sleepsToGo = (today: Calendar.CalendarDate): number =>
  isAdventDecember(today) && today.day < 25 ? 25 - today.day : 0

/** What the question patch shows for a page. Archive has no selection. */
export const selectionFor = (
  page: Page,
  today: Calendar.CalendarDate,
): Option.Option<Selection> => {
  const opened = openCount(today)
  return Page.match(page, {
    Calendar: () =>
      Option.some(
        opened > 0 ? Selection.Open({ day: opened }) : Selection.NoneOpen(),
      ),
    Day: ({ day }) =>
      Option.some(
        !isPocketDay(day)
          ? Selection.Missing({ day })
          : day <= opened
            ? Selection.Open({ day })
            : Selection.Shut({ day }),
      ),
    Archive: () => Option.none(),
  })
}

/** The open pocket a page shows, if it shows one. */
export const openDayFor = (
  page: Page,
  today: Calendar.CalendarDate,
): Option.Option<number> =>
  Option.flatMap(selectionFor(page, today), selection =>
    Selection.match(selection, {
      NoneOpen: () => Option.none(),
      Open: ({ day }) => Option.some(day),
      Shut: () => Option.none(),
      Missing: () => Option.none(),
    }),
  )

/** The toast for tapping a pocket that hasn't opened. */
export const lockedPocketText = (
  day: number,
  today: Calendar.CalendarDate,
): string => {
  if (!isAdventDecember(today)) {
    return `Pocket ${day} opens December ${day}.`
  }
  const wait = day - today.day
  return `Pocket ${day} opens December ${day}, in ${wait} ${wait === 1 ? 'day' : 'days'}.`
}
