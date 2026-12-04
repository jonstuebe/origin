import clsx from 'clsx'
import { Array, Option, Record } from 'effect'
import { AsyncData, Calendar } from 'foldkit'
import { type Html, type HtmlBuilder } from 'foldkit/html'
import { defineView } from 'foldkit/submodel'

import { POCKET_COUNT } from '../../shared/advent'
import { FetchError } from '../domain'
import {
  adventArchiveRouter,
  adventDayRouter,
  adventRouter,
  todayRouter,
} from '../route'
import { QUESTION_TITLE_ID, RESULT_ID } from './command'
import {
  type AdventDay,
  type AdventEntry,
  type AdventProgress,
  DayGuess,
  type IndexState,
  LETTERS,
  Page,
  Selection,
  Toast,
  dayGuess,
  isRight,
  lockedPocketText,
  maybeTodayPocket,
  openCount,
  selectionFor,
  sleepsToGo,
  tally,
} from './domain'
import { Message } from './message'
import { type Model } from './model'

type H = HtmlBuilder<Message>

export type ViewInputs = Readonly<{
  page: Page
  today: Calendar.CalendarDate
}>

const TAG_TONES: ReadonlyArray<string> = ['', 't1', 't2', 't3']

const POCKET_DAYS = Array.makeBy(POCKET_COUNT, index => index + 1)

// HEADER

const isCalendarPage = (page: Page): boolean =>
  Page.match(page, {
    Calendar: () => true,
    Day: () => true,
    Archive: () => false,
  })

const tabView = (label: string, href: string, isCurrent: boolean, h: H) =>
  h.a(
    [
      h.Class('tab'),
      h.Href(href),
      ...(isCurrent ? [h.AriaCurrent('page')] : []),
    ],
    [label],
  )

const headerView = (page: Page, h: H): Html =>
  h.div(
    [h.Class('head')],
    [
      h.a([h.Class('back'), h.Href(todayRouter())], ['← Origin daily']),
      h.header(
        [h.Class('top')],
        [
          h.div([h.Class('banner piece')], [h.h1([], ['Christmas Origin'])]),
          h.nav(
            [h.Class('tabs'), h.AriaLabel('Christmas Origin')],
            [
              tabView('Calendar', adventRouter(), isCalendarPage(page), h),
              tabView(
                'Archive',
                adventArchiveRouter(),
                !isCalendarPage(page),
                h,
              ),
            ],
          ),
        ],
      ),
      h.p(
        [h.Class('intro')],
        [
          'A new pocket opens each day in December. Guess where the tradition came from, then read the story.',
        ],
      ),
    ],
  )

// QUESTION

const notePatchView = (
  tag: string,
  title: string,
  maybeDetail: Option.Option<Html>,
  h: H,
): Html =>
  h.div(
    [h.Class('patch piece')],
    [
      h.span([h.Class('date-tag')], [tag]),
      h.h2([], [title]),
      Option.getOrElse(maybeDetail, () => h.empty),
    ],
  )

const handNote = (text: string, h: H): Html =>
  h.p([h.Class('pick-hint')], [text])

const optionLabel = (
  letter: string,
  option: string,
  index: number,
  guess: DayGuess,
): string =>
  DayGuess.match(guess, {
    Untouched: () => `${letter}: ${option}`,
    Guessed: ({ choice, answer }) =>
      index === answer
        ? `${letter}: ${option} (correct answer)`
        : index === choice
          ? `${letter}: ${option} (your guess)`
          : `${letter}: ${option}`,
  })

const optionView = (
  adventDay: AdventDay,
  guess: DayGuess,
  option: string,
  index: number,
  h: H,
): Html => {
  const letter = LETTERS[index] ?? String(index + 1)
  const marks = DayGuess.match(guess, {
    Untouched: () => ({ tone: '', extra: h.empty }),
    Guessed: ({ choice, answer }) =>
      index === answer
        ? {
            tone: 'right',
            extra: h.span(
              [h.Class('badge ok')],
              [choice === answer ? 'You got it!' : 'This one'],
            ),
          }
        : index === choice
          ? {
              tone: 'wrong',
              extra: h.span([h.Class('xstitch'), h.AriaHidden(true)]),
            }
          : { tone: 'dim', extra: h.empty },
  })
  return h.keyed('button')(
    letter,
    [
      h.Type('button'),
      h.Class(clsx('tagbtn', TAG_TONES[index], marks.tone)),
      h.Disabled(DayGuess.guards.Guessed(guess)),
      h.AriaLabel(optionLabel(letter, option, index, guess)),
      h.OnClick(Message.ClickedOption({ day: adventDay.day, choice: index })),
    ],
    [
      h.span([h.Class('sewn'), h.AriaHidden(true)], [h.i([], [letter])]),
      h.span([], [option]),
      marks.extra,
    ],
  )
}

