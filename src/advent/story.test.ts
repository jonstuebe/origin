import { Effect, Option, Schema } from 'effect'
import { Command, given, message, model, story } from 'foldkit/story'
import { modifyFields } from 'foldkit/struct'
import { describe, expect, test } from 'vitest'

import { FetchError } from '../domain'
import { adventWith, day3, dec3 } from './advent.fixture'
import {
  FetchAdventDay,
  FetchAdventIndex,
  FocusQuestionTitle,
  SaveGuesses,
  ScrollToResult,
  WaitBeforeHidingToast,
  decodeSavedGuesses,
} from './command'
import {
  AdventProgressJsonString,
  DayGuess,
  Page,
  Selection,
  Toast,
  dayGuess,
  emptyAdventProgress,
  lockedPocketText,
  openCount,
  selectionFor,
  tally,
  withGuess,
} from './domain'
import { Message } from './message'
import { init, loadForPage, update } from './update'

const describeCommands = (
  commands: ReadonlyArray<{ name: string; args?: unknown }> = [],
) => commands.map(({ name, args }) => ({ name, args }))

const resolveGuessCommands = Command.resolveAll(
  [SaveGuesses, Message.CompletedSaveGuesses()],
  [FocusQuestionTitle, Message.CompletedFocusQuestionTitle()],
  [ScrollToResult, Message.CompletedScrollToResult()],
)

describe('guessing', () => {
  test('a right guess is saved with its answer and focuses the question', () => {
    story(
      update,
      given(adventWith()),
      message(Message.ClickedOption({ day: 3, choice: 3 })),
      model(model => {
        expect(dayGuess(model.progress, 3)).toEqual(
          DayGuess.Guessed({ choice: 3, answer: 3 }),
        )
        expect(tally(model.progress)).toEqual({ guessed: 1, right: 1 })
      }),
      Command.expectExact(SaveGuesses, FocusQuestionTitle, ScrollToResult),
      resolveGuessCommands,
    )
  })

  test('a wrong guess counts as guessed but not right', () => {
    story(
      update,
      given(adventWith()),
      message(Message.ClickedOption({ day: 3, choice: 0 })),
      model(model => {
        expect(dayGuess(model.progress, 3)).toEqual(
          DayGuess.Guessed({ choice: 0, answer: 3 }),
        )
        expect(tally(model.progress)).toEqual({ guessed: 1, right: 0 })
      }),
      resolveGuessCommands,
    )
  })

  test('a guess is final', () => {
    const guessed = withGuess(
      emptyAdventProgress,
      3,
      DayGuess.Guessed({ choice: 0, answer: 3 }),
    )
    story(
      update,
      given(adventWith(guessed)),
      message(Message.ClickedOption({ day: 3, choice: 3 })),
      model(model => {
        expect(model.progress).toEqual(guessed)
      }),
      Command.expectNone(),
    )
  })

  test('a guess before the pocket has loaded is ignored', () => {
    story(
      update,
      given(init(emptyAdventProgress)),
      message(Message.ClickedOption({ day: 3, choice: 1 })),
      model(model => {
        expect(model.progress).toEqual(emptyAdventProgress)
      }),
      Command.expectNone(),
    )
  })
})

describe('locked pockets', () => {
  test('tapping one shows a toast that hides after a wait', () => {
    story(
      update,
      given(adventWith()),
      message(Message.ClickedLockedPocket({ day: 7 })),
      model(model => {
        expect(model.toast).toEqual(Toast.LockedPocket({ day: 7, serial: 1 }))
      }),
      Command.expectExact(WaitBeforeHidingToast),
      Command.resolve(
        WaitBeforeHidingToast,
        Message.CompletedWaitBeforeHidingToast({ serial: 1 }),
      ),
      model(model => {
        expect(model.toast).toEqual(Toast.Hidden())
      }),
    )
  })

  test('an older wait doesn’t hide a newer toast', () => {
    story(
      update,
      given(
        modifyFields(adventWith(), {
          toast: () => Toast.LockedPocket({ day: 7, serial: 1 }),
        }),
      ),
      message(Message.ClickedLockedPocket({ day: 9 })),
      Command.resolve(
        WaitBeforeHidingToast,
        Message.CompletedWaitBeforeHidingToast({ serial: 2 }),
      ),
      model(model => {
        expect(model.toast).toEqual(Toast.Hidden())
      }),
      message(Message.ClickedLockedPocket({ day: 9 })),
      Command.resolve(
        WaitBeforeHidingToast,
        Message.CompletedWaitBeforeHidingToast({ serial: 0 }),
      ),
      model(model => {
        expect(model.toast).toEqual(Toast.LockedPocket({ day: 9, serial: 1 }))
      }),
    )
  })

  test('the toast counts the days until the pocket opens', () => {
    expect(lockedPocketText(7, dec3)).toBe(
      'Pocket 7 opens December 7, in 4 days.',
    )
    expect(lockedPocketText(4, dec3)).toBe(
      'Pocket 4 opens December 4, in 1 day.',
    )
    expect(lockedPocketText(1, { year: 2026, month: 11, day: 20 })).toBe(
      'Pocket 1 opens December 1.',
    )
  })
})

