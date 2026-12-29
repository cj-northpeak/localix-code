/**
 * The window over other apps as it is used: a session made ahead that no list has, a button's press
 * as its message with the app as its chip, the chip's text written as the message goes, and all of
 * it gone when it is left for good.
 */
import { afterEach, expect, test } from 'bun:test'

import { preferences, setPreference } from '../src/lib/preferences.ts'
import { SpotSessions } from '../src/spot/spot-session.ts'
import { SpotTalk } from '../src/spot/spot-talk.ts'
import { LOOK, machine, NOW, opened, shell, turns } from './support/spot.ts'

afterEach(() => setPreference('keepIdeas', false))

test('a session is ready before the window opens, as an own one with what is open', () => {
  const at = machine()
  const { port, tell } = shell()
  const talk = new SpotTalk(at.store, port, () => ['en'])
  tell({ kind: 'now', now: NOW })
  expect(at.of('session.new')).toEqual([
    {
      type: 'session.new',
      harness: 'codex' as never,
      cwd: '/w/shop',
      prompt: null,
      model: null,
      own: { options: NOW.options },
    },
  ])
  at.answer()
  tell(opened())
  expect(String(talk.state().session)).toBe('s1')
  // Another project is open by the next time: the one made ahead is taken back for its own.
  tell({ kind: 'closed' })
  tell({ kind: 'now', now: { ...NOW, folder: '/w/other' } })
  expect(at.of('session.delete')).toHaveLength(1)
  expect(at.of('session.new').at(-1)).toMatchObject({ cwd: '/w/other' })
})

test('a button is a message with the app as its chip, pressed too soon or not', async () => {
  const at = machine()
  const { port, tell, called } = shell()
  const talk = new SpotTalk(at.store, port, () => ['en'])
  tell(opened())
  talk.press('fix')
  expect(at.of('prompt')).toEqual([])
  at.answer()
  await turns()
  expect(at.of('prompt')).toMatchObject([
    {
      session: 's1',
      parts: [
        { kind: 'ref', ref: { kind: 'view', at: 'fix', label: 'Mail: Cats' } },
        { kind: 'text', text: ' Fix' },
      ],
    },
  ])
  // Its chip's text: the lines by their numbers, and nothing of the window that Fix has no use for.
  const brief = await talk.view('fix')
  expect(brief).toContain('1| teh cat')
  expect(brief).not.toContain('Do you like it?')
  expect(called).toEqual([])
})

test('one’s own words take the window’s text, once while it stays the same', async () => {
  const at = machine()
  const { port, tell } = shell()
  const talk = new SpotTalk(at.store, port, () => ['en'])
  tell(opened())
  at.answer()
  const first = await talk.view('own')
  expect(first).toContain('Do you like it?')
  expect(first).toContain('You are in Localix Wing')
  const second = await talk.view('own')
  expect(second).not.toContain('Do you like it?')
  expect(second).not.toContain('You are in Localix Wing')
  expect(second).toContain('teh cat')
})

test('a text written for them is told what the project has, once; a corrected one is not', async () => {
  const at = machine()
  const { port, tell } = shell()
  const talk = new SpotTalk(at.store, port, () => ['en'])
  tell(opened())
  at.answer()
  expect(await talk.view('fix')).not.toContain('prices.md')
  const reply = await talk.view('reply')
  expect(reply).toContain('<project-files>\nprices.md\n</project-files>')
  expect(reply).toContain('Before you write')
  expect(await talk.view('reply')).not.toContain('prices.md')
})

test('a talk that was left stays, however long, and only past a great many does the oldest go', () => {
  const at = machine()
  const sessions = new SpotSessions(at.store, () => undefined)
  const talks = Array.from({ length: 25 }, () => {
    sessions.open(NOW, null)
    if (sessions.current() === null) at.answer()
    sessions.used()
    const talk = sessions.current()
    sessions.leave()
    at.answer()
    return talk
  })
  expect(at.of('session.delete')).toEqual([{ type: 'session.delete', id: talks[0] as never }])
  expect(sessions.open(NOW, talks[1] ?? null)).toBe(true)
})

test('a talk whose agent failed is gone on with', () => {
  const at = machine()
  const sessions = new SpotSessions(at.store, () => undefined)
  sessions.open(NOW, null)
  at.answer()
  sessions.used()
  const talk = sessions.current()
  sessions.leave()
  at.tells('s1', { queueHeld: 'error' })
  expect(sessions.open(NOW, talk)).toBe(true)
  expect(at.of('session.delete')).toEqual([])
})

test('localixd gone and back, the sessions are those there were', () => {
  const at = machine()
  const sessions = new SpotSessions(at.store, () => undefined)
  sessions.open(NOW, null)
  at.answer()
  at.goes('stopped')
  at.goes('ready')
  expect(String(sessions.current())).toBe('s1')
  expect(at.of('session.new')).toHaveLength(1)
})

afterEach(() => setPreference('wingModel', null))

