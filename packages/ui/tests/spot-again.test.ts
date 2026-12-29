/**
 * The window started again: its sessions are there as they were, each opened as it is gone back to, by
 * what was written down of them, which has nothing an app showed; one localixd has no more goes, and so
 * does the one that was made ahead for nothing.
 */
import { expect, test } from 'bun:test'

import type { Item } from '@localix-code/contracts'

import { SpotTalk } from '../src/spot/spot-talk.ts'
import { LOOK, machine, opened, shell, turns } from './support/spot.ts'
import { inApp, turn } from './support/spot-begun.ts'

const asked = (text: string): readonly Item[] =>
  [{ id: 'm1', echo: null, parts: [{ kind: 'text', text }] }] as unknown as readonly Item[]

/** Two sessions of a project, one asked in Mail and one in Slack, and what is written down of them. */
async function before() {
  const shelf = { text: null as string | null }
  const at = machine()
  const { port, tell } = shell(undefined, undefined, undefined, shelf)
  const talk = new SpotTalk(at.store, port, () => ['en'])
  for (const [id, look, text] of [
    ['s1', LOOK, 'Fix the letter'],
    ['s2', inApp('Slack'), 'Answer Ada'],
  ] as const) {
    tell(opened(look))
    talk.anew()
    if (String(talk.state().session) !== id) at.answer()
    talk.press('fix')
    await turns()
    at.tells(id, { items: asked(text), ...turn('idle') })
    talk.leave()
    at.answer()
  }
  return shelf
}

function again(shelf: { text: string | null }) {
  const at = machine()
  const { port, tell } = shell(undefined, undefined, undefined, shelf)
  return { ...at, tell, talk: new SpotTalk(at.store, port, () => ['en']) }
}

test('its sessions are written down by what was asked and where, never what the app showed', async () => {
  const shelf = await before()
  const { talk } = again(shelf)
  expect(talk.history.all().map(({ title, app }) => [title, app.name])).toEqual([
    ['Answer Ada', 'Slack'],
    ['Fix the letter', 'Mail'],
  ])
  expect(shelf.text).not.toContain(LOOK.text)
  expect(shelf.text).not.toContain('Cats')
})

test('the project’s last one goes on, opened by its folder, and one that is picked too', async () => {
  const { talk, tell, of } = again(await before())
  // The one made ahead for nothing goes.
  expect(of('session.delete')).toMatchObject([{ id: 's3' }])
  tell(opened())
  expect(String(talk.state().session)).toBe('s2')
  expect(of('session.open')).toMatchObject([{ id: 's2', own: { cwd: '/w/shop' } }])
  talk.before()
  expect(String(talk.state().session)).toBe('s1')
  expect(of('session.open').at(-1)).toMatchObject({ id: 's1' })
})

test('nothing readable written down is no sessions', () => {
  for (const text of ['', '{', '[]', '{"talks":[{"id":"s1"}],"spare":7}'])
    expect(again({ text }).talk.history.all()).toEqual([])
})
