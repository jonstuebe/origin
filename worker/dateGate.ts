import { type CalendarDay } from '../shared/edition'

const HOUR_MS = 3_600_000
const EARLIEST_UTC_OFFSET_HOURS = 14

/**
 * True once a calendar date has begun somewhere on Earth. The earliest time
 * zone is UTC+14, so a date starts 14 hours before its UTC midnight.
 */
export const hasBegunSomewhere = (
  { year, month, day }: CalendarDay,
  now: number,
): boolean =>
  now >= Date.UTC(year, month - 1, day) - EARLIEST_UTC_OFFSET_HOURS * HOUR_MS
