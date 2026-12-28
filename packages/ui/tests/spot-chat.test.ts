/** A talk of the window goes on in Localix Code: what a new chat's field then holds of it. */
import { expect, test } from 'bun:test'
import type { Item, SessionView } from '@localix-code/contracts'

import { chatOfTalk } from '../src/spot/spot-chat.ts'
import type { Look } from '../src/spot/spot-port.ts'
import { SpotTalk } from '../src/spot/spot-talk.ts'
import { LOOK, machine, opened, shell, turns } from './support/spot.ts'

const asked = (text: string): Item =>
  ({
    kind: 'user',
    id: `u${text}`,
    subagent: null,
    parts: [
      { kind: 'context', source: 'view', label: 'Mail: Cats', text: 'You are in…', ref: null },
      { kind: 'text', text: ` ${text}` },
    ],
    at: null,
    echo: 'confirmed',
  }) as unknown as Item

const said = (markdown: string): Item =>
  ({
    kind: 'text',
    id: `t${markdown}`,
    subagent: null,
    markdown,
    streaming: false,
  }) as unknown as Item

test('it is written as the person read it, and the window shuts before', async () => {
  const at = machine()
  const { port, tell, called } = shell()
  const talk = new SpotTalk(at.store, port, () => ['en'])
  tell(opened())
  at.answer()
  talk.press('fix')
  await turns()
  at.tells('s1', { items: [asked('Fix'), said('1| the cat')], turn: { state: 'idle' } as never })
  talk.chat()
  expect(talk.state().stage).toBe('gone')
  expect(called).toEqual([
    'leave',
    `chat This began in Localix Wing over Mail, “Cats”

The text there:
teh cat

I asked: Fix

The answer: the cat`,
  ])
  // It is still the app's: the window opens on it again.
  tell(opened(LOOK, 2))
  expect(String(talk.state().session)).toBe('s1')
})

const over = (window: Partial<Look['spot']['window']>) => {
  const spot = { ...LOOK.spot, window: { ...LOOK.spot.window, ...window } }
  const session = { items: [] } as unknown as SessionView
  return chatOfTalk(session, { ...LOOK, spot }).split('\n')[0]
}

test('a page and a file are named by where they are', () => {
  expect([
    over({ address: 'https://shop.test/cart' }),
    over({ file: '/w/shop/prices.md' }),
    over({ title: '' }),
  ]).toEqual([
    'This began in Localix Wing over Mail, “Cats”, https://shop.test/cart',
    'This began in Localix Wing over Mail, /w/shop/prices.md',
    'This began in Localix Wing over Mail',
  ])
})

test('nothing is told while there is no talk', () => {
  const at = machine()
  const { port, called } = shell()
  new SpotTalk(at.store, port, () => ['en']).chat()
  expect(called).toEqual([])
})
