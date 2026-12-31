import { describe, expect, test } from 'vitest'

import { archiveOnNov25 } from './main.fixture'
import { searchEntries } from './search'

const { entries } = archiveOnNov25

const found = (query: string): ReadonlyArray<number> =>
  searchEntries(entries, query).map(({ number }) => number)

describe('searchEntries', () => {
  test('keeps every entry for a blank query', () => {
    expect(searchEntries(entries, ' ? ')).toEqual(entries)
  })

  test.each([
    ['a word as it is being typed', 'nightm', [8]],
    ['letters inside a word', 'board', [2]],
    ['a swapped letter', 'nihgtmare', [8]],
    ['a missing letter', 'onon', [20]],
    ['two typos in a long word', 'dashbaord', [2]],
    ['a word without its apostrophe', 'ships', [1]],
    ['a joined hyphenated word', 'wifi', [18]],
    ['a split hyphenated word', 'wi fi', [18]],
    ['any case and accents', 'DÉNIM', [14]],
    ['a date', 'nov 18', [14, 18]],
  ])('finds %s', (_, query, numbers) => {
    expect([...found(query)].sort()).toEqual([...numbers].sort())
  })

  test('needs every word to match', () => {
    expect(found('called')).toEqual([14, 8, 2])
    expect(found('called dream')).toEqual([8])
  })

  test('puts closer matches first', () => {
    expect(found('2')).toEqual([2, 20, 18])
  })

  test('only forgives typos when nothing matches as typed', () => {
    const clockAndBlock = [
      { number: 2, date: '2026-11-06', question: 'What is a block?' },
      { number: 1, date: '2026-11-05', question: 'What is a clock?' },
    ]
    expect(searchEntries(clockAndBlock, 'clock')).toEqual([clockAndBlock[1]])
    expect(searchEntries(clockAndBlock, 'flock')).toEqual(clockAndBlock)
  })

  test('does not guess at short words or numbers', () => {
    expect(found('czr')).toEqual([])
    expect(found('2027')).toEqual([])
  })
})
