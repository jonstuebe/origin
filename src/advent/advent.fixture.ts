import { type Calendar } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import {
  type AdventDay,
  type AdventProgress,
  DayAsyncData,
  emptyAdventProgress,
} from './domain'
import { type Model } from './model'
import { init } from './update'

export const dec3: Calendar.CalendarDate = { year: 2026, month: 12, day: 3 }

export const day3: AdventDay = {
  year: 2026,
  day: 3,
  date: '2026-12-03',
  category: 'Santa',
  question: 'Did Coca-Cola make Santa’s suit red?',
  options: [
    'Yes, Coke’s 1931 ads turned him red',
    'No, Disney changed it in the 1930s',
    'No, it came from Dutch navy uniforms',
    'No, Santa was wearing red decades earlier',
  ],
  answer: 3,
  story: ['Red-suited Santas came first.', 'Coke made one version stick.'],
}

/** Advent with day 3 loaded, as if the reader opened today’s pocket. */
export const adventWith = (
  progress: AdventProgress = emptyAdventProgress,
): Model =>
  modifyFields(init(progress), {
    days: () => ({ '3': DayAsyncData.Success({ data: day3 }) }),
  })
