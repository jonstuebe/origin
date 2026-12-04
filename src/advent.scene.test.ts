import { Option } from 'effect'
import { Scene, Story } from 'foldkit'
import { modifyFields } from 'foldkit/struct'
import { fromString } from 'foldkit/url'
import { describe, expect, test } from 'vitest'

import * as Advent from './advent'
import { day3, dec3 } from './advent/advent.fixture'
import { FetchAdventDay } from './advent/command'
import { Message as AdventMessage } from './advent/message'
import { emptyProgress } from './domain'
import { Message, init, update, view } from './main'
import { modelWith } from './main.fixture'
import { AppRoute, urlToAppRoute } from './route'

const url = (path: string) =>
  Option.getOrThrowWith(
    fromString(`https://origin.test${path}`),
    () => new Error(`Failed to parse url: ${path}`),
  )

const clockOnDec3 = { today: dec3, secondsUntilMidnight: 3600 }

describe('advent routes', () => {
  test('parse /advent, /advent/:day and /advent/archive', () => {
    expect(urlToAppRoute(url('/advent'))).toEqual(AppRoute.Advent())
    expect(urlToAppRoute(url('/advent/3'))).toEqual(
      AppRoute.AdventDay({ day: 3 }),
    )
    expect(urlToAppRoute(url('/advent/archive'))).toEqual(
      AppRoute.AdventArchive(),
    )
  })

  test('opening /advent/2 on December 3 fetches that pocket', () => {
    const init_ = init(
      {
        clock: clockOnDec3,
        progress: emptyProgress,
        adventProgress: Advent.emptyAdventProgress,
      },
      url('/advent/2'),
    )
    expect(
      (init_.commands ?? []).map(({ name, args }) => ({ name, args })),
    ).toContainEqual({ name: FetchAdventDay.name, args: { day: 2 } })
  })
})

describe('advent page', () => {
  const onDec3 = modifyFields(modelWith({ route: AppRoute.Advent() }), {
    clock: () => clockOnDec3,
  })

  test('the calendar folds a fetched pocket into the page and names the tab', () => {
    Scene.scene(
      { update, view },
      Scene.given(onDec3),
      Scene.expect(Scene.text('Unpicking the stitches…')).toExist(),
      Scene.expect(Scene.role('link', { name: '← Origin daily' })).toHaveAttr(
        'href',
        '/',
      ),
    )
    Story.story(
      update,
      Story.given(onDec3),
      Story.message(
        Message.GotAdventMessage({
          message: AdventMessage.SucceededFetchDay({ adventDay: day3 }),
        }),
      ),
      Story.model(model => {
        expect(model.advent.days['3']?._tag).toBe('Success')
      }),
    )
  })

  test('advent pages are titled Christmas Origin, and day pages by date', () => {
    expect(Advent.documentTitle(Advent.Page.Calendar())).toBe(
      'Christmas Origin',
    )
    expect(Advent.documentTitle(Advent.Page.Archive())).toBe('Christmas Origin')
    expect(Advent.documentTitle(Advent.Page.Day({ day: 2 }))).toBe(
      'Christmas Origin: December 2',
    )
  })
})
