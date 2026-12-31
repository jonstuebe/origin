import { Array, Option } from 'effect'
import { AsyncData } from 'foldkit'
import { Document, Html, HtmlBuilder } from 'foldkit/html'

import * as Advent from './advent'
import {
  ARCHIVE_RESULTS_START_ID,
  ARCHIVE_SEARCH_ID,
  RESULT_ID,
} from './command'
import {
  AppUpdate,
  type ArchiveEntry,
  DayProgress,
  type Fact,
  type FactState,
  FetchError,
  type Progress,
  countGuesses,
  dayProgress,
  guessOutcome,
  streak,
} from './domain'
import { editionDateKey, todayNumber } from './edition'
import { countdown, longDate, shortDate } from './format'
import { Message } from './message'
import { type Model } from './model'
import { AppRoute, archiveRouter, editionRouter, todayRouter } from './route'
import { isSearching, searchEntries } from './search'
import { ADVENT_PATH, adventNote } from './season'

type H = HtmlBuilder<Message>

const LETTERS = ['A', 'B', 'C', 'D'] as const

const QUESTION_ID = 'question'

const letterFor = (index: number): string => LETTERS[index] ?? String(index + 1)

// HEADER

const headerView = (maybeNumber: Option.Option<number>, h: H): Html =>
  h.header(
    [],
    [
      h.h1([h.Class('brand')], [h.a([h.Href(todayRouter())], ['Origin'])]),
      Option.match(maybeNumber, {
        onNone: () => h.empty,
        onSome: number =>
          h.p(
            [h.Class('meta')],
            [
              h.span([h.Class('no')], [`No. ${number}`]),
              ' ',
              h.span([], [longDate(editionDateKey(number))]),
            ],
          ),
      }),
    ],
  )

// EDITION

type ChoiceMark = 'Open' | 'RightGuess' | 'Answer' | 'WrongGuess' | 'Other'

const CHOICE_MARKS: Record<
  ChoiceMark,
  { className: string; maybeTag: Option.Option<string>; accessibleNote: string }
> = {
  Open: { className: '', maybeTag: Option.none(), accessibleNote: '' },
  RightGuess: {
    className: 'is-right',
    maybeTag: Option.some('Your guess'),
    accessibleNote: ' (your guess, the answer)',
  },
  Answer: {
    className: 'is-right',
    maybeTag: Option.some('The answer'),
    accessibleNote: ' (the answer)',
  },
  WrongGuess: {
    className: 'is-wrong',
    maybeTag: Option.some('Your guess'),
    accessibleNote: ' (your guess)',
  },
  Other: { className: 'is-dim', maybeTag: Option.none(), accessibleNote: '' },
}

const choiceMark = (
  day: DayProgress,
  index: number,
  answer: number,
): ChoiceMark =>
  DayProgress.match(day, {
    Untouched: (): ChoiceMark => 'Open',
    LegacyRevealed: (): ChoiceMark => (index === answer ? 'Answer' : 'Other'),
    Guessed: ({ choice }): ChoiceMark =>
      index === answer
        ? choice === index
          ? 'RightGuess'
          : 'Answer'
        : choice === index
          ? 'WrongGuess'
          : 'Other',
  })

const choicesView = (fact: Fact, day: DayProgress, h: H): Html => {
  const isOpen = DayProgress.guards.Untouched(day)
  return h.div(
    [h.Role('group'), h.AriaLabelledBy(QUESTION_ID)],
    [
      h.ol(
        [h.Class('choices')],
        Array.map(fact.options, (option, index) => {
          const letter = letterFor(index)
          const mark = CHOICE_MARKS[choiceMark(day, index, fact.answer)]
          return h.keyed('li')(
            letter,
            [],
            [
              h.button(
                [
                  h.Type('button'),
                  h.Class(mark.className),
                  h.Disabled(!isOpen),
                  h.AriaLabel(`${letter}: ${option}${mark.accessibleNote}`),
                  h.OnClick(Message.ClickedChoice({ choice: index })),
                ],
                [
                  h.span([h.Class('l')], [letter.toLowerCase()]),
                  h.span([h.Class('t')], [option]),
                  Option.match(mark.maybeTag, {
                    onNone: () => h.empty,
                    onSome: tag => h.span([h.Class('tag')], [tag]),
                  }),
                ],
              ),
            ],
          )
        }),
      ),
    ],
  )
}

const resultLineView = (fact: Fact, day: DayProgress, h: H): Html =>
  DayProgress.match(day, {
    Untouched: () => h.empty,
    LegacyRevealed: () => h.empty,
    Guessed: ({ choice }) =>
      h.p(
        [h.Id(RESULT_ID), h.Tabindex(-1), h.Class('verdict-line')],
        guessOutcome(choice, fact.answer) === 'Right'
          ? [h.b([], ['Right.']), ' You guessed it.']
          : [
              h.b([h.Class('miss')], ['Not quite.']),
              ` It was ${letterFor(fact.answer)}.`,
            ],
      ),
  })

