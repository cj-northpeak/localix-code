/**
 * How a card over another app is left and come back to: Escape, a click elsewhere, the shortcut
 * again, the shell closing it, and that nothing of one text is in the next.
 */
import { expect, test } from 'bun:test'

import { NO_CARD } from '../src/write/card-state.ts'
import { stepCard } from '../src/write/card-step.ts'
import { CORRECTED, opened, played, REPLIED, TYPED, words } from './support/write-card.ts'

test('Escape clears what is typed, then leaves', () => {
  const { state } = played(TYPED, CORRECTED, words('formal'))
  const cleared = stepCard(state, { kind: 'escape' })
  expect(cleared.state.words).toBe('')
  expect(cleared.asks).toEqual([])
  const left = stepCard(cleared.state, { kind: 'escape' })
  expect(left.state.stage).toBe('gone')
  expect(left.asks).toEqual([{ kind: 'leave' }])
})

test('nothing of one text is left in the next', () => {
  const { state } = played(TYPED, CORRECTED, words('formal'), { kind: 'leave' })
  expect(state).toEqual({ ...NO_CARD, turn: state.turn })
  const next = stepCard(state, opened('', 'reply')).state
  expect(next.known).toEqual({})
  expect(next.turn).toBeGreaterThan(state.turn)
})

test('a person gone on elsewhere leaves a correction, and waits for replies', () => {
  expect(played(TYPED, { kind: 'left' }).asks.at(-1)).toEqual({ kind: 'leave' })
  expect(played(TYPED, CORRECTED, { kind: 'left' }).asks.at(-1)).toEqual({ kind: 'leave' })
  const reply = played(opened('', 'reply'), { kind: 'left' })
  expect(reply.state.stage).toBe('waiting')
  expect(reply.state.away).toBe(true)
  // The card comes without taking the keys from them, and has them once they are back.
  const there = stepCard(reply.state, REPLIED).state
  expect(there.stage).toBe('open')
  expect(there.away).toBe(true)
  expect(stepCard(there, { kind: 'back' }).state.away).toBe(false)
  expect(stepCard(there, { kind: 'choose', row: 1 }).state.away).toBe(false)
  const later = played(TYPED, CORRECTED, { kind: 'mode', mode: 'continue' }, { kind: 'left' })
  expect(later.state.stage).toBe('open')
})

test('closed by the shell, all of it is forgotten and nothing asked', () => {
  const { state, asks } = played(TYPED, CORRECTED, { kind: 'closed' })
  expect(state.stage).toBe('gone')
  expect(asks.map((ask) => ask.kind)).toEqual(['ask'])
})

test('the shortcut again gives up what is waited for, and brings back a person who went elsewhere', () => {
  const given = played(TYPED, { kind: 'back' })
  expect(given.state.stage).toBe('gone')
  expect(given.asks.at(-1)).toEqual({ kind: 'leave' })
  const clean = played({ kind: 'refused', why: 'none' }, { kind: 'back' })
  expect(clean.state.stage).toBe('gone')
  // Away while replies are made, the first press is for coming back to them.
  const away = played(opened('', 'reply'), { kind: 'left' }, { kind: 'back' })
  expect(away.state.stage).toBe('waiting')
  expect(stepCard(away.state, { kind: 'back' }).state.stage).toBe('gone')
})
