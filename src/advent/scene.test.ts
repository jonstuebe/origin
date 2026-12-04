import {
  Command,
  click,
  expect,
  given,
  inside,
  role,
  scene,
  text,
  withViewInputs,
} from 'foldkit/scene'
import { modifyFields } from 'foldkit/struct'
import { describe, test } from 'vitest'

import { adventWith, day3, dec3 } from './advent.fixture'
import {
  FocusQuestionTitle,
  SaveGuesses,
  ScrollToResult,
  WaitBeforeHidingToast,
} from './command'
import {
  DayGuess,
  IndexAsyncData,
  Page,
  emptyAdventProgress,
  withGuess,
} from './domain'
import { Message } from './message'
import { init, update } from './update'
import { view } from './view'

const calendarView = withViewInputs(view, {
  page: Page.Calendar(),
  today: dec3,
})

const resolveGuess = Command.resolveAll(
  [SaveGuesses, Message.CompletedSaveGuesses()],
  [FocusQuestionTitle, Message.CompletedFocusQuestionTitle()],
  [ScrollToResult, Message.CompletedScrollToResult()],
)

describe('calendar', () => {
  test('guessing reveals the story and locks the answers', () => {
    scene(
      { update, view: calendarView() },
      given(adventWith()),
      expect(role('heading', { name: day3.question })).toExist(),
      expect(text('December 3')).toExist(),
      expect(text('Pick your guess, then read the story')).toExist(),
      expect(text('The story')).toBeAbsent(),
      click(role('button', { name: `B: ${day3.options[1]}` })),
      resolveGuess,
      expect(text('Not quite. It’s D.')).toExist(),
      expect(role('heading', { name: 'The story' })).toExist(),
      expect(text(day3.story[0] ?? '')).toExist(),
      expect(
        role('button', { name: `B: ${day3.options[1]} (your guess)` }),
      ).toBeDisabled(),
      expect(
        role('button', { name: `D: ${day3.options[3]} (correct answer)` }),
      ).toBeDisabled(),
      expect(text('Pick your guess, then read the story')).toBeAbsent(),
      expect(text('0 right · 1 of 3 opened · 22 sleeps to go')).toExist(),
      expect(role('link', { name: 'December 3, answered wrong' })).toHaveAttr(
        'aria-current',
        'true',
      ),
    )
  })

  test('a right guess says so', () => {
    scene(
      { update, view: calendarView() },
      given(adventWith()),
      click(role('button', { name: `D: ${day3.options[3]}` })),
      resolveGuess,
      expect(text('Nice guess!')).toExist(),
      expect(text('You got it!')).toExist(),
      expect(text('1 right · 1 of 3 opened · 22 sleeps to go')).toExist(),
    )
  })

  test('saved guesses show on the pockets and the question', () => {
    scene(
      { update, view: calendarView() },
      given(
        adventWith(
          withGuess(
            emptyAdventProgress,
            1,
            DayGuess.Guessed({ choice: 1, answer: 1 }),
          ),
        ),
      ),
      expect(role('link', { name: 'December 1, answered right' })).toExist(),
      expect(role('link', { name: 'December 2' })).toHaveAttr(
        'href',
        '/advent/2',
      ),
      expect(role('link', { name: 'December 3, today' })).toExist(),
      expect(text('1 right · 1 of 3 opened · 22 sleeps to go')).toExist(),
    )
  })

  test('tapping a locked pocket explains when it opens', () => {
    scene(
      { update, view: calendarView() },
      given(adventWith()),
      click(role('button', { name: 'December 7, opens December 7' })),
      inside(
        role('status'),
        expect(text('Pocket 7 opens December 7, in 4 days.')).toExist(),
      ),
      Command.resolve(
        WaitBeforeHidingToast,
        Message.CompletedWaitBeforeHidingToast({ serial: 1 }),
      ),
      expect(text('Pocket 7 opens December 7, in 4 days.')).toBeAbsent(),
    )
  })

  test('pocket navigation stops at the newest open pocket', () => {
    scene(
      { update, view: calendarView() },
      given(adventWith()),
      expect(role('link', { name: '← Pocket 2' })).toHaveAttr(
        'href',
        '/advent/2',
      ),
      expect(
        role('button', { name: 'Pocket 4 opens tomorrow' }),
      ).toBeDisabled(),
    )
  })

  test('before December nothing is open', () => {
    scene(
      {
        update,
        view: calendarView({ today: { year: 2026, month: 11, day: 28 } }),
      },
      given(init(emptyAdventProgress)),
      expect(
        role('heading', { name: 'The first pocket opens December 1.' }),
      ).toExist(),
      expect(text('0 right · 0 of 0 opened')).toExist(),
    )
  })

  test('a day page for a locked pocket says it is still sewn shut', () => {
    scene(
      { update, view: calendarView({ page: Page.Day({ day: 9 }) }) },
      given(adventWith()),
      expect(
        role('heading', { name: 'Pocket 9 is still sewn shut.' }),
      ).toExist(),
      expect(text('It opens December 9.')).toExist(),
    )
  })

  test('links back to Origin daily and the archive', () => {
    scene(
      { update, view: calendarView() },
      given(adventWith()),
      expect(role('link', { name: '← Origin daily' })).toHaveAttr('href', '/'),
      expect(role('link', { name: 'Calendar' })).toHaveAttr(
        'aria-current',
        'page',
      ),
      expect(role('link', { name: 'Archive' })).toHaveAttr(
        'href',
        '/advent/archive',
      ),
    )
  })
})

describe('archive', () => {
  test('lists opened pockets as links and the rest as sewn shut', () => {
    scene(
      { update, view: calendarView({ page: Page.Archive() }) },
      given(
        modifyFields(
          init(
            withGuess(
              emptyAdventProgress,
              2,
              DayGuess.Guessed({ choice: 0, answer: 2 }),
            ),
          ),
          {
            index: () =>
              IndexAsyncData.Success({
                data: {
                  year: 2026,
                  entries: [
                    { day: 1, category: 'Traditions', question: 'Doors?' },
                    { day: 2, category: 'Folklore', question: 'Stockings?' },
                    { day: 3, category: 'Santa', question: day3.question },
                    { day: 4, category: 'Words', question: 'Xmas?' },
                  ],
                },
              }),
          },
        ),
      ),
      expect(role('heading', { name: 'The archive' })).toExist(),
      expect(role('link', { name: 'Archive' })).toHaveAttr(
        'aria-current',
        'page',
      ),
      expect(role('link', { name: /Doors\?/ })).toHaveAttr('href', '/advent/1'),
      expect(role('link', { name: /Stockings\?.*Missed/ })).toExist(),
      expect(role('link', { name: /Coca-Cola.*Today/ })).toExist(),
      expect(text('Still sewn shut')).toExist(),
      expect(role('link', { name: /Xmas/ })).toBeAbsent(),
    )
  })
})
