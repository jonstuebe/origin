import { type CalendarDay } from './edition'

/** The December whose pockets `worker/advent-2026.json` fills. */
export const ADVENT_YEAR = 2026

/** Pockets in the calendar: December 1 to 24. */
export const POCKET_COUNT = 24

/** The calendar day a pocket opens on. */
export const pocketDate = (day: number): CalendarDay => ({
  year: ADVENT_YEAR,
  month: 12,
  day,
})

/** True when `day` names one of the calendar's pockets. */
export const isPocketDay = (day: number): boolean =>
  Number.isInteger(day) && day >= 1 && day <= POCKET_COUNT

/**
 * How many pockets are open on a local date: December 1 to 24 open one a day,
 * the rest of December and the following January keep all 24 open, and any
 * other date opens none.
 */
export const openPocketCount = ({ year, month, day }: CalendarDay): number => {
  if (year === ADVENT_YEAR && month === 12) {
    return Math.min(day, POCKET_COUNT)
  }
  if (year === ADVENT_YEAR + 1 && month === 1) {
    return POCKET_COUNT
  }
  return 0
}
