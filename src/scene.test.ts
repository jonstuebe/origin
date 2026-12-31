import {
  Command,
  all,
  click,
  expect,
  expectAll,
  given,
  inside,
  role,
  scene,
  text,
  type,
} from 'foldkit/scene'
import { describe, test } from 'vitest'

import {
  ActivateUpdate,
  FocusArchiveSearch,
  FocusResult,
  SaveProgress,
  ShareResult,
  ShowFirstResult,
} from './command'
import {
  AppUpdate,
  ArchiveAsyncData,
  DayProgress,
  FactAsyncData,
  FetchError,
} from './domain'
import { Message, update, view } from './main'
import {
  archiveOnNov25,
  archiveOnNov6,
  clockOnNov25,
  fact1,
  fact2,
  modelWith,
} from './main.fixture'
import { AppRoute } from './route'

describe('today', () => {
  test('shows four choices and hides the answer until a guess', () => {
    scene(
      { update, view },
      given(modelWith()),
      expect(role('heading', { name: fact2.question })).toExist(),
      expect(role('group', { name: fact2.question })).toExist(),
      inside(
        role('group', { name: fact2.question }),
        expectAll(all.role('button')).toHaveCount(4),
      ),
      expect(
        role('button', {
          name: 'B: It blocked mud “dashed” up by horses’ hooves',
        }),
      ).toBeEnabled(),
      expect(text('Take a guess before you look.')).toExist(),
      expect(text(fact2.headline)).toBeAbsent(),
    )
  })

  test('a right guess marks it, reveals the answer and offers sharing', () => {
    scene(
      { update, view },
      given(modelWith()),
      click(
        role('button', {
          name: 'B: It blocked mud “dashed” up by horses’ hooves',
        }),
      ),
      Command.resolveAll(
        [SaveProgress, Message.CompletedSaveProgress()],
        [FocusResult, Message.CompletedFocusResult()],
      ),
      expect(text('Right.')).toExist(),
      expect(text(fact2.headline)).toExist(),
      expect(text('Take a guess before you look.')).toBeAbsent(),
      expect(
        role('button', {
          name: 'B: It blocked mud “dashed” up by horses’ hooves (your guess, the answer)',
        }),
      ).toBeDisabled(),
      expect(
        role('button', {
          name: 'A: Early speedometers looked like a row of dashes',
        }),
      ).toBeDisabled(),
      expect(role('button', { name: 'Share today’s result' })).toExist(),
      inside(
        role('region', { name: 'Your stats' }),
        expect(text('1 day streak')).toExist(),
        expect(text('1 right')).toExist(),
        expect(text('0 missed')).toExist(),
        expect(text('Next in 03:04:09')).toExist(),
      ),
    )
  })

  test('a wrong guess shows the answer letter and both marks', () => {
    scene(
      { update, view },
      given(modelWith()),
      click(
        role('button', {
          name: 'D: Drivers could “dash” a glance at it while moving',
        }),
      ),
      Command.resolveAll(
        [SaveProgress, Message.CompletedSaveProgress()],
        [FocusResult, Message.CompletedFocusResult()],
      ),
      expect(text('Not quite.')).toExist(),
      expect(text('It was B.', { exact: false })).toExist(),
      expect(
        role('button', {
          name: 'D: Drivers could “dash” a glance at it while moving (your guess)',
        }),
      ).toHaveClass('is-wrong'),
      expect(
        role('button', {
          name: 'B: It blocked mud “dashed” up by horses’ hooves (the answer)',
        }),
      ).toHaveClass('is-right'),
      expect(text('The answer')).toExist(),
      inside(
        role('region', { name: 'Your stats' }),
        expect(text('0 right')).toExist(),
        expect(text('1 missed')).toExist(),
      ),
    )
  })

  test('shows the date and edition number', () => {
    scene(
      { update, view },
      given(modelWith()),
      expect(text('No. 2')).toExist(),
      expect(text('November 6')).toExist(),
    )
  })

  test('says to come back tomorrow when there is no fact', () => {
    scene(
      { update, view },
      given(
        modelWith({
          todayFact: FactAsyncData.Failure({
            error: FetchError.NotPublished(),
          }),
        }),
      ),
      expect(role('heading', { name: 'Nothing new today.' })).toExist(),
      expect(text('Back tomorrow.')).toExist(),
    )
  })

  test('offers a retry when offline', () => {
    scene(
      { update, view },
      given(
        modelWith({
          todayFact: FactAsyncData.Failure({ error: FetchError.Unreachable() }),
        }),
      ),
      expect(role('button', { name: 'Try again' })).toExist(),
    )
  })
})

