import { Option } from 'effect'
import { type Calendar } from 'foldkit'

const DECEMBER = 12
const LAST_POCKET = 24

/** The Advent note shown on Origin pages through December, by the reader's local date. */
export const adventNote = (
  today: Calendar.CalendarDate,
): Option.Option<string> => {
  if (today.month !== DECEMBER) {
    return Option.none()
  }
  return Option.some(
    today.day <= LAST_POCKET
      ? `The Advent calendar is open. Pocket ${today.day} is waiting.`
      : `All ${LAST_POCKET} Advent pockets are open.`,
  )
}

export const ADVENT_PATH = '/advent'
