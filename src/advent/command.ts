import { Duration, Effect, Option, Schema } from 'effect'
import { HttpClient, HttpClientRequest } from 'effect/http'
import { KeyValueStore } from 'effect/persistence'
import { Command, Dom, Http } from 'foldkit'

import { BrowserKeyValueStore } from '@effect/platform-browser'

import { ADVENT_YEAR } from '../../shared/advent'
import { FetchError } from '../domain'
import {
  AdventDay,
  AdventIndex,
  AdventProgress,
  AdventProgressJsonString,
  emptyAdventProgress,
} from './domain'
import { Message } from './message'

/** Guesses live apart from the daily fact's `origin:v1`. */
export const GUESSES_STORAGE_KEY = `origin:advent:${ADVENT_YEAR}`

export const QUESTION_TITLE_ID = 'advent-q-title'
export const RESULT_ID = 'advent-result'

const TOAST_DURATION = Duration.millis(2600)
const NOT_FOUND = 404

const isFetchError = Schema.is(FetchError)

const getJson = <A>(path: string, schema: Schema.Codec<A>) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient
    const response = yield* client.execute(HttpClientRequest.get(path))
    if (response.status === NOT_FOUND) {
      return yield* Effect.fail(FetchError.NotPublished())
    }
    if (response.status !== 200) {
      return yield* Effect.fail(FetchError.Unreachable())
    }
    return yield* Schema.decodeUnknownEffect(schema)(yield* response.json)
  }).pipe(
    Effect.mapError(error =>
      isFetchError(error) ? error : FetchError.Unreachable(),
    ),
    Effect.provide(Http.layer),
  )

/** Decodes saved guesses, falling back to none when they're missing or unreadable. */
export const decodeSavedGuesses = (
  maybeJson: Option.Option<string>,
): Effect.Effect<AdventProgress> =>
  Effect.fromOption(maybeJson).pipe(
    Effect.flatMap(Schema.decodeEffect(AdventProgressJsonString)),
    Effect.catch(() => Effect.succeed(emptyAdventProgress)),
  )

/** The reader's saved guesses, read once at boot. */
export const savedGuesses: Effect.Effect<AdventProgress> = Effect.gen(
  function* () {
    const store = yield* KeyValueStore.KeyValueStore
    return Option.fromNullishOr(yield* store.get(GUESSES_STORAGE_KEY))
  },
).pipe(
  Effect.catch(() => Effect.succeed(Option.none<string>())),
  Effect.flatMap(decodeSavedGuesses),
  Effect.provide(BrowserKeyValueStore.layerLocalStorage),
)

export const FetchAdventDay = Command.define('FetchAdventDay', {
  args: { day: Schema.Number },
  messages: [Message.SucceededFetchDay, Message.FailedFetchDay],
  execute: ({ day }) =>
    getJson(`/api/advent/${day}`, AdventDay).pipe(
      Effect.match({
        onFailure: error => Message.FailedFetchDay({ day, error }),
        onSuccess: adventDay => Message.SucceededFetchDay({ adventDay }),
      }),
    ),
})

export const FetchAdventIndex = Command.define('FetchAdventIndex', {
  messages: [Message.SucceededFetchIndex, Message.FailedFetchIndex],
  execute: getJson('/api/advent', AdventIndex).pipe(
    Effect.match({
      onFailure: error => Message.FailedFetchIndex({ error }),
      onSuccess: index => Message.SucceededFetchIndex({ index }),
    }),
  ),
})

export const SaveGuesses = Command.define('SaveGuesses', {
  args: { progress: AdventProgress },
  messages: [Message.CompletedSaveGuesses],
  execute: ({ progress }) =>
    Effect.gen(function* () {
      const store = yield* KeyValueStore.KeyValueStore
      const encoded = yield* Schema.encodeEffect(AdventProgressJsonString)(
        progress,
      )
      yield* store.set(GUESSES_STORAGE_KEY, encoded)
      return Message.CompletedSaveGuesses()
    }).pipe(
      Effect.catch(() => Effect.succeed(Message.CompletedSaveGuesses())),
      Effect.provide(BrowserKeyValueStore.layerLocalStorage),
    ),
})

export const FocusQuestionTitle = Command.define('FocusQuestionTitle', {
  messages: [Message.CompletedFocusQuestionTitle],
  execute: Dom.focus(`#${QUESTION_TITLE_ID}`, { preventScroll: true }).pipe(
    Effect.ignore,
    Effect.as(Message.CompletedFocusQuestionTitle()),
  ),
})

export const ScrollToResult = Command.define('ScrollToResult', {
  messages: [Message.CompletedScrollToResult],
  execute: Dom.scrollIntoViewAfterPaint(`#${RESULT_ID}`, {
    block: 'center',
  }).pipe(Effect.ignore, Effect.as(Message.CompletedScrollToResult())),
})

export const WaitBeforeHidingToast = Command.define('WaitBeforeHidingToast', {
  args: { serial: Schema.Number },
  messages: [Message.CompletedWaitBeforeHidingToast],
  execute: ({ serial }) =>
    Effect.sleep(TOAST_DURATION).pipe(
      Effect.as(Message.CompletedWaitBeforeHidingToast({ serial })),
    ),
})
