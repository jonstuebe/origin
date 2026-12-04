import { type CalendarDay, dateForEdition, toDateKey } from '../shared/edition'

/** One day's fact as stored in `facts.json`, in publishing order. */
export interface StoredFact {
  readonly question: string
  readonly headline: string
  readonly body: string
}

/** One fact's four options and the index of the right one, as stored in `choices.json` (entry n belongs to fact n). */
export interface StoredChoices {
  readonly options: ReadonlyArray<string>
  readonly answer: number
}

/** A fact with its choices, the shape the Worker serves from. */
export type ServedFact = StoredFact & StoredChoices

/** A published fact, as `GET /api/fact/:number` returns it. */
export interface PublishedFact extends ServedFact {
  readonly number: number
  readonly date: string
}

export const CHOICE_COUNT = 4

const isChoicesEntry = (entry: unknown): entry is StoredChoices => {
  if (typeof entry !== 'object' || entry === null) {
    return false
  }
  const { options, answer } = entry as Record<string, unknown>
  return (
    Array.isArray(options) &&
    options.length === CHOICE_COUNT &&
    options.every(
      option => typeof option === 'string' && option.trim() !== '',
    ) &&
    Number.isInteger(answer) &&
    (answer as number) >= 0 &&
    (answer as number) < CHOICE_COUNT
  )
}

/** Everything wrong with `choices.json` against `facts.json`. Empty when every fact has a well-formed entry. */
export const choicesProblems = (
  factCount: number,
  choices: unknown,
): ReadonlyArray<string> => {
  if (!Array.isArray(choices)) {
    return ['choices.json must be a JSON array.']
  }
  const countProblem =
    choices.length < factCount
      ? [
          `choices.json has ${choices.length} entries but facts.json has ${factCount}. Every fact needs a choices entry.`,
        ]
      : []
  const entryProblems = choices.flatMap((entry, index) =>
    isChoicesEntry(entry)
      ? []
      : [
          `choices.json entry ${index + 1} (edition No. ${index + 1}) needs { "options": [${CHOICE_COUNT} non-empty strings], "answer": 0-${CHOICE_COUNT - 1} }.`,
        ],
  )
  return [...countProblem, ...entryProblems]
}

/** Pairs each fact with its choices by position. Facts without choices are left out, so they are never served. */
export const withChoices = (
  facts: ReadonlyArray<StoredFact>,
  choices: ReadonlyArray<StoredChoices>,
): ReadonlyArray<ServedFact> =>
  facts.flatMap((fact, index) => {
    const entry = choices[index]
    return entry
      ? [
          {
            question: fact.question,
            headline: fact.headline,
            body: fact.body,
            options: entry.options,
            answer: entry.answer,
          },
        ]
      : []
  })

/** A past edition's question, as `GET /api/archive/:number` lists it. */
export interface ArchiveEntry {
  readonly number: number
  readonly date: string
  readonly question: string
}

const HOUR_MS = 3_600_000
const EARLIEST_UTC_OFFSET_HOURS = 14

/**
 * True once the edition's date has begun somewhere on Earth. The earliest
 * time zone is UTC+14, so a date starts 14 hours before its UTC midnight.
 */
export const isPublished = (number: number, now: number): boolean => {
  const { year, month, day }: CalendarDay = dateForEdition(number)
  return (
    now >= Date.UTC(year, month - 1, day) - EARLIEST_UTC_OFFSET_HOURS * HOUR_MS
  )
}

/** The fact for an edition, or null before launch, after the list runs out, or before it is published. */
export const publishedFact = (
  facts: ReadonlyArray<ServedFact>,
  number: number,
  now: number,
): PublishedFact | null => {
  const fact = facts[number - 1]
  if (number < 1 || !fact || !isPublished(number, now)) {
    return null
  }
  return {
    number,
    date: toDateKey(dateForEdition(number)),
    question: fact.question,
    options: fact.options,
    answer: fact.answer,
    headline: fact.headline,
    body: fact.body,
  }
}

/** Questions for every edition before `number`, newest first. Null when `number` itself isn't out yet. */
export const archiveBefore = (
  facts: ReadonlyArray<StoredFact>,
  number: number,
  now: number,
): ReadonlyArray<ArchiveEntry> | null => {
  if (number < 1 || !isPublished(number, now)) {
    return null
  }
  const count = Math.min(number - 1, facts.length)
  return Array.from({ length: count }, (_, index) => {
    const entryNumber = count - index
    return {
      number: entryNumber,
      date: toDateKey(dateForEdition(entryNumber)),
      question: facts[entryNumber - 1]!.question,
    }
  })
}
