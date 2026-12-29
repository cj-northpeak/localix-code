/**
 * An agent's call to an app goes from Localix Code's window to the page of the window over other apps and its
 * answer back; the questions that page's hands put stand in both; and an app opened in the chat the person is
 * at takes the chat along, once in a turn.
 */
import { expect, test } from 'bun:test'

import { setWing } from '@localix-code/ui'
import type { HandsAskTold, PageStore, WingPlace } from '@localix-code/ui'
import { setPreference } from '@localix-code/ui/catalog'

import type { AppCall } from '../src/host/spot/app-line.ts'
import { appsAsked, appsDone } from '../src/host/spot/app-line.ts'
import { appTools, opensApp } from '../src/host/spot/app-tool.ts'
import { channels } from '../../../packages/ui/tests/support/channel.ts'

const CALL: AppCall = { chat: 'c1', folder: '/w/shop', seen: true, input: { action: 'list' } }
const ASK: HandsAskTold = { chat: 'c1', words: 'Press “Send” in Mail?', yes: 'Press' }

test('a call is done over there and its answer comes back, a failure as words', async () => {
  const channel = channels()
  const [code, card] = [channel(), channel()]
  const calls: AppCall[] = []
  let ended = 0
  const answers = [Promise.resolve({ text: 'Mail', isError: false }), Promise.reject('no Mail')]
  appsDone(
    {
      tool: (what) => {
        calls.push(what)
        const tool = { info: { name: 'app' } as never, call: () => answers.shift() as never }
        return { tool, ends: () => void (ended += 1) }
      },
      asks: () => [],
      word: () => undefined,
    },
    card,
  )
  const line = appsAsked(() => undefined, code)
  expect(await line.call(CALL)).toEqual({ text: 'Mail', isError: false })
  expect(await line.call(CALL)).toEqual({ text: 'no Mail', isError: true })
  expect(calls[0]).toMatchObject(CALL)
  expect(ended).toBe(2)
})

test('a question of the hands stands in both, one begun before too, and either answers it', () => {
  const channel = channels()
  const [code, card] = [channel(), channel()]
  const words: unknown[] = []
  const at = {
    tool: () => null as never,
    asks: () => [ASK],
    word: (...is: unknown[]) => void words.push(is),
  }
  appsDone(at, card)
  const told: (readonly HandsAskTold[])[] = []
  appsAsked((all, answer) => {
    told.push(all)
    answer(ASK, true)
  }, code)
  expect(told).toEqual([[ASK]])
  expect(words).toEqual([[ASK, true]])
})

test('an app comes in front by `open`, alone or among steps', () => {
  expect(
    [
      { action: 'open', app: 'Mail' },
      { action: 'steps', steps: ['open Mail', 'click e2'] },
      { action: 'steps', steps: [{ action: 'open', app: 'Mail' }] },
      { action: 'steps', steps: ['click Open'] },
      { action: 'interact', click: 'open' },
    ].map(opensApp),
  ).toEqual([true, true, true, false, false])
})

const none = () => undefined
const turns = async () => {
  for (let at = 0; at < 6; at += 1) await Promise.resolve()
}
const AT: WingPlace = { x: 0, y: 0, width: 480, height: 90 }

test('the chat goes with the first app of a turn, from its place here, and is left to them after', async () => {
  const from: WingPlace[] = []
  setPreference('wing', true)
  const gone = setWing({
    on: none,
    full: none,
    open: none,
    from: none,
    lands: none,
    look: none,
    allow: none,
    now: none,
    hear: () => none,
    there: () => Promise.resolve({ reads: true, sees: true }),
  })
  await turns()
  let since = 1
  let place: WingPlace | null = AT
  const calls: AppCall[] = []
  const store = {
    snapshot: () => ({ view: { open: { c1: { id: 'c1', turn: { since } } } } }),
  } as unknown as PageStore
  const { tool } = appTools({
    store,
    wing: { from: (at) => void from.push(at) },
    folder: () => '/w/shop',
    line: {
      call: (what) => Promise.resolve(calls.push(what)).then(() => ({ text: '', isError: false })),
      stop: none,
    },
    sees: () => place,
  })
  const opens = async () => tool('c1')?.call({ action: 'open', app: 'Mail' })
  await tool('c1')?.call({ action: 'list' })
  await opens()
  await opens()
  since = 2
  await opens()
  // Another chat is before them: this one stays where it is.
  since = 3
  place = null
  await opens()
  expect(calls.map(({ seen }) => seen)).toEqual([false, true, false, true, false])
  expect(from).toEqual([AT, AT])
  // Turned off, there is no such tool.
  setPreference('wing', false)
  expect(tool('c1')).toBeNull()
  gone()
})
