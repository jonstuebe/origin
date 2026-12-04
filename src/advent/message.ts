import { Schema } from 'effect'
import { defineMessageUnion } from 'foldkit/message'

import { FetchError } from '../domain'
import { AdventDay, AdventIndex } from './domain'

export const Message = defineMessageUnion({
  ClickedOption: { day: Schema.Number, choice: Schema.Number },
  ClickedLockedPocket: { day: Schema.Number },
  ClickedRetryDay: { day: Schema.Number },
  ClickedRetryIndex: {},
  SucceededFetchDay: { adventDay: AdventDay },
  FailedFetchDay: { day: Schema.Number, error: FetchError },
  SucceededFetchIndex: { index: AdventIndex },
  FailedFetchIndex: { error: FetchError },
  CompletedSaveGuesses: {},
  CompletedFocusQuestionTitle: {},
  CompletedScrollToResult: {},
  CompletedWaitBeforeHidingToast: { serial: Schema.Number },
})
export type Message = typeof Message.Type
