/**
 * What the shell is told is open: the project and the open chat's model and thought level, once it
 * has stood a second and only as it changes; nulls for a project of another computer; nothing
 * while the person has other apps' text off.
 */
import { afterEach, expect, test } from 'bun:test'

import type { OptionView, ViewState } from '@localix-code/contracts'
import { sessionId } from '@localix-code/contracts'
import { EMPTY_STATE } from '@localix-code/view'

import { setPreference } from '../src/lib/preferences.ts'
import { createPageStore } from '../src/page/store.ts'
import type { PageStore } from '../src/page/store.ts'
import { followOpenNow } from '../src/write/open-now.ts'
import { setWrite } from '../src/write/write-on.ts'
import type { WriteNow } from '../src/write/write-port.ts'
import { fakeWrite } from './support/write.ts'

const S1 = sessionId('s1')
if (S1 === null) throw new Error('fixture id rejected')

const select = (id: string, category: string | null, value: string): OptionView => ({
  kind: 'select',
  id,
  name: id,
  category,
  value,
  choices: { groups: [] },
})

const viewOf = (open: 'opening' | 'live', model = 'codex/large'): ViewState =>
  ({
    ...EMPTY_STATE,
    workspace: { ...EMPTY_STATE.workspace, folders: [{ path: '/w/shop', name: 'shop' }] },
    open: {
      s1: {
        open,
        options:
          open === 'live'
            ? [select('model', 'model', model), select('effort', 'thought_level', 'high')]
            : [],
      },
    },
  }) as unknown as ViewState

/** A page whose state is set by hand, and the one timer it arms, run by hand. */
function page(first: ViewState) {
  const real = createPageStore({ post: () => undefined, saved: null, save: () => undefined })
  let snap = { ...real.snapshot(), view: first }
  const listeners = new Set<() => void>()
  const store: PageStore = {
    ...real,
    snapshot: () => snap,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
  let due: (() => void) | null = null
  let armed = 0
  return {
    store,
    show: (next: Partial<typeof snap>) => {
      snap = { ...snap, ...next }
      for (const listener of listeners) listener()
    },
    later: (run: () => void) => {
      due = run
      armed += 1
      return () => {
        due = null
      }
    },
    pass: () => {
      const run = due
      due = null
      run?.()
    },
    armed: () => armed,
    listeners,
  }
}

const turns = async () => {
  for (let at = 0; at < 4; at += 1) await Promise.resolve()
}
let gone = () => {}
afterEach(() => {
  gone()
  gone = () => {}
  setPreference('writeAnywhere', false)
})

const CHAT = { route: { kind: 'session', session: S1 } } as const
const HOME = { route: { kind: 'home' } } as const

test('the open chat’s project, model and thought level, once they stand', async () => {
  setPreference('writeAnywhere', true)
  gone = setWrite(fakeWrite().port)
  await turns()
  const at = page(viewOf('opening'))
  const told: WriteNow[] = []
  const stop = followOpenNow(at.store, true, (now) => told.push(now), { later: at.later })
  at.pass()
  expect(told).toEqual([{ project: '/w/shop', model: null, thinks: null }])
  // A chat still opening has no word of its model yet: nothing is told until it has.
  at.show(CHAT)
  at.pass()
  expect(told).toHaveLength(1)
  at.show({ view: viewOf('live') })
  // Words streamed into the chat neither tell again nor put off what waits.
  const armed = at.armed()
  at.show({ view: { ...viewOf('live') } })
  expect(at.armed()).toBe(armed)
  at.pass()
  expect(told.at(-1)).toEqual({ project: '/w/shop', model: 'codex/large', thinks: 'high' })
  // Gone through on the way to another, a chat is not told.
  at.show(HOME)
  at.show(CHAT)
  at.pass()
  expect(told).toHaveLength(2)
  stop()
  expect(at.listeners.size).toBe(0)
})

test('told again as the window comes in front', async () => {
  setPreference('writeAnywhere', true)
  gone = setWrite(fakeWrite().port)
  await turns()
  const at = page(viewOf('live'))
  const told: WriteNow[] = []
  const front = new EventTarget()
  const stop = followOpenNow(at.store, true, (now) => told.push(now), { later: at.later, front })
  at.pass()
  front.dispatchEvent(new Event('focus'))
  at.pass()
  expect(told).toHaveLength(2)
  stop()
})

test('a project of another computer is none here', async () => {
  setPreference('writeAnywhere', true)
  gone = setWrite(fakeWrite().port)
  await turns()
  const at = page(viewOf('live'))
  at.show(CHAT)
  const told: WriteNow[] = []
  const stop = followOpenNow(at.store, false, (now) => told.push(now), { later: at.later })
  at.pass()
  expect(told).toEqual([{ project: null, model: null, thinks: null }])
  stop()
})

test('nothing is told while it is off, and all of it as it goes on', async () => {
  gone = setWrite(fakeWrite().port)
  await turns()
  const at = page(viewOf('live'))
  const told: WriteNow[] = []
  const stop = followOpenNow(at.store, true, (now) => told.push(now), { later: at.later })
  at.pass()
  expect(at.armed()).toBe(0)
  setPreference('writeAnywhere', true)
  at.pass()
  expect(told).toHaveLength(1)
  // Turned off before its second was over, it is not told.
  at.show(CHAT)
  setPreference('writeAnywhere', false)
  at.pass()
  expect(told).toHaveLength(1)
  stop()
})
