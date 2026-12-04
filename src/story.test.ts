import { Option, Schema } from 'effect'
import { Command, given, message, model, story } from 'foldkit/story'
import { fromString } from 'foldkit/url'
import { describe, expect, test } from 'vitest'

import { emptyAdventProgress } from './advent'
import {
  ActivateUpdate,
  FetchArchive,
  FetchFact,
  FocusResult,
  SaveProgress,
  ScrollToTop,
  ShareResult,
} from './command'
import {
  AppUpdate,
  DayProgress,
  FactAsyncData,
  FetchError,
  ProgressJsonString,
  countGuesses,
  dayProgress,
  emptyProgress,
} from './domain'
import { Message, init, update } from './main'
import {
  archiveOnNov6,
  clockOnNov6,
  fact1,
  fact2,
  modelWith,
} from './main.fixture'
import { AppRoute } from './route'

const describeCommands = (
  commands: ReadonlyArray<{ name: string; args?: unknown }> = [],
) => commands.map(({ name, args }) => ({ name, args }))

const url = (path: string) =>
  Option.getOrThrowWith(
    fromString(`https://origin.test${path}`),
    () => new Error(`Failed to parse url: ${path}`),
  )

describe('init', () => {
  test('loads today’s fact on the home page', () => {
    const init_ = init(
      {
        clock: clockOnNov6,
        progress: emptyProgress,
        adventProgress: emptyAdventProgress,
      },
      url('/'),
    )
    expect(init_.model.todayFact._tag).toBe('Loading')
    expect(describeCommands(init_.commands)).toEqual([
      { name: 'FetchFact', args: { number: 2 } },
    ])
  })

  test('loads today’s fact and the past one on an edition page', () => {
    const init_ = init(
      {
        clock: clockOnNov6,
        progress: emptyProgress,
        adventProgress: emptyAdventProgress,
      },
      url('/no/1'),
    )
    expect(init_.model.route).toEqual(AppRoute.Edition({ number: 1 }))
    expect(describeCommands(init_.commands)).toEqual([
      { name: 'FetchFact', args: { number: 2 } },
      { name: 'FetchFact', args: { number: 1 } },
    ])
  })
})

