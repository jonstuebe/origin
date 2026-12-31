import { Schema } from 'effect'

import * as Advent from './advent'
import { ClockReading } from './clock'
import { AppUpdate, ArchiveAsyncData, FactAsyncData, Progress } from './domain'
import { ShareOutcome } from './message'
import { AppRoute } from './route'

export const Model = Schema.Struct({
  route: AppRoute,
  clock: ClockReading,
  todayFact: FactAsyncData.schema,
  pastFact: FactAsyncData.schema,
  archive: ArchiveAsyncData.schema,
  archiveQuery: Schema.String,
  progress: Progress,
  maybeShareOutcome: Schema.Option(ShareOutcome),
  appUpdate: AppUpdate,
  advent: Advent.Model,
})
export type Model = typeof Model.Type
