import { Array, Option, Record } from 'effect'
import { AsyncData, Calendar, Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import {
  FetchAdventDay,
  FetchAdventIndex,
  FocusQuestionTitle,
  SaveGuesses,
  ScrollToResult,
  WaitBeforeHidingToast,
} from './command'
import {
  type AdventProgress,
  DayAsyncData,
  DayGuess,
  type DayState,
  IndexAsyncData,
  Page,
  Toast,
  dayGuess,
  openCount,
  openDayFor,
  withGuess,
} from './domain'
import { Message } from './message'
import { type Model } from './model'

type UpdateReturn = Update.Return<Model, Message>
type Step = Update.Step<Model, Message>

/** What the calendar needs to know about where the reader is and when. */
export type PageInput = Readonly<{
  page: Page
  today: Calendar.CalendarDate
}>

// INIT

export const init = (progress: AdventProgress): Model => ({
  progress,
  days: {},
  index: IndexAsyncData.Idle(),
  toast: Toast.Hidden(),
})

// LOAD

const dayState = (model: Model, day: number): DayState =>
  AsyncData.fromOptionOrIdle(Record.get(model.days, String(day)))

const setDayState = (model: Model, day: number, state: DayState): Model =>
  modifyFields(model, { days: days => Record.set(days, String(day), state) })

const loadDay =
  (day: number): Step =>
  model => {
    const state = dayState(model, day)
    if (AsyncData.hasData(state) || AsyncData.isPending(state)) {
      return { model }
    }
    return {
      model: setDayState(model, day, DayAsyncData.Loading()),
      commands: [FetchAdventDay({ day })],
    }
  }

const loadIndex =
  (opened: number): Step =>
  model => {
    const isCurrent = Option.exists(
      AsyncData.getData(model.index),
      index => index.entries.length >= opened,
    )
    if (isCurrent || AsyncData.isPending(model.index)) {
      return { model }
    }
    return {
      model: modifyFields(model, { index: () => IndexAsyncData.Loading() }),
      commands: [FetchAdventIndex()],
    }
  }

const keepModel: Step = model => ({ model })

/** Loads whatever a page shows that isn't loaded yet. Locked pockets are never requested. */
export const loadForPage = (
  model: Model,
  { page, today }: PageInput,
): UpdateReturn =>
  Page.match<Step>(page, {
    Calendar: () =>
      Option.match(openDayFor(page, today), {
        onNone: () => keepModel,
        onSome: loadDay,
      }),
    Day: () =>
      Option.match(openDayFor(page, today), {
        onNone: () => keepModel,
        onSome: loadDay,
      }),
    Archive: () => loadIndex(openCount(today)),
  })(model)

// UPDATE

const guess = (model: Model, day: number, choice: number): UpdateReturn => {
  const maybeAnswer = Option.flatMap(
    AsyncData.getData(dayState(model, day)),
    adventDay =>
      Option.liftPredicate(
        adventDay.answer,
        () => choice >= 0 && choice < Array.length(adventDay.options),
      ),
  )
  const isUntouched = DayGuess.guards.Untouched(dayGuess(model.progress, day))
  return Option.match(maybeAnswer, {
    onNone: () => ({ model }),
    onSome: answer => {
      if (!isUntouched) {
        return { model }
      }
      const progress = withGuess(
        model.progress,
        day,
        DayGuess.Guessed({ choice, answer }),
      )
      return {
        model: modifyFields(model, { progress: () => progress }),
        commands: [
          SaveGuesses({ progress }),
          FocusQuestionTitle(),
          ScrollToResult(),
        ],
      }
    },
  })
}

const nextToastSerial = (toast: Toast): number =>
  Toast.match(toast, {
    Hidden: () => 1,
    LockedPocket: ({ serial }) => serial + 1,
  })

export const update = (model: Model, message: Message) =>
  Message.match<UpdateReturn>(message, {
    ClickedOption: ({ day, choice }) => guess(model, day, choice),

    ClickedLockedPocket: ({ day }) => {
      const serial = nextToastSerial(model.toast)
      return {
        model: modifyFields(model, {
          toast: () => Toast.LockedPocket({ day, serial }),
        }),
        commands: [WaitBeforeHidingToast({ serial })],
      }
    },

    CompletedWaitBeforeHidingToast: ({ serial }) => {
      const isCurrentToast = Toast.match(model.toast, {
        Hidden: () => false,
        LockedPocket: toast => toast.serial === serial,
      })
      return isCurrentToast
        ? { model: modifyFields(model, { toast: () => Toast.Hidden() }) }
        : { model }
    },

    ClickedRetryDay: ({ day }) => ({
      model: setDayState(model, day, DayAsyncData.Loading()),
      commands: [FetchAdventDay({ day })],
    }),

    ClickedRetryIndex: () => ({
      model: modifyFields(model, { index: () => IndexAsyncData.Loading() }),
      commands: [FetchAdventIndex()],
    }),

    SucceededFetchDay: ({ adventDay }) => ({
      model: setDayState(
        model,
        adventDay.day,
        DayAsyncData.Success({ data: adventDay }),
      ),
    }),

    FailedFetchDay: ({ day, error }) => ({
      model: setDayState(model, day, DayAsyncData.Failure({ error })),
    }),

    SucceededFetchIndex: ({ index }) => ({
      model: modifyFields(model, {
        index: () => IndexAsyncData.Success({ data: index }),
      }),
    }),

    FailedFetchIndex: ({ error }) => ({
      model: modifyFields(model, {
        index: () => IndexAsyncData.Failure({ error }),
      }),
    }),

    CompletedSaveGuesses: () => ({ model }),
    CompletedFocusQuestionTitle: () => ({ model }),
    CompletedScrollToResult: () => ({ model }),
  })
