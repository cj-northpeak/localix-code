/**
 * What a question to the person says a press is of: the file whose menu it is in, or what is chosen,
 * and the app it is in by then; a press agreed to blind is how the wrong file goes to the Trash.
 */
import { afterEach, expect, test } from 'bun:test'

import type { PagePort } from '@localix-code/hands'

import { nothingKnown } from '../src/host/spot/app-known.ts'
import { appPage } from '../src/host/spot/app-page.ts'
import type { SpotShell } from '../src/host/platform/tauri-spot.ts'
import { SAFARI, shell } from './support/desk-shell.ts'

let said: string[] = []
afterEach(() => {
  said = []
})
const page = (at: SpotShell, answer: boolean): PagePort =>
  appPage(at, SAFARI, (words) => (said.push(words), Promise.resolve(answer)), nothingKnown())

test('a question on a file’s own menu names the file, whatever else is chosen', async () => {
  const trash = { op: 'click', ref: 'e7', epoch: '1' } as const
  const asked = async (chosen: readonly string[]) => {
    const app = page(shell([], chosen).port, true)
    await app.snapshot()
    await app.act({ op: 'context', ref: 'e6', epoch: '1' })
    await app.act(trash)
    return said.pop()
  }
  expect(await asked([])).toBe('Press “Move to Trash” for “note.txt” in Safari?')
  expect(await asked(['other.txt'])).toBe('Press “Move to Trash” for “note.txt” in Safari?')
  expect(await asked(['a', 'note.txt'])).toBe(
    'Press “Move to Trash” for “note.txt” and all 2 that are chosen in Safari?',
  )
  expect(await asked(['a', 'b', 'c', 'note.txt'])).toBe(
    'Press “Move to Trash” for “note.txt”, with 4 items chosen in Safari?',
  )
})

test('what deletes what is chosen says what that is, and what empties the Trash does not', async () => {
  const at = shell([], ['trash-me.txt'])
  const app = page(at.port, true)
  const choose = (path: string) =>
    app.act({ op: 'click', ref: `menu:${path}`, epoch: 'menu' }).then(() => said.pop())
  expect(await choose('File › Move to Trash')).toBe(
    'Choose “File › Move to Trash” for “trash-me.txt” in Safari?',
  )
  expect(await choose('Finder › Empty Trash')).toBe('Choose “Finder › Empty Trash” in Safari?')
  await app.keys(['Meta+Backspace'], 0)
  await app.keys(['Meta+Q'], 0)
  expect(said).toEqual(['Press ⌘⌫ for “trash-me.txt” in Safari?', 'Press ⌘Q in Safari?'])
})

test('what is dropped on the Trash waits for the person, and on another place does not', async () => {
  const at = shell()
  const app = page(at.port, false)
  await app.snapshot()
  const drop = (value: string) => app.act({ op: 'drag', ref: 'e6', epoch: '1', value })
  await drop('e3')
  expect(drop('e10')).rejects.toThrow('the person said no')
  expect(drop('e99')).rejects.toThrow('read the app again')
  expect([said, at.of('act').length]).toEqual([['Drop “note.txt” on “Trash” in Safari?'], 1])
})

const EDITOR = { id: 'com.apple.TextEdit', name: 'TextEdit' }

test('once another app has come in front by an act, questions are of that one', async () => {
  const at = shell()
  const first = at.port.ask
  let brings: object = {}
  const port = {
    ...at.port,
    ask: async (desk: number, what: string, args?: Readonly<Record<string, unknown>>) => ({
      ...((await first(desk, what, args)) as object),
      ...(what === 'act' ? brings : {}),
    }),
  }
  const app = page(port, true)
  await app.snapshot()
  brings = { app: EDITOR, adds: 'TextEdit has come in front by it.' }
  const opened = await app.act({ op: 'double', ref: 'e6', epoch: '1' })
  expect(opened.adds).toBe('TextEdit has come in front by it.')
  await app.act({ op: 'click', ref: 'e2', epoch: '1' })
  expect(said).toEqual(['Press “Send” in TextEdit?'])
  brings = { app: { id: 'com.apple.systempreferences', name: 'System Settings' } }
  await app.act({ op: 'click', ref: 'e3', epoch: '1' })
  await app.act({ op: 'click', ref: 'e4', epoch: '1' })
  expect(said.at(-1)).toBe('Change the switch by “Books” in System Settings?')
})

test('keys that bring another app say so', async () => {
  const at = shell()
  const first = at.port.ask
  const came = { pressed: 1, app: EDITOR, adds: 'TextEdit has come in front by it.' }
  const ask = (desk: number, what: string, args?: Readonly<Record<string, unknown>>) =>
    what === 'keys' ? Promise.resolve(came) : first(desk, what, args)
  const app = page({ ...at.port, ask }, true)
  expect(await app.keys(['Meta+O'], 0)).toBe(1)
  expect(app.came?.()).toBe('TextEdit has come in front by it.')
})

test('a menu shuts for the question about its command, and is opened again for it', async () => {
  const at = shell()
  const first = at.port.ask
  let isShut = false
  const ask = (desk: number, what: string, args: Readonly<Record<string, unknown>> = {}) => {
    const came = first(desk, what, args)
    if (what === 'shut') isShut = true
    if (args['op'] === 'context') isShut = false
    if (what === 'act' && args['ref'] === 'e7' && isShut)
      return Promise.reject(new Error('stale: the control is gone'))
    // One that is shut has no commands to find.
    return what === 'outline' && isShut
      ? came.then((seen) => ({ ...(seen as object), elements: [] }))
      : came
  }
  const app = page({ ...at.port, ask }, true)
  await app.snapshot()
  await app.act({ op: 'context', ref: 'e6', epoch: '1' })
  await app.act({ op: 'click', ref: 'e7', epoch: '1' })
  const acts = at.of('act').map(([, args]) => args as Readonly<Record<string, unknown>>)
  expect(acts.map(({ op, ref, quiet }) => [op, ref, quiet])).toEqual([
    ['context', 'e6', undefined],
    ['click', 'e7', undefined],
    ['context', 'e6', false],
    ['click', 'e7', undefined],
  ])
  expect(at.of('shut')).toHaveLength(1)
})

test('a drop the desk knows for the Trash is asked about, whatever it is called', async () => {
  const at = shell()
  const first = at.port.ask
  const ask = (desk: number, what: string, args: Readonly<Record<string, unknown>> = {}) =>
    what === 'act' && args['asked'] !== true
      ? Promise.reject(new Error('ask: it goes to the Trash'))
      : first(desk, what, args)
  const app = page({ ...at.port, ask }, true)
  await app.snapshot()
  await app.act({ op: 'drag', ref: 'e6', epoch: '1', value: 'e3' })
  expect(said).toEqual(['Drop “note.txt” on “Next” in Safari?'])
  expect(at.of('act')).toHaveLength(1)
})
