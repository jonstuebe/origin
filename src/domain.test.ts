import { Option, Schema } from 'effect'
import { describe, expect, test } from 'vitest'

import { clockReadingAt } from './clock'
import {
  DayProgress,
  type Progress,
  ProgressJsonString,
  countGuesses,
  emptyProgress,
  recordGuess,
  streak,
} from './domain'
import { countdown, longDate, shortDate } from './format'
import { adventNote } from './season'

const guessed = (...numbers: ReadonlyArray<number>): Progress => ({
  days: Object.fromEntries(
    numbers.map(number => [
      String(number),
      DayProgress.Guessed({ choice: 0, answer: 0 }),
    ]),
  ),
})

describe('streak', () => {
  test('counts back from today once today is guessed', () => {
    expect(streak(guessed(3, 4, 5), 5)).toBe(3)
  })

  test('counts back from yesterday while today is unguessed', () => {
    expect(streak(guessed(3, 4), 5)).toBe(2)
  })

  test('breaks at a missed day', () => {
    expect(streak(guessed(1, 2, 4, 5), 5)).toBe(2)
    expect(streak(guessed(1, 2), 5)).toBe(0)
  })

  test('is zero with no progress, including on launch day', () => {
    expect(streak(emptyProgress, 1)).toBe(0)
    expect(streak(emptyProgress, 10)).toBe(0)
  })

  test('counts legacy reveals alongside guesses', () => {
    const progress: Progress = {
      days: {
        '3': DayProgress.LegacyRevealed(),
        '4': DayProgress.LegacyRevealed(),
        '5': DayProgress.Guessed({ choice: 2, answer: 1 }),
      },
    }
    expect(streak(progress, 5)).toBe(3)
  })
})

test('countGuesses tallies right and missed guesses, ignoring legacy reveals', () => {
  const progress: Progress = {
    days: {
      '1': DayProgress.Guessed({ choice: 1, answer: 1 }),
      '2': DayProgress.Guessed({ choice: 0, answer: 3 }),
      '3': DayProgress.Guessed({ choice: 2, answer: 0 }),
      '4': DayProgress.LegacyRevealed(),
    },
  }
  expect(countGuesses(progress, 'Right')).toBe(1)
  expect(countGuesses(progress, 'Missed')).toBe(2)
})

describe('recordGuess', () => {
  test('records a first guess', () => {
    expect(recordGuess(2, 3, 1)(emptyProgress)).toEqual(
      Option.some({
        days: { '2': DayProgress.Guessed({ choice: 3, answer: 1 }) },
      }),
    )
  })

  test('refuses a second guess and a legacy reveal', () => {
    expect(
      Option.isNone(
        recordGuess(
          2,
          0,
          1,
        )({ days: { '2': DayProgress.Guessed({ choice: 3, answer: 1 }) } }),
      ),
    ).toBe(true)
    expect(
      Option.isNone(
        recordGuess(2, 0, 1)({ days: { '2': DayProgress.LegacyRevealed() } }),
      ),
    ).toBe(true)
  })
})

describe('saved progress', () => {
  test('survives a round trip through storage', () => {
    const progress: Progress = {
      days: {
        '7': DayProgress.Guessed({ choice: 2, answer: 1 }),
        '8': DayProgress.LegacyRevealed(),
      },
    }
    const json = Schema.encodeSync(ProgressJsonString)(progress)
    expect(json).not.toContain('_id')
    expect(Schema.decodeSync(ProgressJsonString)(json)).toEqual(progress)
  })

  test('decodes progress saved before guessing, and re-saves it in the new format', () => {
    const legacyJson = JSON.stringify({
      days: {
        '1': {
          isRevealed: true,
          maybeVerdict: { _tag: 'Some', value: 'Knew' },
        },
        '2': { isRevealed: true, maybeVerdict: { _tag: 'None' } },
        '3': {
          isRevealed: false,
          maybeVerdict: { _tag: 'Some', value: 'New' },
        },
        '4': { isRevealed: false, maybeVerdict: { _tag: 'None' } },
      },
    })
    const progress = Schema.decodeSync(ProgressJsonString)(legacyJson)
    expect(progress).toEqual({
      days: {
        '1': DayProgress.LegacyRevealed(),
        '2': DayProgress.LegacyRevealed(),
        '3': DayProgress.LegacyRevealed(),
        '4': DayProgress.Untouched(),
      },
    })
    expect(JSON.parse(Schema.encodeSync(ProgressJsonString)(progress))).toEqual(
      {
        days: {
          '1': { _tag: 'LegacyRevealed' },
          '2': { _tag: 'LegacyRevealed' },
          '3': { _tag: 'LegacyRevealed' },
          '4': { _tag: 'Untouched' },
        },
      },
    )
  })

  test('decodes a mix of old and new days', () => {
    const json = JSON.stringify({
      days: {
        '1': { isRevealed: true, maybeVerdict: { _tag: 'None' } },
        '2': { _tag: 'Guessed', choice: 0, answer: 0 },
      },
    })
    const progress = Schema.decodeSync(ProgressJsonString)(json)
    expect(streak(progress, 2)).toBe(2)
  })
})

describe('adventNote', () => {
  test('names today’s pocket through Christmas Eve', () => {
    expect(adventNote({ year: 2026, month: 12, day: 1 })).toEqual(
      Option.some('The Advent calendar is open. Pocket 1 is waiting.'),
    )
    expect(adventNote({ year: 2027, month: 12, day: 24 })).toEqual(
      Option.some('The Advent calendar is open. Pocket 24 is waiting.'),
    )
  })

  test('says every pocket is open from Christmas to New Year’s Eve', () => {
    expect(adventNote({ year: 2026, month: 12, day: 25 })).toEqual(
      Option.some('All 24 Advent pockets are open.'),
    )
    expect(adventNote({ year: 2026, month: 12, day: 31 })).toEqual(
      Option.some('All 24 Advent pockets are open.'),
    )
  })

  test('is absent outside December', () => {
    expect(adventNote({ year: 2026, month: 11, day: 30 })).toEqual(
      Option.none(),
    )
    expect(adventNote({ year: 2027, month: 1, day: 1 })).toEqual(Option.none())
  })
})

test('clockReadingAt reads the local date and time to midnight', () => {
  const reading = clockReadingAt(new Date(2026, 10, 6, 23, 59, 30).getTime())
  expect(reading.today).toEqual({ year: 2026, month: 11, day: 6 })
  expect(reading.secondsUntilMidnight).toBe(30)
})

test('formatting helpers', () => {
  expect(longDate('2026-11-06')).toBe('November 6')
  expect(shortDate('2027-01-15')).toBe('Jan 15')
  expect(countdown(3 * 3600 + 4 * 60 + 9)).toBe('03:04:09')
})