describe('opening', () => {
  test('pockets open by the reader’s local date', () => {
    expect(openCount({ year: 2026, month: 11, day: 30 })).toBe(0)
    expect(openCount(dec3)).toBe(3)
    expect(openCount({ year: 2026, month: 12, day: 31 })).toBe(24)
    expect(openCount({ year: 2027, month: 1, day: 15 })).toBe(24)
    expect(openCount({ year: 2027, month: 2, day: 1 })).toBe(0)
  })

  test('the calendar opens today’s pocket, and day pages never open a locked one', () => {
    expect(selectionFor(Page.Calendar(), dec3)).toEqual(
      Option.some(Selection.Open({ day: 3 })),
    )
    expect(
      selectionFor(Page.Calendar(), { year: 2026, month: 11, day: 30 }),
    ).toEqual(Option.some(Selection.NoneOpen()))
    expect(selectionFor(Page.Day({ day: 4 }), dec3)).toEqual(
      Option.some(Selection.Shut({ day: 4 })),
    )
    expect(selectionFor(Page.Day({ day: 25 }), dec3)).toEqual(
      Option.some(Selection.Missing({ day: 25 })),
    )
  })

  test('the calendar page fetches today’s pocket once', () => {
    const load = loadForPage(init(emptyAdventProgress), {
      page: Page.Calendar(),
      today: dec3,
    })
    expect(describeCommands(load.commands)).toEqual([
      { name: FetchAdventDay.name, args: { day: 3 } },
    ])
    const again = loadForPage(load.model, {
      page: Page.Calendar(),
      today: dec3,
    })
    expect(again.commands).toBeUndefined()
  })

  test('a locked day page fetches nothing', () => {
    const load = loadForPage(init(emptyAdventProgress), {
      page: Page.Day({ day: 4 }),
      today: dec3,
    })
    expect(load.commands).toBeUndefined()
  })

  test('the archive fetches the index, and retries after a failure', () => {
    const load = loadForPage(init(emptyAdventProgress), {
      page: Page.Archive(),
      today: dec3,
    })
    expect(describeCommands(load.commands)).toEqual([
      { name: FetchAdventIndex.name, args: undefined },
    ])
    story(
      update,
      given(load.model),
      message(Message.FailedFetchIndex({ error: FetchError.Unreachable() })),
      model(model => {
        expect(model.index._tag).toBe('Failure')
      }),
      message(Message.ClickedRetryIndex()),
      Command.expectExact(FetchAdventIndex),
      Command.resolve(
        FetchAdventIndex,
        Message.SucceededFetchIndex({
          index: { year: 2026, entries: [] },
        }),
      ),
      model(model => {
        expect(model.index._tag).toBe('Success')
      }),
    )
  })

  test('a fetched pocket is stored by its day', () => {
    story(
      update,
      given(init(emptyAdventProgress)),
      message(Message.SucceededFetchDay({ adventDay: day3 })),
      model(model => {
        expect(model.days['3']?._tag).toBe('Success')
      }),
    )
  })
})

describe('saved progress', () => {
  const decode = (json: Option.Option<string>) =>
    Effect.runSync(decodeSavedGuesses(json))

  test('round-trips through its JSON encoding', () => {
    const progress = withGuess(
      emptyAdventProgress,
      2,
      DayGuess.Guessed({ choice: 1, answer: 2 }),
    )
    const json = Schema.encodeSync(AdventProgressJsonString)(progress)
    expect(decode(Option.some(json))).toEqual(progress)
  })

  test('decodes a saved guess written by an earlier visit', () => {
    expect(
      decode(
        Option.some(
          '{"guesses":{"1":{"_tag":"Guessed","choice":1,"answer":1}}}',
        ),
      ),
    ).toEqual({ guesses: { '1': DayGuess.Guessed({ choice: 1, answer: 1 }) } })
  })

  test('falls back to no guesses when nothing is saved or it is unreadable', () => {
    expect(decode(Option.none())).toEqual(emptyAdventProgress)
    expect(decode(Option.some('not json'))).toEqual(emptyAdventProgress)
    expect(decode(Option.some('{"guesses":{"1":true}}'))).toEqual(
      emptyAdventProgress,
    )
  })
})