const resultView = (adventDay: AdventDay, guess: DayGuess, h: H): Html =>
  DayGuess.match(guess, {
    Untouched: () => h.empty,
    Guessed: ({ choice, answer }) =>
      h.div(
        [h.Class('outcome')],
        [
          h.div(
            [
              h.Id(RESULT_ID),
              h.Class(clsx('result', choice === answer ? 'ok' : 'no')),
            ],
            [
              choice === answer
                ? 'Nice guess!'
                : `Not quite. It’s ${LETTERS[answer] ?? ''}.`,
            ],
          ),
          h.article(
            [h.Class('story piece')],
            [
              h.h3([], ['The story']),
              ...Array.map(adventDay.story, paragraph => h.p([], [paragraph])),
            ],
          ),
        ],
      ),
  })

const navLink = (label: string, day: number, h: H): Html =>
  h.a([h.Class('navbtn'), h.Href(adventDayRouter({ day }))], [label])

const navDisabled = (label: string, h: H): Html =>
  h.button([h.Type('button'), h.Class('navbtn'), h.Disabled(true)], [label])

const pocketNavView = (day: number, opened: number, h: H): Html =>
  h.nav(
    [h.Class('nav'), h.AriaLabel('Pocket')],
    [
      day > 1
        ? navLink(`← Pocket ${day - 1}`, day - 1, h)
        : navDisabled('← Pocket 1', h),
      day < opened
        ? navLink(`Pocket ${day + 1} →`, day + 1, h)
        : navDisabled(
            day >= POCKET_COUNT
              ? 'That’s all 24'
              : `Pocket ${day + 1} opens tomorrow`,
            h,
          ),
    ],
  )

const questionView = (
  adventDay: AdventDay,
  progress: AdventProgress,
  opened: number,
  h: H,
): Html => {
  const guess = dayGuess(progress, adventDay.day)
  return h.div(
    [h.Class('question')],
    [
      h.div(
        [h.Class('patch piece')],
        [
          h.span([h.Class('date-tag')], [`December ${adventDay.day}`]),
          h.span([h.Class('cat')], [adventDay.category]),
          h.h2([h.Id(QUESTION_TITLE_ID), h.Tabindex(-1)], [adventDay.question]),
          DayGuess.guards.Untouched(guess)
            ? handNote('Pick your guess, then read the story', h)
            : h.empty,
        ],
      ),
      h.div(
        [h.Class('tags'), h.Role('group'), h.AriaLabelledBy(QUESTION_TITLE_ID)],
        Array.map(adventDay.options, (option, index) =>
          optionView(adventDay, guess, option, index, h),
        ),
      ),
      resultView(adventDay, guess, h),
      pocketNavView(adventDay.day, opened, h),
    ],
  )
}

const retryButton = (message: Message, h: H): Html =>
  h.button(
    [h.Type('button'), h.Class('navbtn retry'), h.OnClick(message)],
    ['Try again'],
  )

const openDayView = (model: Model, day: number, opened: number, h: H): Html => {
  const dayView = (adventDay: AdventDay): Html =>
    questionView(adventDay, model.progress, opened, h)
  const loadingView = (): Html =>
    notePatchView(
      `December ${day}`,
      'Unpicking the stitches…',
      Option.none(),
      h,
    )
  return AsyncData.match(
    AsyncData.fromOptionOrIdle(Record.get(model.days, String(day))),
    {
      onIdle: loadingView,
      onLoading: loadingView,
      onRefreshing: dayView,
      onStale: ({ data }) => dayView(data),
      onSuccess: dayView,
      onFailure: error =>
        FetchError.match(error, {
          NotPublished: () =>
            notePatchView(
              `December ${day}`,
              `Pocket ${day} is still sewn shut.`,
              Option.some(handNote(`It opens December ${day}.`, h)),
              h,
            ),
          Unreachable: () =>
            notePatchView(
              `December ${day}`,
              'Couldn’t reach Origin.',
              Option.some(
                h.div(
                  [h.Class('patch-action')],
                  [
                    handNote('Check your connection and try again.', h),
                    retryButton(Message.ClickedRetryDay({ day }), h),
                  ],
                ),
              ),
              h,
            ),
        }),
    },
  )
}

