/**
 * An app of the person's as their agent's one tab: read and filled in without a word, a press that
 * may send or pay done only once they agree, a menu's command by its path, and nothing of it reached
 * once the small window is shut.
 */
import { afterEach, expect, test } from 'bun:test'

import type { PagePort } from '@localix-code/hands'

import { dropHandsAsk, handsAskNow } from '@localix-code/ui'

import { appPage, nothingKnown } from '../src/host/spot/app-page.ts'
import { appWindow } from '../src/host/spot/app-window.ts'
import type { SpotShell } from '../src/host/platform/tauri-spot.ts'

const OUTLINE = {
  epoch: '1',
  title: 'Registration',
  url: 'https://a.example/form',
  outline: '- textbox "Name" [ref=e1]\n- button "Send" [ref=e2]\n- button "Next" [ref=e3]',
  elements: [
    { ref: 'e1', role: 'textbox', name: 'Name' },
    { ref: 'e2', role: 'button', name: 'Send' },
    { ref: 'e3', role: 'button', name: 'Next' },
    { ref: 'e4', role: 'switch', name: '', of: 'Books' },
    { ref: 'e5', role: 'searchbox', name: 'Search' },
  ],
}

const SAFARI = { desk: 1, name: 'Safari', settings: false }

function shell() {
  const asked: (readonly [string, unknown])[] = []
  const answers: Readonly<Record<string, unknown>> = {
    outline: OUTLINE,
    act: {},
    keys: { pressed: 1 },
    scroll: { moved: true, at: 2, of: 5 },
    'press-command': {},
  }
  const port = {
    ask: (_desk: number, what: string, args: unknown) => {
      asked.push([what, args])
      return Promise.resolve(answers[what])
    },
    around: () => Promise.resolve({ before: 'All the words ', after: 'of it', page: '' }),
    commands: () =>
      Promise.resolve([
        { path: ['File', 'Export As…'], keys: '', on: true },
        { path: ['File', 'Print…'], keys: '⌘P', on: false },
        { path: ['Mailbox', 'Erase Deleted Items'], keys: '', on: true },
      ]),
  } as unknown as SpotShell
  return { port, asked, of: (name: string) => asked.filter(([what]) => what === name) }
}

let said: string[] = []
afterEach(() => {
  said = []
})
const page = (at: SpotShell, answer: boolean, settings = false): PagePort =>
  appPage(
    at,
    { desk: 1, name: 'Safari', settings },
    (words) => {
      said.push(words)
      return Promise.resolve(answer)
    },
    nothingKnown(),
  )

test('a field is filled in without a word, and the outline has no browser’s controls', async () => {
  const at = shell()
  const app = page(at.port, false)
  const seen = await app.snapshot()
  expect(seen.bare).toBe(true)
  await app.act({ op: 'type', ref: 'e1', epoch: '1', value: 'Ada' })
  await app.act({ op: 'click', ref: 'e3', epoch: '1' })
  expect([said, at.of('act').length]).toEqual([[], 2])
})

test('a press that may send waits for the person, and is not done when they say no', async () => {
  const at = shell()
  const no = page(at.port, false)
  await no.snapshot()
  const press = { op: 'click', ref: 'e2', epoch: '1' } as const
  expect(no.act(press)).rejects.toThrow('the person said no')
  expect(no.keys(['Enter'], 0)).rejects.toThrow('the person said no')
  expect(said).toEqual(['Press “Send” in Safari?', 'Press Enter in Safari?'])
  expect(at.of('act')).toEqual([])
  const yes = page(at.port, true)
  await yes.snapshot()
  await yes.act(press)
  expect(at.of('act')).toEqual([['act', press]])
})

