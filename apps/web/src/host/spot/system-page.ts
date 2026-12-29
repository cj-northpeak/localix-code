/**
 * What the system itself shows over every app, as the hands act in it: the icons at the right end of
 * the menu bar and what they open, Notification Centre and Control Centre. The same questions of the
 * desk as the app's (`app-page.ts`), of another place. An icon opens with no question, but where the
 * person is in another app by now; what is pressed in what it opened is asked about as in the system's
 * settings, and the system's own question about a permission is never answered. A panel shuts as the
 * person presses anything outside of it, an answer to such a question too: it is opened again then.
 */
import type { PagePort, ProbeAct } from '@localix-code/hands'
import { isPoint, readPressed, readSnapshot } from '@localix-code/hands'

import type { SpotShell } from '../platform/tauri-spot.ts'
import type { AppUnder, Known } from './app-known.ts'
import { appPage } from './app-page.ts'
import type { Asks } from './app-press.ts'
import { NOT_YET, SAID_NO } from './app-press.ts'
import { isLeave } from './press-rule.ts'

/** Its tab, and the desk's name for the place. */
export const SYSTEM = 'system'

const never = (why: string) => () => Promise.reject(new Error(why))

/** The desk's word for a person who is in another app, where what opens would lie over their work. */
const isAway = (error: unknown): boolean => /^(Error: )?away:/.test(String(error))

export function systemPage(
  shell: SpotShell,
  { desk }: AppUnder,
  asks: Asks,
  known: Known,
): PagePort {
  /** The person has said yes to what is done now: it is done before their eyes. */
  let agreed = false
  const asksHere: Asks = async (words, yes) => {
    const said = await asks(words, yes)
    agreed = said === true
    return said
  }
  const ask: SpotShell['ask'] = (at, what, args) =>
    shell.ask(at, what, { ...args, place: SYSTEM, ...(agreed ? { quiet: false } : {}) })
  const shown: SpotShell['ask'] = async (at, what, args) => {
    try {
      return await ask(at, what, args)
    } catch (error) {
      if (!isAway(error)) throw error
      const said = await asksHere('Open the menu bar’s panel here?', 'Open')
      if (said !== true) throw new Error(said === null ? NOT_YET : SAID_NO, { cause: error })
      return ask(at, what, args)
    }
  }
  const reopen = async (): Promise<boolean> => {
    const { opener } = known
    if (opener === null) return false
    const seen = readSnapshot(await ask(desk, 'outline', { named: opener.name }))
    const icon = seen.elements.find(
      ({ role, name }) => role === opener.role && name === opener.name,
    )
    if (icon === undefined) return false
    await ask(desk, 'act', { op: 'click', ref: icon.ref, epoch: seen.epoch })
    return true
  }
  const of: SpotShell = {
    ...shell,
    ask: shown,
    command: never('the app’s own menu is in the tab `app`'),
  }
  const page = appPage(
    of,
    { desk, name: 'macOS', settings: true, stays: true, reopen },
    asksHere,
    known,
  )
  const whole = async () => (await page.snapshot()).outline
  const act = async (one: ProbeAct) => {
    if (isPoint(one.ref) || isPoint(one.value ?? ''))
      throw new Error('a place is of the app’s picture: name a control here')
    const control = known.controls.get(one)
    const picked = one.op === 'select' ? (one.value ?? '') : ''
    if (isLeave(control?.name ?? '') || isLeave(picked))
      throw new Error('a permission is the person’s to give: leave it to them')
    agreed = false
    const acted = await page.act(one)
    if (control?.role === 'icon') known.opener = control
    return acted
  }
  return {
    ...page,
    act,
    // Its outline has all of it, what is scrolled away too.
    scroll: never('nothing is scrolled here: the outline has all of it'),
    seek: async ({ text }) => {
      const isThere = (await whole()).toLowerCase().includes(text.toLowerCase())
      return { found: isThere ? 'here' : 'none', screens: 0 }
    },
    read: async (offset, limit) => {
      const text = await whole()
      return { text: text.slice(offset, offset + limit), offset, total: text.length }
    },
    type: never('text goes to the app: `fill` a field here'),
    keys: async (keys) => readPressed(await ask(desk, 'keys', { keys })),
  }
}