const shareRowView = (fact: Fact, model: Model, h: H): Html =>
  h.p(
    [h.Class('share-row')],
    [
      h.button(
        [
          h.Type('button'),
          h.Class('share link'),
          h.OnClick(Message.ClickedShare()),
        ],
        [
          fact.number === todayNumber(model.clock.today)
            ? 'Share today’s result'
            : 'Share this one',
        ],
      ),
      h.span([h.Class('toast'), h.AriaLive('polite')], [toastText(model)]),
    ],
  )

const toastText = (model: Model): string =>
  Option.match(model.maybeShareOutcome, {
    onNone: () => '',
    onSome: outcome =>
      outcome === 'Copied'
        ? 'Copied'
        : outcome === 'Failed'
          ? 'Couldn’t share. Try again.'
          : '',
  })

const answerView = (fact: Fact, day: DayProgress, model: Model, h: H): Html =>
  h.div(
    [h.Class('answer')],
    [
      h.hr([h.Class('rule')]),
      resultLineView(fact, day, h),
      h.p([h.Class('headline')], [fact.headline]),
      h.p([h.Class('body')], [fact.body]),
      shareRowView(fact, model, h),
    ],
  )

const guessHintView = (h: H): Html =>
  h.p([h.Class('hint')], ['Take a guess before you look.'])

const backLinksView = (h: H): Html =>
  h.nav(
    [h.Class('backs'), h.AriaLabel('Back')],
    [
      h.a([h.Class('link'), h.Href(archiveRouter())], ['Back to archives']),
      h.a([h.Class('link'), h.Href(todayRouter())], ['Today’s question']),
    ],
  )

const factView = (fact: Fact, model: Model, h: H): Html => {
  const day = dayProgress(model.progress, fact.number)
  const isToday = fact.number === todayNumber(model.clock.today)
  return h.section(
    [],
    [
      h.h2([h.Id(QUESTION_ID), h.Class('q')], [fact.question]),
      choicesView(fact, day, h),
      DayProgress.guards.Untouched(day)
        ? guessHintView(h)
        : answerView(fact, day, model, h),
      isToday ? h.empty : backLinksView(h),
    ],
  )
}

const messageView = (
  title: string,
  detail: string,
  maybeAction: Option.Option<Html>,
  h: H,
): Html =>
  h.section(
    [],
    [
      h.h2([h.Class('q')], [title]),
      h.p([h.Class('hint')], [detail]),
      Option.getOrElse(maybeAction, () => h.empty),
    ],
  )

const retryButton = (h: H): Html =>
  h.button(
    [
      h.Type('button'),
      h.Class('reveal link'),
      h.OnClick(Message.ClickedRetry()),
    ],
    ['Try again'],
  )

const todayLink = (h: H): Html =>
  h.p(
    [h.Class('reveal')],
    [h.a([h.Class('link'), h.Href(todayRouter())], ['Today’s question'])],
  )

const loadingView = (h: H): Html =>
  h.section([h.AriaBusy(true)], [h.p([h.Class('hint')], ['Loading…'])])

const factStateView = (
  factState: FactState,
  number: number,
  model: Model,
  h: H,
): Html => {
  const isToday = number === todayNumber(model.clock.today)
  const failureView = (error: FetchError): Html =>
    FetchError.match(error, {
      NotPublished: () =>
        isToday
          ? messageView(
              'Nothing new today.',
              'Back tomorrow.',
              Option.none(),
              h,
            )
          : messageView(
              'That one isn’t out yet.',
              'Check back on its day.',
              Option.some(todayLink(h)),
              h,
            ),
      Unreachable: () =>
        messageView(
          'Couldn’t reach Origin.',
          'Check your connection and try again.',
          Option.some(retryButton(h)),
          h,
        ),
    })
  const dataView = (fact: Fact): Html =>
    fact.number === number ? factView(fact, model, h) : loadingView(h)
  return AsyncData.match(factState, {
    onIdle: () => loadingView(h),
    onLoading: () => loadingView(h),
    onRefreshing: dataView,
    onFailure: failureView,
    onStale: ({ data }) => dataView(data),
    onSuccess: dataView,
  })
}

const editionView = (number: number, model: Model, h: H): Html => {
  const today = todayNumber(model.clock.today)
  if (number === today) {
    return factStateView(model.todayFact, number, model, h)
  }
  if (number > today || number < 1) {
    return messageView(
      'That one isn’t out yet.',
      'Check back on its day.',
      Option.some(todayLink(h)),
      h,
    )
  }
  return factStateView(model.pastFact, number, model, h)
}

