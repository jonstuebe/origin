import { Array, Number, Option, Order, String, pipe } from 'effect'

import { type ArchiveEntry } from './domain'
import { longDate } from './format'

const COMBINING_MARKS = /\p{M}/gu
const JOINERS = /['’‘-]/g
const SEPARATORS = /[^\p{L}\p{N}]+/u
const DIGITS = /^\d+$/

const MIN_INSIDE_LENGTH = 3
const MIN_ONE_TYPO_LENGTH = 4
const MIN_TWO_TYPO_LENGTH = 8

/** How closely a search term matched a word. Lower is closer. */
const RANK = { Whole: 0, Start: 1, Inside: 2, Typo: 3 } as const

const wordsIn = (text: string): ReadonlyArray<string> =>
  pipe(
    text.normalize('NFD').replace(COMBINING_MARKS, '').toLowerCase(),
    String.split(SEPARATORS),
    Array.filter(String.isNonEmpty),
  )

const searchTerms = (query: string): ReadonlyArray<string> =>
  wordsIn(query.replace(JOINERS, ''))

/** The words an entry can be found by. Hyphenated words count both joined and apart, so “wifi” and “wi fi” both find “Wi-Fi”. */
const entryWords = (entry: ArchiveEntry): ReadonlyArray<string> => {
  const text = `No ${entry.number} ${entry.question} ${longDate(entry.date)}`
  return Array.dedupe([...wordsIn(text.replace(JOINERS, '')), ...wordsIn(text)])
}

type Rows = Readonly<{
  beforePrevious: ReadonlyArray<number>
  previous: ReadonlyArray<number>
}>

const cell = (row: ReadonlyArray<number>, index: number): number =>
  row[index] ?? Infinity

/** The fewest typos (a wrong, missing, extra or swapped letter) that turn `term` into the start of `word`. */
const typosToStartOf = (term: string, word: string): number => {
  const letters = Array.fromIterable(word)
  const firstRow = Array.makeBy(letters.length + 1, index => index)
  const { previous } = Array.reduce<string, Rows>(
    Array.fromIterable(term),
    { beforePrevious: [], previous: firstRow },
    ({ beforePrevious, previous }, termLetter, termIndex) => {
      const row = Array.reduce<string, ReadonlyArray<number>>(
        letters,
        [termIndex + 1],
        (cells, letter, index) => {
          const isSwapped =
            index > 0 &&
            term[termIndex - 1] === letter &&
            letters[index - 1] === termLetter
          return [
            ...cells,
            Math.min(
              cell(cells, index) + 1,
              cell(previous, index + 1) + 1,
              cell(previous, index) + (letter === termLetter ? 0 : 1),
              isSwapped ? cell(beforePrevious, index - 1) + 1 : Infinity,
            ),
          ]
        },
      )
      return { beforePrevious: previous, previous: row }
    },
  )
  return Math.min(...previous)
}

const typosAllowed = (term: string): number => {
  if (DIGITS.test(term) || term.length < MIN_ONE_TYPO_LENGTH) {
    return 0
  }
  return term.length < MIN_TWO_TYPO_LENGTH ? 1 : 2
}

type RankWord = (term: string, word: string) => Option.Option<number>

const rankAsTyped: RankWord = (term, word) => {
  if (word === term) {
    return Option.some(RANK.Whole)
  }
  if (word.startsWith(term)) {
    return Option.some(RANK.Start)
  }
  return term.length >= MIN_INSIDE_LENGTH && word.includes(term)
    ? Option.some(RANK.Inside)
    : Option.none()
}

const rankWithTypos: RankWord = (term, word) =>
  Option.orElse(rankAsTyped(term, word), () => {
    const allowed = typosAllowed(term)
    return allowed > 0 && typosToStartOf(term, word) <= allowed
      ? Option.some(RANK.Typo)
      : Option.none()
  })

const rankEntry =
  (terms: ReadonlyArray<string>, rankWord: RankWord) =>
  (entry: ArchiveEntry): Option.Option<number> => {
    const words = entryWords(entry)
    return pipe(
      terms,
      Array.map(term =>
        pipe(
          words,
          Array.map(word => rankWord(term, word)),
          Array.getSomes,
          Array.match({
            onEmpty: () => Option.none<number>(),
            onNonEmpty: ranks => Option.some(Array.min(ranks, Order.Number)),
          }),
        ),
      ),
      Option.all,
      Option.map(Number.sumAll),
    )
  }

type RankedEntry = Readonly<{ entry: ArchiveEntry; rank: number }>

const byRank = Order.mapInput(Order.Number, ({ rank }: RankedEntry) => rank)

const rankedEntries = (
  entries: ReadonlyArray<ArchiveEntry>,
  terms: ReadonlyArray<string>,
  rankWord: RankWord,
): ReadonlyArray<ArchiveEntry> => {
  const rank = rankEntry(terms, rankWord)
  return pipe(
    entries,
    Array.map(entry => Option.map(rank(entry), rank => ({ entry, rank }))),
    Array.getSomes,
    Array.sort(byRank),
    Array.map(({ entry }) => entry),
  )
}

/** True when a query has something to search for, not just spaces or punctuation. */
export const isSearching = (query: string): boolean =>
  Array.isReadonlyArrayNonEmpty(searchTerms(query))

/**
 * The entries matching every word of `query` by question, number or date,
 * closest first and otherwise in their original order. Typos are only forgiven
 * when nothing matches as typed. A blank query keeps every entry.
 */
export const searchEntries = (
  entries: ReadonlyArray<ArchiveEntry>,
  query: string,
): ReadonlyArray<ArchiveEntry> => {
  const terms = searchTerms(query)
  if (Array.isReadonlyArrayEmpty(terms)) {
    return entries
  }
  return Array.match(rankedEntries(entries, terms, rankAsTyped), {
    onEmpty: () => rankedEntries(entries, terms, rankWithTypos),
    onNonEmpty: matches => matches,
  })
}