describe('past editions', () => {
  test('an unguessed one is playable, with links back', () => {
    scene(
      { update, view },
      given(
        modelWith({
          route: AppRoute.Edition({ number: 1 }),
          pastFact: FactAsyncData.Success({ data: fact1 }),
        }),
      ),
      expect(role('heading', { name: fact1.question })).toExist(),
      expect(text(fact1.headline)).toBeAbsent(),
      click(role('button', { name: /^A: Sailors counted knots/ })),
      Command.resolveAll(
        [SaveProgress, Message.CompletedSaveProgress()],
        [FocusResult, Message.CompletedFocusResult()],
      ),
      expect(text(fact1.headline)).toExist(),
      expect(role('button', { name: 'Share this one' })).toExist(),
      expect(role('link', { name: 'Back to archives' })).toHaveAttr(
        'href',
        '/archive',
      ),
      expect(text('No. 1')).toExist(),
      expect(text('November 5')).toExist(),
    )
  })

  test('one revealed before guessing existed shows the answer without a guess', () => {
    scene(
      { update, view },
      given(
        modelWith({
          route: AppRoute.Edition({ number: 1 }),
          pastFact: FactAsyncData.Success({ data: fact1 }),
          progress: { days: { '1': DayProgress.LegacyRevealed() } },
        }),
      ),
      expect(text(fact1.headline)).toExist(),
      expect(text('Right.')).toBeAbsent(),
      expect(
        role('button', {
          name: /^A: Sailors counted knots.* \(the answer\)$/,
        }),
      ).toBeDisabled(),
    )
  })

  test('a future edition is not shown', () => {
    scene(
      { update, view },
      given(modelWith({ route: AppRoute.Edition({ number: 9 }) })),
      expect(role('heading', { name: 'That one isn’t out yet.' })).toExist(),
      expect(text('No. 9')).toBeAbsent(),
    )
  })
})

describe('archives', () => {
  test('list every past question with a link to it', () => {
    scene(
      { update, view },
      given(
        modelWith({
          route: AppRoute.Archive(),
          archive: ArchiveAsyncData.Success({ data: archiveOnNov6 }),
        }),
      ),
      expect(role('heading', { name: 'Archives' })).toExist(),
      expect(role('link', { name: /ship’s speed/ })).toHaveAttr(
        'href',
        '/no/1',
      ),
      expect(text('Nov 5')).toExist(),
    )
  })

  const search = role('searchbox', { name: 'Search past questions' })
  const openArchives = given(
    modelWith({
      clock: clockOnNov25,
      route: AppRoute.Archive(),
      archive: ArchiveAsyncData.Success({ data: archiveOnNov25 }),
    }),
  )
  const showedFirstResult = Command.resolve(
    ShowFirstResult,
    Message.CompletedShowFirstResult(),
  )

  test('searching narrows the list, and clearing brings it back', () => {
    scene(
      { update, view },
      openArchives,
      expect(role('button', { name: 'Clear search' })).toBeAbsent(),
      type(search, 'nihgtmare'),
      showedFirstResult,
      expect(role('link', { name: /nightmare/ })).toExist(),
      expect(role('link', { name: /onion/ })).toBeAbsent(),
      expect(text('1 match')).toExist(),
      click(role('button', { name: 'Clear search' })),
      showedFirstResult,
      Command.resolve(
        FocusArchiveSearch,
        Message.CompletedFocusArchiveSearch(),
      ),
      expect(search).toHaveValue(''),
      expect(role('link', { name: /onion/ })).toExist(),
      expect(text('1 match')).toBeAbsent(),
    )
  })

  test('each question shows how the reader did on it', () => {
    scene(
      { update, view },
      given(
        modelWith({
          clock: clockOnNov25,
          route: AppRoute.Archive(),
          archive: ArchiveAsyncData.Success({ data: archiveOnNov25 }),
          progress: {
            days: {
              '20': DayProgress.Guessed({ choice: 1, answer: 1 }),
              '18': DayProgress.Guessed({ choice: 0, answer: 1 }),
              '14': DayProgress.LegacyRevealed(),
            },
          },
        }),
      ),
      expect(role('link', { name: /onion.*Right$/ })).toExist(),
      expect(role('link', { name: /Wi-Fi.*Missed$/ })).toExist(),
      expect(role('link', { name: /denim.*Seen$/ })).toExist(),
      expect(role('link', { name: /nightmare.*Nov 12$/ })).toExist(),
    )
  })

  test('a search with no matches says so', () => {
    scene(
      { update, view },
      openArchives,
      type(search, 'zzzz'),
      showedFirstResult,
      expect(text('Nothing matches “zzzz”.')).toExist(),
      expect(role('link', { name: /onion/ })).toBeAbsent(),
    )
  })
})

