/**
 * ↑ and ↓ go through what was sent: this chat's messages, then this device's, each once, and back
 * to what was being written; a key in the middle of words, or after an edit, is the field's own.
 * What was sent is kept across a restart, a picture left out.
 */
import { afterAll, beforeEach, expect, test } from 'bun:test'

import type { DraftPart, Item } from '@localix-code/contracts'

import { MARK } from '../src/composer/draft-text.ts'
import { keepSent, sentBefore } from '../src/composer/kept-sent.ts'
import { pastOf, Recall, sentIn } from '../src/composer/recall.ts'
import type { Draft } from '../src/host.tsx'

const kept = new Map<string, string>()
const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  },
})
afterAll(() => {
  if (before === undefined) Reflect.deleteProperty(globalThis, 'localStorage')
  else Object.defineProperty(globalThis, 'localStorage', before)
})
beforeEach(() => kept.clear())

const words = (text: string): Draft => ({ text, parts: [] })
const end = ({ text }: Draft) => ({ from: text.length, to: text.length })
const START = { from: 0, to: 0 }

/** A field the keys are pressed in. */
function field(past: readonly string[], text = '') {
  const recall = new Recall(() => past.map(words))
  let now = words(text)
  let caret = START
  const press = (way: 'up' | 'down') => {
    const next = recall.step(way, now, caret)
    if (next === null) return null
    now = next
    caret = end(next)
    return now.text
  }
  const type = (next: string) => {
    now = words(next)
    caret = end(now)
  }
  return { press, type }
}

test('up goes back, stays at the oldest, and down comes back to what was written', () => {
  const { press } = field(['new', 'old'], 'half')
  expect([press('up'), press('up'), press('up')]).toEqual(['new', 'old', 'old'])
  expect([press('down'), press('down')]).toEqual(['new', 'half'])
  expect(press('down')).toBeNull()
})

test('a key among words is the field’s own, and so is one after an edit', () => {
  const { press, type } = field(['new', 'old'])
  type('two\nlines')
  expect(press('up')).toBeNull()
  type('new and more')
  expect([press('up'), press('down')]).toEqual([null, null])
})

test('nothing sent: nothing is taken', () => {
  expect(field([]).press('up')).toBeNull()
})

const user = (text: string, subagent: string | null = null) =>
  ({
    kind: 'user',
    echo: 'confirmed',
    subagent,
    parts: [{ kind: 'text', text }],
  }) as unknown as Item

test('this chat’s own messages first, each message once, the kept one whole', () => {
  const own = sentIn([user('first'), user('a subagent’s', 's'), user('second')])
  expect(own.map((one) => one.text)).toEqual(['second', 'first'])
  const file: DraftPart = { kind: 'ref', ref: { kind: 'folder', path: '/w' } }
  const past = pastOf(own, [words('elsewhere'), { text: 'first', parts: [file] }])
  expect(past).toEqual([words('second'), { text: 'first', parts: [file] }, words('elsewhere')])
})

test('what is sent is kept once, the newest first, without its pictures and gathered text', () => {
  const picture: DraftPart = { kind: 'image', mime: 'image/png', data: 'AAAA', name: null }
  const ref: DraftPart = { kind: 'ref', ref: { kind: 'folder', path: '/w' } }
  keepSent(words('one'))
  const diff: DraftPart = {
    kind: 'ref',
    ref: { kind: 'kept', source: 'changes', label: 'Changes', text: '+a', ref: null },
  }
  keepSent({ text: `${MARK} ${MARK} see ${MARK}`, parts: [picture, diff, ref] })
  keepSent(words('one'))
  keepSent({ text: MARK, parts: [picture] })
  expect(sentBefore()).toEqual([words('one'), { text: `see ${MARK}`, parts: [ref] }])
  kept.set('localix.sent', '{broken')
  expect(sentBefore()).toEqual([])
})