test('another agent’s model picked here is the window’s, and no chat is made', () => {
  const at = machine()
  const { port, tell } = shell()
  const talk = new SpotTalk(at.store, port, () => ['en'])
  tell(opened())
  at.answer()
  const from = talk.state().session
  if (from === null) throw new Error('no session')
  const model = { from, option: 'model', value: 'claude/fast' }
  const harness = 'claude' as never
  talk.post({ type: 'session.new', harness, cwd: null, prompt: null, model })
  expect(at.of('session.new').at(-1)).toMatchObject({
    harness: 'claude',
    model: null,
    own: { options: [{ option: 'model', value: 'claude/fast' }] },
  })
})

test('a picture goes with the words for what has none', async () => {
  const at = machine()
  const { port, tell } = shell()
  const talk = new SpotTalk(at.store, port, () => ['en'])
  tell(opened())
  at.answer()
  talk.press('describe')
  await turns()
  const [prompt] = at.of('prompt')
  expect(prompt && 'parts' in prompt ? prompt.parts?.at(-1) : null).toMatchObject({
    kind: 'image',
    mime: 'image/jpeg',
  })
})

test('an agent that is done by the time the page hears of it is not waited for', async () => {
  const at = machine()
  const { port, tell } = shell()
  const talk = new SpotTalk(at.store, port, () => ['en'])
  tell(opened())
  at.answer()
  talk.press('fix')
  await turns()
  expect(talk.state().starting).toBe(true)
  const asked = { echo: 'k1', parts: [] }
  at.tells('s1', { items: [asked] as never })
  expect(talk.state().starting).toBe(true)
  at.tells('s1', { items: [asked, { markdown: 'the cat' }] as never })
  expect(talk.state().starting).toBe(false)
})

const MODEL = {
  id: 'model',
  name: 'Model',
  category: 'model',
  value: 'codex/large',
  choices: {
    groups: [
      {
        id: null,
        name: null,
        values: [
          { value: 'codex/large', name: 'Large', description: null },
          { value: 'codex/fast', name: 'Fast', description: null },
        ],
      },
    ],
  },
}

test('a model picked here is Wing’s own from then on, and the words half written stay', async () => {
  const at = machine()
  const { port, tell, called } = shell()
  const talk = new SpotTalk(at.store, port, () => ['en'])
  tell(opened())
  at.answer()
  at.tells('s1', { options: [MODEL], harness: { id: 'codex', name: 'Codex' } } as never)
  const session = talk.state().session ?? ('' as never)
  talk.post({ type: 'option', session, option: 'model', value: 'codex/fast' } as never)
  const kept = { harness: 'codex', option: 'model', value: 'codex/fast', name: 'Fast', level: null }
  expect(preferences().wingModel).toEqual(kept)
  // Localix Code is told, so Settings says it, and the next chat there does not take it back.
  expect(called).toContain(`prefer ${JSON.stringify({ wingModel: kept })}`)
  tell({ kind: 'now', now: NOW })
  expect([String(talk.state().session), at.of('session.new').length]).toEqual(['s1', 1])
  // The next one is made with it.
  talk.press('fix')
  await turns()
  talk.leave()
  expect(at.of('session.new').at(-1)).toMatchObject({
    own: { options: [{ option: 'model', value: 'codex/fast' }] },
  })
})

/** Words of the person's own were asked, and the answer has a text for the app. */
async function answered(puts: Parameters<typeof shell>[2]) {
  const at = machine()
  const page = { ...LOOK, text: '', spot: { ...LOOK.spot, path: [] } }
  const sh = shell(() => LOOK, undefined, puts)
  const talk = new SpotTalk(at.store, sh.port, () => ['en'])
  sh.tell(opened(page))
  at.answer()
  const session = talk.state().session ?? ('' as never)
  const parts = [{ kind: 'text', text: 'a post about cats' }] as const
  talk.post({ type: 'prompt', session, key: 'k' as never, parts })
  await turns()
  const said = { id: 'a1', markdown: 'Title:\n```insert\nCats\n```', subagent: null }
  const items = [{ echo: 'k', parts: [] }, said] as never
  at.tells('s1', { items, turn: { state: 'running' } as never })
  at.tells('s1', { turn: { state: 'idle' } as never })
  return { ...sh, talk, insert: () => talk.post({ type: 'code.insert', text: 'Cats' } as never) }
}

test('a text of an answer goes where the person clicks for it, and the window waits there', async () => {
  const at = await answered(() => ({ kind: 'done' }))
  at.tell({ kind: 'touched', desk: 1 })
  await turns()
  expect([at.talk.state().stage, at.talk.state().asked]).toEqual(['open', 'own'])
  at.insert()
  await turns()
  expect(at.called).toContain('put here Cats')
})

test('with no field there the window says what to do, and stays', async () => {
  const at = await answered(() => ({ kind: 'nowhere' }))
  at.insert()
  await turns()
  expect(at.talk.state()).toMatchObject({
    stage: 'open',
    note: 'Copied. Click where it goes, then press Insert.',
  })
})
