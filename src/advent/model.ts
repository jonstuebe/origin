import { Schema } from 'effect'

import { AdventProgress, DayAsyncData, IndexAsyncData, Toast } from './domain'

export const Model = Schema.Struct({
  progress: AdventProgress,
  days: Schema.Record(Schema.String, DayAsyncData.schema),
  index: IndexAsyncData.schema,
  toast: Toast,
})
export type Model = typeof Model.Type
