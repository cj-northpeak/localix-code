/**
 * The key that goes to the next question goes round the sessions that wait for the person, from
 * the one shown on, and nowhere when none waits.
 */
import { expect, test } from 'bun:test'

import type { Route, SessionId, TurnState } from '@localix-code/contracts'
import { sessionId } from '@localix-code/contracts'
import { EMPTY_STATE } from '@localix-code/view'

import { nextAsking } from '../src/workspace/workspace-acts.ts'

const id = (raw: string) => sessionId(raw) as SessionId
const next = (turns: Readonly<Record<string, TurnState>>, route: Route) =>
  nextAsking({
    view: {
      ...EMPTY_STATE,
      sessions: Object.entries(turns).map(([raw, turn]) => ({
        id: id(raw),
        title: raw,
        cwd: '/w',
        harness: null,
        turn,
        updatedAt: 0,
        orderAt: 0,
        createdAt: null,
      })),
    },
    route,
  })?.id ?? null

const at = (raw: string): Route => ({ kind: 'session', session: id(raw) })

test('round the sessions that ask, from the one shown on', () => {
  const turns = { a: 'waiting', b: 'running', c: 'waiting' } as const
  expect(next(turns, { kind: 'home' })).toBe(id('a'))
  expect(next(turns, at('a'))).toBe(id('c'))
  expect(next(turns, at('c'))).toBe(id('a'))
  expect(next(turns, at('b'))).toBe(id('a'))
})

test('none asks: nowhere to go', () => {
  expect(next({ a: 'idle' }, at('a'))).toBeNull()
})