const selectionView = (
  model: Model,
  selection: Selection,
  opened: number,
  h: H,
): Html =>
  Selection.match(selection, {
    NoneOpen: () =>
      notePatchView(
        'Soon',
        'The first pocket opens December 1.',
        Option.none(),
        h,
      ),
    Open: ({ day }) => openDayView(model, day, opened, h),
    Shut: ({ day }) =>
      notePatchView(
        `December ${day}`,
        `Pocket ${day} is still sewn shut.`,
        Option.some(handNote(`It opens December ${day}.`, h)),
        h,
      ),
    Missing: () =>
      notePatchView(
        'No such pocket',
        'There are only 24 pockets.',
        Option.some(
          h.p(
            [h.Class('patch-action')],
            [
              h.a(
                [h.Class('navbtn'), h.Href(adventRouter())],
                ['To the calendar'],
              ),
            ],
          ),
        ),
        h,
      ),
  })

// POCKETS

const statsText = (model: Model, today: Calendar.CalendarDate): string => {
  const { guessed, right } = tally(model.progress)
  const sleeps = sleepsToGo(today)
  const base = `${right} right · ${guessed} of ${openCount(today)} opened`
  return sleeps > 0
    ? `${base} · ${sleeps} ${sleeps === 1 ? 'sleep' : 'sleeps'} to go`
    : base
}

const pocketView = (
  model: Model,
  day: number,
  today: Calendar.CalendarDate,
  maybeCurrent: Option.Option<number>,
  h: H,
): Html => {
  const isLocked = day > openCount(today)
  if (isLocked) {
    return h.keyed('button')(
      String(day),
      [
        h.Type('button'),
        h.Class('pk locked'),
        h.AriaLabel(`December ${day}, opens December ${day}`),
        h.OnClick(Message.ClickedLockedPocket({ day })),
      ],
      [h.span([h.Class('n')], [String(day)])],
    )
  }
  const guess = dayGuess(model.progress, day)
  const isToday = Option.exists(
    maybeTodayPocket(today),
    todayDay => todayDay === day,
  )
  const isCurrent = Option.exists(maybeCurrent, current => current === day)
  const state = DayGuess.match(guess, {
    Untouched: () =>
      isToday
        ? { tone: 'today', label: `December ${day}, today`, mark: h.empty }
        : { tone: '', label: `December ${day}`, mark: h.empty },
    Guessed: () =>
      isRight(model.progress, day)
        ? {
            tone: 'done',
            label: `December ${day}, answered right`,
            mark: h.span([h.Class('mk ok'), h.AriaHidden(true)], ['✓']),
          }
        : {
            tone: 'done',
            label: `December ${day}, answered wrong`,
            mark: h.span([h.Class('mk no'), h.AriaHidden(true)], ['✗']),
          },
  })
  return h.keyed('a')(
    String(day),
    [
      h.Class(clsx('pk', state.tone, { current: isCurrent })),
      h.Href(adventDayRouter({ day })),
      h.AriaLabel(state.label),
      ...(isCurrent ? [h.AriaCurrent('true')] : []),
    ],
    [h.span([h.Class('n')], [String(day)]), state.mark],
  )
}

const pocketsView = (
  model: Model,
  today: Calendar.CalendarDate,
  maybeCurrent: Option.Option<number>,
  h: H,
): Html =>
  h.section(
    [h.Class('pockets-wrap'), h.AriaLabelledBy('advent-pockets-title')],
    [
      h.div(
        [h.Class('pockets-head')],
        [
          h.h2([h.Id('advent-pockets-title')], ['Pockets']),
          h.span([], [statsText(model, today)]),
        ],
      ),
      h.div(
        [h.Class('pockets')],
        Array.map(POCKET_DAYS, day =>
          pocketView(model, day, today, maybeCurrent, h),
        ),
      ),
    ],
  )

const calendarView = (
  model: Model,
  selection: Selection,
  today: Calendar.CalendarDate,
  h: H,
): Html => {
  const maybeCurrent = Selection.match(selection, {
    NoneOpen: () => Option.none<number>(),
    Open: ({ day }) => Option.some(day),
    Shut: () => Option.none<number>(),
    Missing: () => Option.none<number>(),
  })
  return h.div(
    [h.Class('play')],
    [
      selectionView(model, selection, openCount(today), h),
      pocketsView(model, today, maybeCurrent, h),
    ],
  )
}

// ARCHIVE