// STATS

const statsView = (model: Model, h: H): Html =>
  h.section(
    [h.Class('foot'), h.AriaLabel('Your stats')],
    [
      h.span(
        [],
        [
          h.b(
            [],
            [String(streak(model.progress, todayNumber(model.clock.today)))],
          ),
          ' day streak',
        ],
      ),
      h.span(
        [],
        [h.b([], [String(countGuesses(model.progress, 'Right'))]), ' right'],
      ),
      h.span(
        [],
        [h.b([], [String(countGuesses(model.progress, 'Missed'))]), ' missed'],
      ),
      h.span(
        [h.Class('next')],
        ['Next in ', h.span([], [countdown(model.clock.secondsUntilMidnight)])],
      ),
    ],
  )

// SEASONAL NOTE

const adventNoteView = (model: Model, h: H): Html =>
  Option.match(adventNote(model.clock.today), {
    onNone: () => h.empty,
    onSome: note =>
      h.aside(
        [h.Class('season'), h.AriaLabel('Seasonal')],
        [
          h.b([h.Class('star'), h.AriaHidden(true)], ['✦']),
          h.span([], [note]),
          h.a([h.Href(ADVENT_PATH)], ['Open Advent']),
        ],
      ),
  })

const dayPageView = (number: number, model: Model, h: H): Html =>
  h.div(
    [],
    [
      adventNoteView(model, h),
      editionView(number, model, h),
      statsView(model, h),
      h.p(
        [h.Class('arch-link')],
        [h.a([h.Class('link'), h.Href(archiveRouter())], ['Archives'])],
      ),
    ],
  )

// ARCHIVE

const playedMarkView = (day: DayProgress, h: H): Html =>
  DayProgress.match(day, {
    Untouched: () => h.empty,
    LegacyRevealed: () => h.span([h.Class('mark')], [' Seen']),
    Guessed: ({ choice, answer }) =>
      guessOutcome(choice, answer) === 'Right'
        ? h.span([h.Class('mark is-right')], [' ✓ Right'])
        : h.span([h.Class('mark')], [' ✕ Missed']),
  })

const archiveEntryView = (
  entry: ArchiveEntry,
  progress: Progress,
  h: H,
): Html =>
  h.keyed('li')(
    String(entry.number),
    [],
    [
      h.a(
        [h.Href(editionRouter({ number: entry.number }))],
        [
          h.span([h.Class('n')], [String(entry.number)]),
          h.span([h.Class('t')], [entry.question]),
          h.span(
            [h.Class('d')],
            [
              shortDate(entry.date),
              playedMarkView(dayProgress(progress, entry.number), h),
            ],
          ),
        ],
      ),
    ],
  )

const archiveListView = (model: Model, h: H): Html => {
  if (todayNumber(model.clock.today) <= 1) {
    return h.p(
      [h.Class('empty')],
      ['Nothing here yet. Today’s question moves into the archives tomorrow.'],
    )
  }
  return AsyncData.match(model.archive, {
    onIdle: () => h.empty,
    onLoading: () => h.p([h.Class('empty')], ['Loading…']),
    onRefreshing: archive => searchableEntriesView(archive.entries, model, h),
    onFailure: () =>
      h.div(
        [],
        [
          h.p([h.Class('empty')], ['Couldn’t load the archives.']),
          retryButton(h),
        ],
      ),
    onStale: ({ data }) => searchableEntriesView(data.entries, model, h),
    onSuccess: archive => searchableEntriesView(archive.entries, model, h),
  })
}

const entriesView = (
  entries: ReadonlyArray<ArchiveEntry>,
  progress: Progress,
  h: H,
): Html =>
  h.ol(
    [],
    Array.map(entries, entry => archiveEntryView(entry, progress, h)),
  )

const matchCount = (count: number): string =>
  count === 1 ? '1 match' : `${count} matches`

const archiveSearchView = (count: number, query: string, h: H): Html =>
  h.div(
    [h.Class('arch-search'), h.Role('search')],
    [
      h.input([
        h.Id(ARCHIVE_SEARCH_ID),
        h.Type('search'),
        h.AriaLabel('Search past questions'),
        h.Placeholder('Search past questions'),
        h.Autocomplete('off'),
        h.Spellcheck(false),
        h.Value(query),
        h.OnInput(value => Message.UpdatedArchiveQuery({ value })),
      ]),
      h.span(
        [h.Class('count'), h.Role('status')],
        [isSearching(query) ? matchCount(count) : ''],
      ),
      query === ''
        ? h.empty
        : h.button(
            [
              h.Type('button'),
              h.Class('clear'),
              h.AriaLabel('Clear search'),
              h.OnClick(Message.ClickedClearArchiveQuery()),
            ],
            ['Clear'],
          ),
    ],
  )

