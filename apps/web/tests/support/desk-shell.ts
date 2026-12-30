/**
 * A shell whose desk tells of one small app, Safari with a form and a file in it, and of the system's
 * own place, and records what it was asked.
 */
import type { SpotShell } from '../../src/host/platform/tauri-spot.ts'
import type { AppUnder } from '../../src/host/spot/app-known.ts'
import type { Places } from '../../src/host/spot/app-window.ts'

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
    { ref: 'e6', role: 'textbox', name: '', says: 'note.txt' },
    { ref: 'e7', role: 'menuitem', name: 'Move to Trash' },
    { ref: 'e8', role: 'button', name: 'back' },
    { ref: 'e10', role: 'button', name: 'Trash' },
  ],
}

const SYSTEM = {
  epoch: 's1',
  title: 'macOS',
  url: 'app://system',
  outline: '- button "Clear All" [ref=e3]\n- toolbar "Menu bar"\n  - icon "Clock" [ref=e1]',
  elements: [
    { ref: 'e1', role: 'icon', name: 'Clock' },
    { ref: 'e3', role: 'button', name: 'Clear All' },
    { ref: 'e2', role: 'button', name: 'Don’t Allow' },
  ],
}

export const SAFARI = { desk: 1, name: 'Safari', settings: false }

/** A session that is in that one app, or, null, whose person has left it. */
export const placesOf = (now: () => AppUnder | null = () => SAFARI): Places => ({
  under: () => {
    const app = now()
    return app === null ? [] : [app]
  },
  go: () => Promise.reject(new Error('no such app')),
  moved: () => Promise.resolve(),
})

export type Asked = Readonly<Record<string, unknown>>

/** What the desk tells: the window, the system's own place, or the one control at a point. */
const outlineOf = (args: Asked, over: readonly object[]): unknown => {
  if (args['at'] !== undefined) return { ...OUTLINE, outline: '', elements: over }
  return args['place'] === 'system' ? SYSTEM : OUTLINE
}

/** `over`: what stands under a place of the picture; `chosen`: what is chosen in the app. */
export function shell(over: readonly object[] = [], chosen: readonly string[] = []) {
  const asked: (readonly [string, unknown])[] = []
  const answers: Readonly<Record<string, unknown>> = {
    shut: {},
    around: { shown: true, ms: 0 },
    keys: { pressed: 1 },
    scroll: { moved: true, at: 2, of: 5 },
    seek: { found: 'none', screens: 0 },
    'press-command': {},
    chosen: { names: chosen.slice(0, 3), count: chosen.length },
    picture: { data: 'AA==', width: 300, height: 400 },
  }
  const port = {
    ask: (_desk: number, what: string, args: Asked = {}) => {
      asked.push([what, args])
      if (what === 'act') return Promise.resolve({ menu: args['op'] === 'context' })
      return Promise.resolve(what === 'outline' ? outlineOf(args, over) : answers[what])
    },
    around: () => Promise.resolve({ before: 'All the words ', after: 'of it', page: '' }),
    command: (_desk: number, path: readonly string[]) => {
      asked.push(['command', path])
      return Promise.resolve([
        { path: ['File', 'Export As…'], keys: '', on: true },
        { path: ['File', 'Print…'], keys: '⌘P', on: false },
        { path: ['Mailbox', 'Erase Deleted Items'], keys: '', on: true },
      ])
    },
    commands: () =>
      Promise.resolve([{ path: ['View', 'Print Preview'], keys: '', on: true }]).finally(() =>
        asked.push(['commands', null]),
      ),
  } as unknown as SpotShell
  return { port, asked, of: (name: string) => asked.filter(([what]) => what === name) }
}
