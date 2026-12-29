/**
 * How a question to the person names what is acted on in an app: a control by what they call it, and a
 * command by what it is done to. “Move to Trash” alone would be agreed to for a file they did not mean.
 */
import { array, fields, number, string } from '@localix-code/contracts'
import { shortName } from '@localix-code/hands'
import { keyLabel } from '@localix-code/ui'

import type { Args, Read } from './app-known.ts'

/** What of a name a question has room for. */
const SHOWN = 60
const quoted = (name: string): string =>
  `“${name.length > SHOWN ? `${name.slice(0, SHOWN - 1).trimEnd()}…` : name}”`

/** What a question calls a control: its name; one that has none, what stands by it. */
export function calledOf(control: Read): string {
  const name = shortName(control)
  if (name !== '') return quoted(name)
  return control.of === undefined
    ? `a ${control.role}`
    : `the ${control.role} by ${quoted(control.of)}`
}

/** The parts of a chord that agents write in words of their own. */
const PARTS: Readonly<Record<string, string>> = {
  meta: 'cmd',
  command: 'cmd',
  control: 'ctrl',
  option: 'alt',
  return: 'enter',
  arrowup: 'up',
  arrowdown: 'down',
  arrowleft: 'left',
  arrowright: 'right',
}

/** What a question calls keys pressed together: ⌘Q, as their Mac writes it; Return alone by its name. */
export function keysOf(chord: string): string {
  const parts = chord
    .toLowerCase()
    .split('+')
    .map((part) => PARTS[part] ?? part)
  const words = parts.join('+')
  return words === 'enter' ? 'Return' : keyLabel(words, true)
}

const chosen = fields({ names: array(string), count: number })

/** The roles of a menu's commands. */
const COMMANDS = new Set(['menuitem', 'menuitemcheckbox', 'menuitemradio'])
export const isCommand = ({ role }: Pick<Read, 'role'>): boolean => COMMANDS.has(role)

type Ask = (what: string, args: Args) => Promise<unknown>

/** What is chosen in the app, as a question ends with it: ` for “note.txt”`; empty, nobody knows. */
export async function forChosen(ask: Ask): Promise<string> {
  const { names, count } = await pickedNow(ask)
  if (count > 1) return ` for ${count} chosen items`
  return names[0] === undefined ? '' : ` for ${quoted(names[0])}`
}

/** What a command of a control's own `menu` is of: that control, and all that is chosen with it where
 *  it is one of them. */
export async function forMenuOf(ask: Ask, menu: Read): Promise<string> {
  const name = shortName(menu)
  const { names, count } = await pickedNow(ask)
  if (name === '') return ''
  if (count < 2) return ` for ${quoted(name)}`
  if (names.includes(name)) return ` for ${quoted(name)} and all ${count} that are chosen`
  // Only the first names are told: it may be one of the rest.
  return names.length < count
    ? ` for ${quoted(name)}, with ${count} items chosen`
    : ` for ${quoted(name)}`
}

/** Not known is no reason not to ask: the question stands without it. */
const pickedNow = async (ask: Ask) =>
  chosen(await ask('chosen', {}).catch(() => null)) ?? { names: [], count: 0 }
