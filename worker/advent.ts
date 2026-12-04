import {
  ADVENT_YEAR,
  POCKET_COUNT,
  isPocketDay,
  pocketDate,
} from '../shared/advent'
import { toDateKey } from '../shared/edition'
import adventData from './advent-2026.json'
import { hasBegunSomewhere } from './dateGate'

/** One December day as stored in `advent-2026.json`. */
export interface StoredAdventDay {
  readonly day: number
  readonly category: string
  readonly question: string
  readonly options: ReadonlyArray<string>
  readonly answer: number
  readonly story: ReadonlyArray<string>
}

/** An opened pocket, as `GET /api/advent/:day` returns it. */
export interface OpenedAdventDay extends StoredAdventDay {
  readonly year: number
  readonly date: string
}

/** An opened pocket's question, as `GET /api/advent` lists it. */
export interface AdventEntry {
  readonly day: number
  readonly category: string
  readonly question: string
}

const ADVENT_DAYS: ReadonlyArray<StoredAdventDay> = adventData
const INDEX_ROUTE = /^\/api\/advent\/?$/
const DAY_ROUTE = /^\/api\/advent\/(\d{1,2})$/
const ADVENT_PREFIX = /^\/api\/advent(\/|$)/

/** True once December `day` has begun somewhere on Earth (UTC+14 is first). */
export const isPocketOpen = (day: number, now: number): boolean =>
  isPocketDay(day) && hasBegunSomewhere(pocketDate(day), now)

/** The pocket for `day`, or null when it is out of range or not open yet. */
export const openedDay = (
  days: ReadonlyArray<StoredAdventDay>,
  day: number,
  now: number,
): OpenedAdventDay | null => {
  const stored = days.find(candidate => candidate.day === day)
  if (!stored || !isPocketOpen(day, now)) {
    return null
  }
  return { year: ADVENT_YEAR, date: toDateKey(pocketDate(day)), ...stored }
}

/** Questions for every pocket that has opened, December 1 first. */
export const openedEntries = (
  days: ReadonlyArray<StoredAdventDay>,
  now: number,
): ReadonlyArray<AdventEntry> =>
  [...days]
    .sort((a, b) => a.day - b.day)
    .filter(({ day }) => day <= POCKET_COUNT && isPocketOpen(day, now))
    .map(({ day, category, question }) => ({ day, category, question }))

/**
 * Serves `GET /api/advent` and `GET /api/advent/:day`, or returns null for any
 * other path so the caller can route it. A pocket stays private until its
 * December date has begun somewhere.
 */
export const handleAdvent = (
  request: Request,
  now: number,
  days: ReadonlyArray<StoredAdventDay> = ADVENT_DAYS,
): Response | null => {
  const { pathname } = new URL(request.url)
  if (!ADVENT_PREFIX.test(pathname)) {
    return null
  }
  const dayMatch = DAY_ROUTE.exec(pathname)
  const isIndex = INDEX_ROUTE.test(pathname)
  if (!dayMatch && !isIndex) {
    return json({ error: 'Not found' }, 404)
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return json({ error: 'Method not allowed' }, 405, { Allow: 'GET, HEAD' })
  }

  if (dayMatch) {
    const opened = openedDay(days, Number(dayMatch[1]), now)
    return opened
      ? json(opened, 200, { 'Cache-Control': 'public, max-age=3600' })
      : json({ error: 'That pocket is still sewn shut' }, 404)
  }

  return json({ year: ADVENT_YEAR, entries: openedEntries(days, now) }, 200, {
    'Cache-Control': 'public, max-age=600',
  })
}

const json = (
  body: unknown,
  status: number,
  headers: Record<string, string> = {},
): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...(status === 200 ? {} : { 'Cache-Control': 'no-store' }),
      ...headers,
    },
  })
