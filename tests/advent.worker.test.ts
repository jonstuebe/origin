import { describe, expect, test } from 'vitest'

import {
  type StoredAdventDay,
  handleAdvent,
  isPocketOpen,
  openedDay,
  openedEntries,
} from '../worker/advent'
import adventData from '../worker/advent-2026.json'
import worker from '../worker/index'

const DAYS: ReadonlyArray<StoredAdventDay> = Array.from(
  { length: 24 },
  (_, index) => ({
    day: index + 1,
    category: 'Traditions',
    question: `Question ${index + 1}?`,
    options: ['A', 'B', 'C', 'D'],
    answer: index % 4,
    story: [`Story ${index + 1}.`],
  }),
)

const HOUR = 3_600_000
const utc = (iso: string): number => Date.parse(iso)
const dec4StartsInUtcPlus14 = utc('2026-12-04T00:00:00Z') - 14 * HOUR
const get = (path: string, now: number, method = 'GET') =>
  handleAdvent(new Request(`https://origin.test${path}`, { method }), now, DAYS)

describe('isPocketOpen', () => {
  test('day 3 is open from the instant December 3 begins in UTC+14', () => {
    const dec3 = utc('2026-12-03T00:00:00Z') - 14 * HOUR
    expect(isPocketOpen(3, dec3 - 1)).toBe(false)
    expect(isPocketOpen(3, dec3)).toBe(true)
  })

  test('day 4 stays shut until UTC+14 midnight of December 4', () => {
    expect(isPocketOpen(4, dec4StartsInUtcPlus14 - 1)).toBe(false)
    expect(isPocketOpen(4, dec4StartsInUtcPlus14)).toBe(true)
  })

  test('days outside 1 to 24 never open', () => {
    const later = utc('2027-06-01T00:00:00Z')
    expect(isPocketOpen(0, later)).toBe(false)
    expect(isPocketOpen(25, later)).toBe(false)
  })
})

describe('openedDay', () => {
  test('returns the pocket with its year and date', () => {
    expect(openedDay(DAYS, 3, utc('2026-12-03T12:00:00Z'))).toEqual({
      year: 2026,
      date: '2026-12-03',
      day: 3,
      category: 'Traditions',
      question: 'Question 3?',
      options: ['A', 'B', 'C', 'D'],
      answer: 2,
      story: ['Story 3.'],
    })
  })

  test('refuses a pocket that has not opened', () => {
    expect(openedDay(DAYS, 4, dec4StartsInUtcPlus14 - 1)).toBeNull()
  })
})

describe('openedEntries', () => {
  test('lists only opened pockets, without answers or stories', () => {
    expect(openedEntries(DAYS, dec4StartsInUtcPlus14 - 1)).toEqual([
      { day: 1, category: 'Traditions', question: 'Question 1?' },
      { day: 2, category: 'Traditions', question: 'Question 2?' },
      { day: 3, category: 'Traditions', question: 'Question 3?' },
    ])
  })

  test('lists nothing before December 1 begins anywhere', () => {
    expect(openedEntries(DAYS, utc('2026-11-30T09:00:00Z'))).toEqual([])
  })
})

describe('handleAdvent', () => {
  const now = dec4StartsInUtcPlus14 - 1

  test('GET /api/advent/3 serves day 3 with caching', async () => {
    const response = get('/api/advent/3', now)!
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=3600')
    expect(await response.json()).toMatchObject({
      year: 2026,
      day: 3,
      date: '2026-12-03',
      answer: 2,
    })
  })

  test('GET /api/advent/4 404s just before December 4 begins in UTC+14', async () => {
    const response = get('/api/advent/4', now)!
    expect(response.status).toBe(404)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(JSON.stringify(await response.json())).not.toContain('Question 4')
    expect(get('/api/advent/4', dec4StartsInUtcPlus14)!.status).toBe(200)
  })

  test('days 0 and 25 404', () => {
    const later = utc('2027-01-10T00:00:00Z')
    expect(get('/api/advent/0', later)!.status).toBe(404)
    expect(get('/api/advent/25', later)!.status).toBe(404)
  })

  test('GET /api/advent lists only the opened days', async () => {
    const response = get('/api/advent', now)!
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body).toEqual({
      year: 2026,
      entries: [
        { day: 1, category: 'Traditions', question: 'Question 1?' },
        { day: 2, category: 'Traditions', question: 'Question 2?' },
        { day: 3, category: 'Traditions', question: 'Question 3?' },
      ],
    })
    expect(JSON.stringify(body)).not.toContain('Question 4')
  })

  test('rejects other methods and leaves other paths to the caller', () => {
    expect(get('/api/advent/3', now, 'POST')!.status).toBe(405)
    expect(get('/api/advent/abc', now)!.status).toBe(404)
    expect(get('/api/fact/1', now)).toBeNull()
    expect(get('/api/adventure', now)).toBeNull()
  })

  test('the Worker routes /api/advent before the fact routes', async () => {
    const response = worker.fetch(new Request('https://origin.test/api/advent'))
    expect(response.status).toBe(200)
    expect(await response.json()).toHaveProperty('year', 2026)
  })
})

describe('advent-2026.json', () => {
  test('has 24 days in order, each with four options and a valid answer', () => {
    expect(adventData.map(({ day }) => day)).toEqual(
      Array.from({ length: 24 }, (_, index) => index + 1),
    )
    adventData.forEach(({ options, answer, story }) => {
      expect(options).toHaveLength(4)
      expect(answer).toBeGreaterThanOrEqual(0)
      expect(answer).toBeLessThan(4)
      expect(story.length).toBeGreaterThan(0)
    })
  })

  test('uses curly quotes and apostrophes', () => {
    expect(JSON.stringify(adventData)).not.toMatch(/'|\\"/)
  })
})