describe('today', () => {
  test('guessing right saves the guess, focuses the result and starts the streak', () => {
    story(
      update,
      given(modelWith()),
      message(Message.ClickedChoice({ choice: 1 })),
      model(model => {
        expect(dayProgress(model.progress, 2)).toEqual(
          DayProgress.Guessed({ choice: 1, answer: 1 }),
        )
        expect(countGuesses(model.progress, 'Right')).toBe(1)
        expect(countGuesses(model.progress, 'Missed')).toBe(0)
      }),
      Command.expectHas(SaveProgress),
      Command.expectHas(FocusResult),
      Command.resolveAll(
        [SaveProgress, Message.CompletedSaveProgress()],
        [FocusResult, Message.CompletedFocusResult()],
      ),
      message(Message.ClickedShare()),
      Command.expectExact(
        ShareResult({
          text: [
            'Origin No. 2',
            fact2.question,
            'Guessed it ✓',
            'Streak: 1',
            'https://origin.jonstuebe.com',
          ].join('\n'),
        }),
      ),
      Command.resolve(
        ShareResult,
        Message.CompletedShareResult({ outcome: 'Copied' }),
      ),
      model(model => {
        expect(model.maybeShareOutcome).toEqual(Option.some('Copied'))
      }),
    )
  })

  test('guessing wrong counts as missed and shares without the answer', () => {
    story(
      update,
      given(modelWith()),
      message(Message.ClickedChoice({ choice: 3 })),
      model(model => {
        expect(dayProgress(model.progress, 2)).toEqual(
          DayProgress.Guessed({ choice: 3, answer: 1 }),
        )
        expect(countGuesses(model.progress, 'Right')).toBe(0)
        expect(countGuesses(model.progress, 'Missed')).toBe(1)
      }),
      Command.resolveAll(
        [SaveProgress, Message.CompletedSaveProgress()],
        [FocusResult, Message.CompletedFocusResult()],
      ),
      message(Message.ClickedShare()),
      Command.expectExact(
        ShareResult({
          text: [
            'Origin No. 2',
            fact2.question,
            'Missed it ✗',
            'Streak: 1',
            'https://origin.jonstuebe.com',
          ].join('\n'),
        }),
      ),
      Command.resolve(
        ShareResult,
        Message.CompletedShareResult({ outcome: 'Shared' }),
      ),
    )
  })

  test('a guess is final', () => {
    story(
      update,
      given(modelWith()),
      message(Message.ClickedChoice({ choice: 3 })),
      Command.resolveAll(
        [SaveProgress, Message.CompletedSaveProgress()],
        [FocusResult, Message.CompletedFocusResult()],
      ),
      message(Message.ClickedChoice({ choice: 1 })),
      Command.expectNone(),
      model(model => {
        expect(dayProgress(model.progress, 2)).toEqual(
          DayProgress.Guessed({ choice: 3, answer: 1 }),
        )
      }),
    )
  })

  test('a guess before the fact loads is ignored', () => {
    story(
      update,
      given(modelWith({ todayFact: FactAsyncData.Loading() })),
      message(Message.ClickedChoice({ choice: 0 })),
      Command.expectNone(),
      model(model => {
        expect(model.progress).toEqual(emptyProgress)
      }),
    )
  })

  test('legacy progress decodes, can’t be re-guessed, and counts toward the streak', () => {
    const legacy = Schema.decodeSync(ProgressJsonString)(
      JSON.stringify({
        days: {
          '1': {
            isRevealed: true,
            maybeVerdict: { _tag: 'Some', value: 'Knew' },
          },
        },
      }),
    )
    story(
      update,
      given(
        modelWith({
          route: AppRoute.Edition({ number: 1 }),
          pastFact: FactAsyncData.Success({ data: fact1 }),
          progress: legacy,
        }),
      ),
      message(Message.ClickedChoice({ choice: 0 })),
      Command.expectNone(),
      message(Message.ChangedUrl({ url: url('/') })),
      Command.resolve(ScrollToTop, Message.CompletedScrollToTop()),
      message(Message.ClickedChoice({ choice: 2 })),
      Command.resolveAll(
        [SaveProgress, Message.CompletedSaveProgress()],
        [FocusResult, Message.CompletedFocusResult()],
      ),
      model(model => {
        expect(dayProgress(model.progress, 1)).toEqual(
          DayProgress.LegacyRevealed(),
        )
        expect(countGuesses(model.progress, 'Right')).toBe(0)
        expect(countGuesses(model.progress, 'Missed')).toBe(1)
      }),
      message(Message.ClickedShare()),
      Command.expectExact(
        ShareResult({
          text: [
            'Origin No. 2',
            fact2.question,
            'Missed it ✗',
            'Streak: 2',
            'https://origin.jonstuebe.com',
          ].join('\n'),
        }),
      ),
      Command.resolve(
        ShareResult,
        Message.CompletedShareResult({ outcome: 'Copied' }),
      ),
    )
  })

  test('a missing fact for today is kept as NotPublished', () => {
    story(
      update,
      given(modelWith({ todayFact: FactAsyncData.Loading() })),
      message(
        Message.FailedFetchFact({
          number: 2,
          error: FetchError.NotPublished(),
        }),
      ),
      model(model => {
        expect(model.todayFact).toEqual(
          FactAsyncData.Failure({ error: FetchError.NotPublished() }),
        )
      }),
    )
  })

  test('at midnight the next fact loads', () => {
    story(
      update,
      given(modelWith()),
      message(
        Message.TickedClock({
          reading: {
            today: { year: 2026, month: 11, day: 7 },
            secondsUntilMidnight: 86_400,
          },
        }),
      ),
      model(model => {
        expect(model.todayFact._tag).toBe('Loading')
      }),
      Command.expectExact(FetchFact({ number: 3 })),
      Command.resolve(
        FetchFact,
        Message.FailedFetchFact({ number: 3, error: FetchError.Unreachable() }),
      ),
    )
  })

  test('an ordinary tick only updates the countdown', () => {
    story(
      update,
      given(modelWith()),
      message(
        Message.TickedClock({
          reading: { today: clockOnNov6.today, secondsUntilMidnight: 10 },
        }),
      ),
      Command.expectNone(),
      model(model => {
        expect(model.clock.secondsUntilMidnight).toBe(10)
      }),
    )
  })
})

