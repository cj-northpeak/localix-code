/**
 * The app under the small window as the hands act in it (`PagePort`): each read and act is a
 * question of the shell's desk (`tauri-spot.ts`), whose answers have the probe's shapes, so an
 * agent works an app as it works a page. A press that needs the person's word waits for it here
 * (`press-rule.ts`), and a command of the app's menu is a control named by its path.
 */
import type { Control, PagePort, ProbeAct, Snapshot } from '@localix-code/hands'
import { readActed, readSnapshot, readStand } from '@localix-code/hands'
import type { MenuCommand } from '@localix-code/ui'

import type { SpotShell } from '../platform/tauri-spot.ts'
import type { At } from './press-rule.ts'
import { asksFirst, asksInSettings, asksOfMenu, keyToAsk } from './press-rule.ts'

/** Between the parts of a menu command's path, and before it in its ref. */
const STEP = ' › '
const MENU = 'menu:'

const SAID_NO = 'the person said no: leave it, and tell them what is left for them to press'
/** They are away: the question stays before them, and the same call waits for it on. */
const NOT_YET =
  'the person has not answered yet, and the question still stands: make the very same call again to go on waiting'

/** The most a wait looks, and how often: the app tells nobody that a text has come. */
const LOOK_MS = 300

/** What is set by a press, not pressed. */
const TURNED = new Set([
  'switch',
  'checkbox',
  'radio',
  'combobox',
  'slider',
  'spinbutton',
  'textbox',
])

/** What the person said; null, nothing yet. */
type Asks = (words: string, yes: string) => Promise<boolean | null>

const pathOf = ({ path }: MenuCommand): string => path.join(STEP)

/** The commands of the app's menu that can be chosen now, as controls. */
const menuOf = (app: string, items: readonly MenuCommand[]): Snapshot => ({
  epoch: 'menu',
  title: app,
  url: '',
  outline: '',
  bare: true,
  elements: items
    .filter(({ on }) => on)
    .map((item) => ({ ref: `${MENU}${pathOf(item)}`, role: 'menuitem', name: pathOf(item) })),
})

const pause = (ms: number) =>
  new Promise<void>((done) => {
    setTimeout(done, ms)
  })

/** What the agent knows of the app from one call of the tool to the next. */
export interface Known {
  /** The controls it has read, by their refs: what a press on one is of. */
  readonly controls: Map<string, Pick<Control, 'role' | 'name' | 'of'>>
  /** The one it acted on last, which has the keys; null, none yet. */
  at: At
}

export const nothingKnown = (): Known => ({ controls: new Map(), at: null })

/** What a question calls a control: its name; one that has none, what stands by it. */
const calledOf = ({ role, name, of }: Pick<Control, 'role' | 'name' | 'of'>): string => {
  if (name !== '') return `“${name}”`
  return of === undefined ? `a ${role}` : `the ${role} by “${of}”`
}

/** The app an agent may reach: the shell's hold on its window, its name, and whether it is the
 *  system's settings. */
export interface AppUnder {
  readonly desk: number
  readonly name: string
  readonly settings: boolean
}

type Outline = (args?: Readonly<Record<string, unknown>>) => Promise<Snapshot>

/** Brings a control into sight by its name, or says whether the text is in the app at all. */
function seeker(
  scroll: (args: Readonly<Record<string, unknown>>) => Promise<unknown>,
  outline: Outline,
  whole: () => Promise<string>,
): PagePort['seek'] {
  return async ({ text }) => {
    const here = await outline({ named: text })
    const sought = text.toLowerCase()
    const control = here.elements.find(({ name }) => name.toLowerCase().includes(sought))
    if (control !== undefined) {
      const view = { to: 'view', ref: control.ref, epoch: here.epoch }
      const { at } = readStand(await scroll(view))
      return { found: 'here', screens: at }
    }
    const said = (await whole()).toLowerCase().includes(sought)
    return { found: said ? 'folded' : 'none', screens: 0 }
  }
}

/** `asks`: puts a question to the person; `known` outlives one call of the tool,
 *  since a control is read in one and pressed in another. */
export function appPage(
  shell: SpotShell,
  { desk, name: app, settings }: AppUnder,
  asks: Asks,
  known: Known,
): PagePort {
  const rule = settings ? asksInSettings : asksFirst
  const ask = (what: string, args: Readonly<Record<string, unknown>>) => shell.ask(desk, what, args)
  const outline: Outline = async (args = {}) => {
    const seen = readSnapshot(await ask('outline', args))
    for (const control of seen.elements) known.controls.set(control.ref, control)
    return { ...seen, bare: true }
  }
  const wholeText = async (): Promise<string> => {
    const { before, after } = await shell.around(desk)
    return `${before}${after}`
  }
  const allowed = async (words: string, yes: string) => {
    const said = await asks(`${words} in ${app}?`, yes)
    if (said !== true) throw new Error(said === null ? NOT_YET : SAID_NO)
  }
  const command = async (said: string) => {
    const path = said.split(STEP)
    if (settings || asksOfMenu(path)) await allowed(`Choose “${said}”`, 'Choose')
    await ask('press-command', { path })
  }
  const act = async (one: ProbeAct) => {
    if (one.ref.startsWith(MENU)) {
      if (one.op !== 'click') throw new Error('a menu command is only clicked')
      await command(one.ref.slice(MENU.length))
      return {}
    }
    const control = known.controls.get(one.ref)
    // The person cannot be asked about a control nobody can name.
    if (control === undefined) throw new Error(`stale: ${one.ref} is not known, read the app again`)
    const { role, name } = control
    if (rule({ op: one.op, role, name })) {
      const does = TURNED.has(role) ? 'Change' : 'Press'
      await allowed(`${does} ${calledOf(control)}`, does)
    }
    known.at = control
    return readActed(await ask('act', { ...one }))
  }
  return {
    goto: () => Promise.reject(new Error('an app opens no address: `interact` in what it shows')),
    toolbar: () => Promise.reject(new Error('an app has no Back, Forward or Reload')),
    snapshot: async (wants) => {
      const named = wants?.named
      if (named?.includes(STEP) !== true) return outline({ ...wants })
      return menuOf(app, await shell.commands(desk))
    },
    act,
    scroll: async (to) => readStand(await ask('scroll', { ...to })),
    seek: seeker((args) => ask('scroll', args), outline, wholeText),
    type: async (text) => {
      await ask('act', { op: 'insert', value: text })
    },
    keys: async (keys, delay) => {
      const grave = keyToAsk(keys, settings ? null : known.at)
      if (grave !== null) await allowed(`Press ${grave}`, 'Press')
      const pressed = await ask('keys', { keys, delay })
      return typeof pressed === 'object' && pressed !== null && 'pressed' in pressed
        ? Number(pressed.pressed)
        : 0
    },
    waitFor: async (text, most) => {
      const from = Date.now()
      const passed = () => Date.now() - from
      while (passed() < most) {
        if ((await wholeText()).includes(text)) return { shown: true, ms: passed() }
        await pause(LOOK_MS)
      }
      return { shown: false, ms: passed() }
    },
    read: async (offset, limit) => {
      const whole = await wholeText()
      return { text: whole.slice(offset, offset + limit), offset, total: whole.length }
    },
    told: () => [],
  }
}
