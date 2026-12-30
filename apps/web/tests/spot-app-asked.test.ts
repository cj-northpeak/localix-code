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
  expect(said).toEqual(['Press ⌘⌫ for “trash-me.txt” in Safari?'])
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

type Args = Readonly<Record<string, unknown>>
/** The same desk, which answers some questions of its own accord. */
const but = (at: ReturnType<typeof shell>, own: (what: string, args: Args) => unknown) => {
  const { port, asked } = at
  const ask = async (desk: number, what: string, args: Args = {}) => {
    const answer = own(what, args)
    if (answer === undefined) return port.ask(desk, what, args)
    asked.push([what, args])
    if (answer instanceof Error) throw answer
    return answer
  }
  return { ...port, ask } as SpotShell
}

const tellsName = (what: string, { op, asked }: Args) =>
  what === 'act' && op === 'select' && asked !== true
    ? new Error('called: Delete Conversation')
    : undefined
const select = (value: string) => ({ op: 'select', ref: 'e3', epoch: '1', value }) as const

test('a choice that deletes waits for the person, by the whole name of what is chosen', async () => {
  const at = shell()
  const no = page(but(at, tellsName), false)
  await no.snapshot()
  expect(no.act(select('Delete'))).rejects.toThrow('the person said no')
  expect(at.of('act')).toEqual([])
  // A part of the name is no way round it: the desk tells what it is called.
  expect(no.act(select('Conversation'))).rejects.toThrow('the person said no')
  expect(said).toEqual([
    'Choose “Delete” in “Next” in Safari?',
    'Choose “Delete Conversation” in “Next” in Safari?',
  ])
  const yes = page(but(at, tellsName), true)
  await yes.snapshot()
  await yes.act(select('Conversation'))
  expect(at.of('act').at(-1)).toEqual(['act', { ...select('Delete Conversation'), asked: true }])
})

test('a key is asked about by what has the focus as it is pressed', async () => {
  const at = shell()
  const to = (role: string, name: string) =>
    but(at, (what, { keys }) =>
      what === 'keys' ? { pressed: (keys as string[]).length, at: { role, name } } : undefined,
    )
  const ran = () => at.of('keys').map(([, args]) => (args as Args)['keys'])
  const app = page(to('button', 'Delete'), false)
  await app.snapshot()
  await app.act({ op: 'type', ref: 'e5', epoch: '1', value: 'cats' })
  expect(app.keys(['Tab', 'Enter'], 0)).rejects.toThrow('1 of the keys is pressed already')
  await Bun.sleep(0)
  expect([said, ran()]).toEqual([['Press Return in Safari?'], [['Tab']]])
  // In the next call too, though nothing was pressed by its name since.
  expect(app.keys(['Space'], 0)).rejects.toThrow('the person said no')
  const other = page(to('button', 'Next'), false)
  expect(await other.keys(['Tab', 'Enter'], 0)).toBe(2)
})

test('what is chosen is still the same once they have answered', async () => {
  const at = shell()
  let names = ['a.txt']
  const port = but(at, (what) => (what === 'chosen' ? { names, count: names.length } : undefined))
  const app = appPage(
    port,
    SAFARI,
    (words) => (said.push(words), (names = ['b.txt']), Promise.resolve(true)),
    nothingKnown(),
  )
  const trash = { op: 'click', ref: 'menu:File › Move to Trash', epoch: 'menu' } as const
  expect(app.act(trash)).rejects.toThrow('stale: what is chosen')
  names = ['a.txt']
  expect(app.keys(['Meta+Backspace'], 0)).rejects.toThrow('stale: what is chosen')
  await Bun.sleep(0)
  expect([at.of('press-command'), at.of('keys')]).toEqual([[], []])
})