const searchableEntriesView = (
  entries: ReadonlyArray<ArchiveEntry>,
  model: Model,
  h: H,
): Html => {
  const query = model.archiveQuery
  const matches = searchEntries(entries, query)
  return h.div(
    [],
    [
      archiveSearchView(matches.length, query, h),
      h.div(
        [
          h.Class(
            isSearching(query) ? 'arch-results is-searching' : 'arch-results',
          ),
        ],
        [
          h.div([h.Id(ARCHIVE_RESULTS_START_ID), h.Class('results-start')]),
          Array.match(matches, {
            onEmpty: () =>
              h.p([h.Class('empty')], [`Nothing matches “${query.trim()}”.`]),
            onNonEmpty: found => entriesView(found, model.progress, h),
          }),
        ],
      ),
    ],
  )
}

const archivePageView = (model: Model, h: H): Html =>
  h.section(
    [h.Class('archive')],
    [
      h.a(
        [h.Class('link back-top'), h.Href(todayRouter())],
        ['Today’s question'],
      ),
      h.h2([h.Class('arch-title')], ['Archives']),
      h.p([h.Class('arch-sub')], ['Every past question. Tap one to read it.']),
      archiveListView(model, h),
    ],
  )

const notFoundView = (h: H): Html =>
  messageView(
    'Nothing here.',
    'That page doesn’t exist.',
    Option.some(todayLink(h)),
    h,
  )

// UPDATE TOAST

const updateToastView = (model: Model, h: H): Html =>
  h.div(
    [h.Class('update-slot'), h.Role('status'), h.AriaLive('polite')],
    [
      AppUpdate.match(model.appUpdate, {
        Current: () => h.empty,
        Dismissed: () => h.empty,
        Available: () =>
          h.div(
            [h.Class('update-toast')],
            [
              h.span(
                [h.Class('update-text')],
                ['A new version of Origin is ready.'],
              ),
              h.span(
                [h.Class('update-actions')],
                [
                  h.button(
                    [
                      h.Type('button'),
                      h.Class('link'),
                      h.OnClick(Message.ClickedReloadForUpdate()),
                    ],
                    ['Reload'],
                  ),
                  h.button(
                    [
                      h.Type('button'),
                      h.Class('later'),
                      h.OnClick(Message.ClickedDismissUpdate()),
                    ],
                    ['Later'],
                  ),
                ],
              ),
            ],
          ),
        Applying: () =>
          h.div(
            [h.Class('update-toast')],
            [h.span([h.Class('update-text')], ['Updating…'])],
          ),
      }),
    ],
  )

// ADVENT

const adventDocument = (page: Advent.Page, model: Model, h: H): Document => ({
  title: Advent.documentTitle(page),
  body: h.div(
    [],
    [
      h.submodel({
        slotId: 'advent',
        model: model.advent,
        view: Advent.view,
        viewInputs: { page, today: model.clock.today },
        toParentMessage: message => Message.GotAdventMessage({ message }),
      }),
      updateToastView(model, h),
    ],
  ),
})

// DOCUMENT

const pageView = (
  maybeNumber: Option.Option<number>,
  content: Html,
  model: Model,
  h: H,
): Html =>
  h.div(
    [],
    [
      h.main([], [headerView(maybeNumber, h), content]),
      updateToastView(model, h),
    ],
  )

export const view = (model: Model, h: H): Document => {
  const today = todayNumber(model.clock.today)
  return AppRoute.match(model.route, {
    Today: () => ({
      title: `Origin No. ${today}`,
      body: pageView(
        Option.some(today),
        dayPageView(today, model, h),
        model,
        h,
      ),
    }),
    Edition: ({ number }) => ({
      title: `Origin No. ${number}`,
      body: pageView(
        Option.liftPredicate(
          number,
          candidate => candidate >= 1 && candidate <= today,
        ),
        dayPageView(number, model, h),
        model,
        h,
      ),
    }),
    Archive: () => ({
      title: 'Origin: Archives',
      body: pageView(Option.none(), archivePageView(model, h), model, h),
    }),
    NotFound: () => ({
      title: 'Origin',
      body: pageView(Option.none(), notFoundView(h), model, h),
    }),
    Advent: () => adventDocument(Advent.Page.Calendar(), model, h),
    AdventDay: ({ day }) => adventDocument(Advent.Page.Day({ day }), model, h),
    AdventArchive: () => adventDocument(Advent.Page.Archive(), model, h),
  })
}
