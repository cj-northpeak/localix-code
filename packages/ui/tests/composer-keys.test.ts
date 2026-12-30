/**
 * The composer's keys around a running turn: Escape is Stop while the agent works and the field
 * is empty, as the Stop button's tooltip says; an open list still takes Escape first, and with
 * words in the field Escape stops nothing.
 */
import { expect, test } from 'bun:test'

import type { KeyDeps } from '../src/composer/composer-keys.ts'
import { keyHandler } from '../src/composer/composer-keys.ts'
import type { Suggest } from '../src/composer/use-suggest.ts'

const press = (key: string): KeyboardEvent =>
  ({
    key,
    altKey: false,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    isComposing: false,
  }) as unknown as KeyboardEvent

function deps(over: Partial<KeyDeps>): { readonly deps: KeyDeps; readonly stopped: () => number } {
  let stopped = 0
  const suggest = {
    open: null,
    active: 0,
    setActive: () => undefined,
    close: () => undefined,
    reopen: () => undefined,
  } as unknown as Suggest
  const base: KeyDeps = {
    suggest,
    pick: () => undefined,
    open: () => undefined,
    back: () => undefined,
    send: () => undefined,
    openModel: () => undefined,
    enterSends: true,
    stops: false,
    recall: () => false,
    stop: () => {
      stopped += 1
    },
  }
  return { deps: { ...base, ...over }, stopped: () => stopped }
}

test('Escape stops the turn while the agent works and the field is empty', () => {
  const made = deps({ stops: true })
  expect(keyHandler(made.deps)(press('Escape'))).toBe(true)
  expect(made.stopped()).toBe(1)
})

test('Escape stops nothing when no turn runs, or the field holds words', () => {
  const idle = deps({ stops: false })
  expect(keyHandler(idle.deps)(press('Escape'))).toBe(false)
  expect(idle.stopped()).toBe(0)
})

test('an open list takes Escape first and the turn keeps running', () => {
  let closed = 0
  const open = { trigger: { query: '' }, items: [{ ref: null, scope: null }] }
  const made = deps({ stops: true })
  const suggest = {
    ...made.deps.suggest,
    open,
    close: () => {
      closed += 1
    },
  } as unknown as Suggest
  keyHandler({ ...made.deps, suggest })(press('Escape'))
  expect(closed).toBe(1)
  expect(made.stopped()).toBe(0)
})
