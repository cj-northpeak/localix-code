/**
 * The card's keys: the field has the focus, so what is typed is typed, and while it is empty the
 * keys that move, choose and put in are the card's; those with Command are, in any layout.
 */
import { expect, test } from 'bun:test'

import { cardKey } from '../src/write/card-keys.ts'
import type { CardKeyEvent } from '../src/write/card-keys.ts'
import { NO_CARD } from '../src/write/card-state.ts'
import type { CardState } from '../src/write/card-state.ts'

const key = (name: string, more: Partial<CardKeyEvent> = {}): CardKeyEvent => ({
  key: name,
  code: '',
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  isComposing: false,
  ...more,
})

const ROWS: CardState = {
  ...NO_CARD,
  stage: 'open',
  mode: 'reply',
  modes: ['reply'],
  answer: { kind: 'replied', rows: ['Yes', 'No', 'Later'] },
}
const WORDS: CardState = {
  ...NO_CARD,
  stage: 'open',
  modes: ['correct', 'translate', 'continue'],
  answer: { kind: 'corrected', pieces: [{ typed: 'teh', put: 'the', kept: false }] },
}
const of = (state: CardState, event: CardKeyEvent, selected = false) =>
  cardKey(event, state, { mac: true, selected })

test('Return, Escape and Tab are the card’s, with words in the field too', () => {
  const typed = { ...WORDS, words: 'formal' }
  expect(of(typed, key('Enter'))).toEqual({ kind: 'enter' })
  expect(of(typed, key('Escape'))).toEqual({ kind: 'escape' })
  expect(of(typed, key('Tab'))).toEqual({ kind: 'next', by: 1 })
  expect(of(typed, key('Tab', { shiftKey: true }))).toEqual({ kind: 'next', by: -1 })
  // A line break is the field's, and with one mode Tab goes on to the controls.
  expect(of(typed, key('Enter', { shiftKey: true }))).toBeNull()
  expect(of(ROWS, key('Tab'))).toBeNull()
})

test('a digit and the arrows choose a row while nothing is typed', () => {
  expect(of(ROWS, key('2'))).toEqual({ kind: 'choose', row: 1 })
  expect(of(ROWS, key('4'))).toBeNull()
  expect(of({ ...ROWS, words: 'at ' }, key('2'))).toBeNull()
  expect(of(ROWS, key('ArrowDown'))).toEqual({ kind: 'walk', by: 1 })
  expect(of(ROWS, key('ArrowLeft'))).toBeNull()
})

test('the arrows and Space go over the corrected words while nothing is typed', () => {
  expect(of(WORDS, key('ArrowRight'))).toEqual({ kind: 'step', by: 1 })
  expect(of(WORDS, key(' '))).toBeNull()
  expect(of({ ...WORDS, word: 0 }, key(' '))).toEqual({ kind: 'word', at: 0 })
  expect(of({ ...WORDS, word: 0, words: 'a' }, key(' '))).toBeNull()
})

test('Command’s keys are known by their place, and a selected text is what is copied', () => {
  const copy = key('с', { code: 'KeyC', metaKey: true })
  expect(of(WORDS, copy)).toEqual({ kind: 'copy' })
  expect(of(WORDS, copy, true)).toBeNull()
  expect(of(WORDS, key('Enter', { code: 'Enter', metaKey: true }))).toEqual({ kind: 'chat' })
  expect(of(WORDS, key('.', { code: 'Period', metaKey: true }))).toBeNull()
  expect(of({ ...WORDS, busy: true }, key('.', { code: 'Period', metaKey: true }))).toEqual({
    kind: 'stop',
  })
  const ctrl = key('c', { code: 'KeyC', ctrlKey: true })
  expect(of(WORDS, ctrl)).toBeNull()
  expect(cardKey(ctrl, WORDS, { mac: false, selected: false })).toEqual({ kind: 'copy' })
})

test('a letter being put together is the input method’s, and a line has Escape alone', () => {
  expect(of(ROWS, key('Enter', { isComposing: true }))).toBeNull()
  const line: CardState = { ...NO_CARD, stage: 'waiting' }
  expect(of(line, key('Escape'))).toEqual({ kind: 'escape' })
  expect(of(line, key('Enter'))).toBeNull()
})
