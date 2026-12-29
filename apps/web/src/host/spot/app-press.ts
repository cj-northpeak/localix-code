/**
 * What is pressed in an app of the person's, a control or a command of its menu: what cannot be
 * taken back waits for their word (`press-rule.ts`), asked of what it is done to (`app-asked.ts`),
 * and the agent is told that they were asked.
 */
import type { Acted, ProbeAct } from '@localix-code/hands'
import { readActed } from '@localix-code/hands'

import { again } from './app-again.ts'
import { calledOf, forChosen, forMenuOf, isCommand } from './app-asked.ts'
import type { Args, AppUnder, Known, Outline, Read } from './app-known.ts'
import { appNow, menuIn } from './app-known.ts'
import { asksDrop, asksFirst, asksInSettings, asksOfMenu, isOfChosen } from './press-rule.ts'

/** Between the parts of a menu command's path. */
export const STEP = ' › '

export const SAID_NO = 'the person said no: leave it, and tell them what is left for them to press'
/** They are away: the question stays before them, and the same call waits for it on. */
export const NOT_YET =
  'the person has not answered yet, and the question still stands: make the very same call again to go on waiting'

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
export type Asks = (words: string, yes: string) => Promise<boolean | null>

/** The desk's word for what is not done before the person has agreed to it. */
const isToAsk = (error: unknown): boolean => /^(Error: )?ask:/.test(String(error))

/** What an act came to, told with what the person said of it. */
function withWord(word: string | null, acted: Acted): Acted {
  const adds = [word ?? '', acted.adds ?? ''].filter((said) => said !== '').join(' ')
  return adds === '' ? acted : { ...acted, adds }
}

interface PressPorts {
  readonly ask: (what: string, args: Args) => Promise<unknown>
  readonly outline: Outline
  /** Puts a question to the person. */
  readonly asks: Asks
  readonly changed: (most: number) => Promise<void>
  readonly known: Known
  readonly app: AppUnder
}

export function presses({ ask, outline, asks, changed, known, app: under }: PressPorts) {
  // Another app may have come in front since: a question is asked of the one it is about.
  const isSettings = () => appNow(under, known).settings
  const allowed = async (words: string, yes: string) => {
    // The window takes the keys for its question, and an open menu shuts by that; it is opened again after.
    if (known.menu !== null) await ask('shut', { within: 0 })
    const question = `${words} in ${appNow(under, known).name}?`
    const said = await asks(question, yes)
    if (said === false) known.menu = null
    if (said !== true) throw new Error(said === null ? NOT_YET : SAID_NO)
    return `The person was asked “${question}” and said yes.`
  }
  const command = async (said: string): Promise<Acted> => {
    const path = said.split(STEP)
    const isAsked = isSettings() || asksOfMenu(path)
    const of = isAsked && isOfChosen(path.at(-1) ?? '') ? await forChosen(ask) : ''
    const adds = isAsked ? await allowed(`Choose “${said}”${of}`, 'Choose') : null
    return withWord(adds, readActed(await ask('press-command', { path })))
  }
  let hasAgreed = false
  let isOpen = false
  const act = async (one: ProbeAct) => {
    const reply = await ask('act', { ...one })
    isOpen = menuIn(reply) === true
    return readActed(reply)
  }
  /** Opens again the menu that a command stood in. */
  const reopen = async (): Promise<boolean> => {
    if (under.reopen !== undefined) return under.reopen()
    if (known.menu === null) return false
    // They have just said yes to it: it is done before their eyes.
    await ask('act', { ...known.menu.by, ...(hasAgreed ? { quiet: false } : {}) })
    return true
  }
  const steadily = again({ outline, act, reopen, changed })
  const readAs = (ref: string, epoch: string): Read => {
    const control = known.controls.get({ ref, epoch })
    // The person cannot be asked about a control nobody can name.
    if (control === undefined) throw new Error(`stale: ${ref} is not known, read the app again`)
    return control
  }
  const ofWhat = async (control: Read): Promise<string> => {
    const { menu } = known
    if (menu === null || !isCommand(control)) return ''
    if (menu.by.op === 'context') return forMenuOf(ask, menu.of)
    return isOfChosen(control.name) ? forChosen(ask) : ''
  }
  const allowedDrop = (control: Read, onto: Read) =>
    allowed(`Drop ${calledOf(control)} on ${calledOf(onto)}`, 'Drop')
  /** The person's word for the act, where it needs one; null, it does not. */
  const agreed = async ({ op, value = '', epoch }: ProbeAct, control: Read) => {
    if (op === 'drag') {
      const onto = readAs(value, epoch)
      return isSettings() || asksDrop(calledOf(onto)) ? allowedDrop(control, onto) : null
    }
    const { role } = control
    const rule = isSettings() ? asksInSettings : asksFirst
    // One with no name may say what it is in other words.
    if (!rule({ op, role, name: control.name || (control.says ?? '') })) return null
    const does = TURNED.has(role) ? 'Change' : 'Press'
    return allowed(`${does} ${calledOf(control)}${await ofWhat(control)}`, does)
  }
  const pressed = async (one: ProbeAct): Promise<Acted> => {
    const control = readAs(one.ref, one.epoch)
    let word = await agreed(one, control)
    known.at = control
    const done = () => {
      hasAgreed = word !== null
      return steadily(
        { ...one, ...(hasAgreed ? { asked: true } : {}) },
        control,
        under.stays === true || isSettings() || !hasAgreed,
      )
    }
    const acted = await done().catch(async (error: unknown) => {
      // The desk knows the Trash by more than its name, in every language.
      if (one.op !== 'drag' || word !== null || !isToAsk(error)) throw error
      word = await allowedDrop(control, readAs(one.value ?? '', one.epoch))
      return done()
    })
    if (isOpen && one.op !== 'hover' && !isCommand(control)) known.menu = { of: control, by: one }
    return withWord(word, acted)
  }
  return { allowed, command, pressed }
}