test('share outcome shows a toast', () => {
  scene(
    { update, view },
    given(
      modelWith({
        progress: {
          days: { '2': DayProgress.Guessed({ choice: 0, answer: 1 }) },
        },
      }),
    ),
    click(role('button', { name: 'Share today’s result' })),
    Command.resolve(
      ShareResult,
      Message.CompletedShareResult({ outcome: 'Copied' }),
    ),
    expect(text('Copied')).toExist(),
  )
})

describe('Advent note', () => {
  const december3 = {
    today: { year: 2026, month: 12, day: 3 },
    secondsUntilMidnight: 60,
  }

  test('shows in December with a link to the calendar', () => {
    scene(
      { update, view },
      given(
        modelWith({ clock: december3, todayFact: FactAsyncData.Loading() }),
      ),
      inside(
        role('complementary', { name: 'Seasonal' }),
        expect(
          text('The Advent calendar is open. Pocket 3 is waiting.'),
        ).toExist(),
        expect(role('link', { name: 'Open Advent' })).toHaveAttr(
          'href',
          '/advent',
        ),
      ),
    )
  })

  test('shows on past editions too', () => {
    scene(
      { update, view },
      given(
        modelWith({
          clock: december3,
          route: AppRoute.Edition({ number: 1 }),
          pastFact: FactAsyncData.Success({ data: fact1 }),
        }),
      ),
      expect(role('link', { name: 'Open Advent' })).toExist(),
    )
  })

  test('is hidden in November', () => {
    scene(
      { update, view },
      given(modelWith()),
      expect(role('complementary', { name: 'Seasonal' })).toBeAbsent(),
      expect(role('link', { name: 'Open Advent' })).toBeAbsent(),
    )
  })
})

describe('update toast', () => {
  test('is hidden until an update is waiting', () => {
    scene(
      { update, view },
      given(modelWith()),
      expect(role('button', { name: 'Reload' })).toBeAbsent(),
      expect(text('A new version of Origin is ready.')).toBeAbsent(),
    )
  })

  test('offers Reload and Later', () => {
    scene(
      { update, view },
      given(modelWith({ appUpdate: AppUpdate.Available() })),
      expect(text('A new version of Origin is ready.')).toExist(),
      click(role('button', { name: 'Later' })),
      expect(text('A new version of Origin is ready.')).toBeAbsent(),
    )
  })

  test('shows progress after Reload', () => {
    scene(
      { update, view },
      given(modelWith({ appUpdate: AppUpdate.Available() })),
      click(role('button', { name: 'Reload' })),
      expect(text('Updating…')).toExist(),
      Command.resolve(ActivateUpdate, Message.CompletedActivateUpdate()),
    )
  })
})