test('Return in a search field finds, and in any other may send', async () => {
  const at = shell()
  const app = page(at.port, false)
  await app.snapshot()
  await app.act({ op: 'type', ref: 'e5', epoch: '1', value: 'cats' })
  await app.keys(['Enter'], 0)
  expect(said).toEqual([])
  await app.act({ op: 'type', ref: 'e1', epoch: '1', value: 'Ada' })
  expect(app.keys(['Enter'], 0)).rejects.toThrow('the person said no')
})

test('a field of the system’s settings is changed only once they agree', async () => {
  const at = shell()
  const no = page(at.port, false, true)
  await no.snapshot()
  const change = no.act({ op: 'type', ref: 'e1', epoch: '1', value: 'Ada' })
  expect(change).rejects.toThrow('the person said no')
  const turned = no.act({ op: 'click', ref: 'e4', epoch: '1' })
  expect(turned).rejects.toThrow('the person said no')
  expect(said).toEqual(['Change “Name” in Safari?', 'Change the switch by “Books” in Safari?'])
  expect(at.of('act')).toEqual([])
})

test('a control the agent never read is not pressed, and nobody is asked about its ref', async () => {
  const at = shell()
  const press = page(at.port, true).act({ op: 'click', ref: 'e9', epoch: '1' })
  expect(press).rejects.toThrow('read the app again')
  expect([said, at.of('act')]).toEqual([[], []])
})

test('a control read in one call of the tool is asked about by its name in the next', async () => {
  const at = shell()
  const tools = appWindow(at.port, 's1', () => SAFARI)
  await tools.call('window', { action: 'interact' })
  const pressed = tools.call('window', { action: 'interact', click: 'e2' })
  while (handsAskNow('s1') === null) await Promise.resolve()
  expect(handsAskNow('s1')?.words).toBe('Press “Send” in Safari?')
  dropHandsAsk('s1')
  expect((await pressed).text).toContain('the person said no')
  expect(at.of('act')).toEqual([])
})

test('a menu’s command is found by its path, and one that cannot be undone waits', async () => {
  const at = shell()
  const app = page(at.port, false)
  const { elements } = await app.snapshot({ named: 'File › Export As…' })
  expect(elements.map(({ name }) => name)).toContain('File › Export As…')
  await app.act({ op: 'click', ref: elements[0]?.ref ?? '', epoch: 'menu' })
  const erase = app.act({ op: 'click', ref: 'menu:Mailbox › Erase Deleted Items', epoch: 'menu' })
  expect(erase).rejects.toThrow('the person said no')
  expect(said).toEqual(['Choose “Mailbox › Erase Deleted Items” in Safari?'])
  expect(at.of('press-command')).toEqual([['press-command', { path: ['File', 'Export As…'] }]])
})

test('the whole text is read a part at a time, and a text looked for', async () => {
  const app = page(shell().port, true)
  expect(await app.read(4, 9)).toEqual({ text: 'the words', offset: 4, total: 19 })
  expect(await app.seek({ text: 'next' })).toEqual({ found: 'here', screens: 2 })
  expect((await app.seek({ text: 'words of' })).found).toBe('folded')
  expect((await app.seek({ text: 'nowhere' })).found).toBe('none')
  expect((await app.waitFor('of it', 500)).shown).toBe(true)
})

test('the tool has the app as its one tab, and nothing once the window is shut', async () => {
  let app: typeof SAFARI | null = SAFARI
  const tools = appWindow(shell().port, 's1', () => app)
  const [info] = tools.list()
  const actions = JSON.stringify(info?.inputSchema)
  expect(actions).not.toContain('"url"')
  expect(info?.description).toContain('A password is never read')
  const read = await tools.call('window', { action: 'interact' })
  expect(read.text).toContain('button "Send" [e2]')
  expect(read.text).not.toContain('toolbar')
  expect((await tools.call('window', { action: 'list' })).text).toContain(
    'app (app) [shown]: Safari',
  )
  app = null
  const shut = await tools.call('window', { action: 'interact' })
  expect([shut.isError, shut.text.includes('left the app')]).toEqual([true, true])
})
