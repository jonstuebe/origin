import { DayProgress, type Fact, guessOutcome } from './domain'

export const SITE_URL = 'https://origin.jonstuebe.com'

/** The spoiler-free text a reader shares: the question, whether they guessed it and their streak, never the answer. */
export const shareText = (
  fact: Fact,
  day: DayProgress,
  streakDays: number,
): string =>
  [
    `Origin No. ${fact.number}`,
    fact.question,
    DayProgress.match(day, {
      Untouched: () => 'Read today’s origin',
      LegacyRevealed: () => 'Read today’s origin',
      Guessed: ({ choice, answer }) =>
        guessOutcome(choice, answer) === 'Right'
          ? 'Guessed it ✓'
          : 'Missed it ✗',
    }),
    `Streak: ${streakDays}`,
    SITE_URL,
  ].join('\n')