describe('navigation', () => {
  test('opening the archives fetches them once', () => {
    story(
      update,
      given(modelWith()),
      message(Message.ChangedUrl({ url: url('/archive') })),
      Command.expectExact(ScrollToTop(), FetchArchive({ number: 2 })),
      Command.resolve(ScrollToTop, Message.CompletedScrollToTop()),
      Command.resolve(
        FetchArchive,
        Message.SucceededFetchArchive({ archive: archiveOnNov6 }),
      ),
      message(Message.ChangedUrl({ url: url('/') })),
      Command.resolve(ScrollToTop, Message.CompletedScrollToTop()),
      message(Message.ChangedUrl({ url: url('/archive') })),
      Command.expectExact(ScrollToTop()),
      Command.resolve(ScrollToTop, Message.CompletedScrollToTop()),
    )
  })

  test('a late response for a page the reader left is ignored', () => {
    story(
      update,
      given(
        modelWith({
          route: AppRoute.Edition({ number: 1 }),
          pastFact: FactAsyncData.Loading(),
        }),
      ),
      message(Message.ChangedUrl({ url: url('/archive') })),
      Command.resolveAll(
        [ScrollToTop, Message.CompletedScrollToTop()],
        [
          FetchArchive,
          Message.SucceededFetchArchive({ archive: archiveOnNov6 }),
        ],
      ),
      message(Message.SucceededFetchFact({ fact: fact1 })),
      model(model => {
        expect(model.pastFact._tag).toBe('Loading')
      }),
    )
  })

  test('a guess on a past edition is recorded against that edition', () => {
    story(
      update,
      given(
        modelWith({
          route: AppRoute.Edition({ number: 1 }),
          pastFact: FactAsyncData.Success({ data: fact1 }),
        }),
      ),
      message(Message.ClickedChoice({ choice: 0 })),
      model(model => {
        expect(dayProgress(model.progress, 1)).toEqual(
          DayProgress.Guessed({ choice: 0, answer: 0 }),
        )
        expect(dayProgress(model.progress, 2)).toEqual(DayProgress.Untouched())
      }),
      Command.resolveAll(
        [SaveProgress, Message.CompletedSaveProgress()],
        [FocusResult, Message.CompletedFocusResult()],
      ),
    )
  })
})

describe('app updates', () => {
  test('a waiting update is offered, and reloading activates it', () => {
    story(
      update,
      given(modelWith()),
      message(Message.FoundAppUpdate()),
      model(model => {
        expect(model.appUpdate).toEqual(AppUpdate.Available())
      }),
      message(Message.ClickedReloadForUpdate()),
      model(model => {
        expect(model.appUpdate).toEqual(AppUpdate.Applying())
      }),
      Command.expectExact(ActivateUpdate()),
      Command.resolve(ActivateUpdate, Message.CompletedActivateUpdate()),
    )
  })

  test('“Later” hides the toast until another update arrives', () => {
    story(
      update,
      given(modelWith({ appUpdate: AppUpdate.Available() })),
      message(Message.ClickedDismissUpdate()),
      Command.expectNone(),
      model(model => {
        expect(model.appUpdate).toEqual(AppUpdate.Dismissed())
      }),
      message(Message.FoundAppUpdate()),
      model(model => {
        expect(model.appUpdate).toEqual(AppUpdate.Available())
      }),
    )
  })
})