const ledgerChip = (
  model: Model,
  day: number,
  today: Calendar.CalendarDate,
  h: H,
): Html =>
  DayGuess.match(dayGuess(model.progress, day), {
    Untouched: () =>
      h.span(
        [h.Class('chip new')],
        [
          Option.exists(maybeTodayPocket(today), todayDay => todayDay === day)
            ? 'Today'
            : 'Unopened',
        ],
      ),
    Guessed: () =>
      isRight(model.progress, day)
        ? h.span([h.Class('chip ok')], ['Got it'])
        : h.span([h.Class('chip no')], ['Missed']),
  })

const ledgerRowView = (
  model: Model,
  day: number,
  maybeEntry: Option.Option<AdventEntry>,
  today: Calendar.CalendarDate,
  h: H,
): Html =>
  Option.match(maybeEntry, {
    onNone: () =>
      h.keyed('li')(
        String(day),
        [],
        [
          h.div(
            [h.Class('row shut')],
            [
              h.span([h.Class('rn')], [String(day)]),
              h.span(
                [h.Class('rq')],
                [h.small([], [`December ${day}`]), 'Still sewn shut'],
              ),
              h.span([h.Class('chip lock')], [`Dec ${day}`]),
            ],
          ),
        ],
      ),
    onSome: entry =>
      h.keyed('li')(
        String(day),
        [],
        [
          h.a(
            [h.Class('row'), h.Href(adventDayRouter({ day }))],
            [
              h.span([h.Class('rn')], [String(day)]),
              h.span(
                [h.Class('rq')],
                [
                  h.small([], [`December ${day} · ${entry.category}`]),
                  entry.question,
                ],
              ),
              ledgerChip(model, day, today, h),
            ],
          ),
        ],
      ),
  })

const ledgerRowsView = (
  model: Model,
  entries: ReadonlyArray<AdventEntry>,
  today: Calendar.CalendarDate,
  h: H,
): Html =>
  h.ol(
    [],
    Array.map(POCKET_DAYS, day =>
      ledgerRowView(
        model,
        day,
        Array.findFirst(
          entries,
          entry => entry.day === day && day <= openCount(today),
        ),
        today,
        h,
      ),
    ),
  )

const ledgerListView = (
  model: Model,
  index: IndexState,
  today: Calendar.CalendarDate,
  h: H,
): Html =>
  AsyncData.match(index, {
    onIdle: () => ledgerRowsView(model, [], today, h),
    onLoading: () => h.p([h.Class('ledger-note')], ['Loading…']),
    onRefreshing: ({ entries }) => ledgerRowsView(model, entries, today, h),
    onStale: ({ data }) => ledgerRowsView(model, data.entries, today, h),
    onSuccess: ({ entries }) => ledgerRowsView(model, entries, today, h),
    onFailure: () =>
      h.div(
        [],
        [
          h.p([h.Class('ledger-note')], ['Couldn’t load the archive.']),
          retryButton(Message.ClickedRetryIndex(), h),
        ],
      ),
  })

const archiveView = (model: Model, today: Calendar.CalendarDate, h: H): Html =>
  h.section(
    [h.Class('ledger piece'), h.AriaLabelledBy('advent-archive-title')],
    [
      h.h2([h.Id('advent-archive-title')], ['The archive']),
      h.p(
        [],
        ['Every pocket that has opened so far. Missed a day? Start anywhere.'],
      ),
      ledgerListView(model, model.index, today, h),
    ],
  )

// TOAST

const toastView = (model: Model, today: Calendar.CalendarDate, h: H): Html =>
  h.div(
    [h.Class('toast-slot'), h.Role('status'), h.AriaLive('polite')],
    [
      Toast.match(model.toast, {
        Hidden: () => h.empty,
        LockedPocket: ({ day }) =>
          h.div([h.Class('felt-toast')], [lockedPocketText(day, today)]),
      }),
    ],
  )

// VIEW

export const view = defineView<Model, Message, ViewInputs>(
  (model, { page, today }, h) =>
    h.div(
      [h.Class('advent')],
      [
        h.div(
          [h.Class('wrap')],
          [
            headerView(page, h),
            Option.match(selectionFor(page, today), {
              onNone: () => archiveView(model, today, h),
              onSome: selection => calendarView(model, selection, today, h),
            }),
            h.p(
              [h.Class('felt-foot')],
              ['Your answers are saved in this browser.'],
            ),
          ],
        ),
        toastView(model, today, h),
      ],
    ),
)
