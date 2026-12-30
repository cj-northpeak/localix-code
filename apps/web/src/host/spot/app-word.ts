/**
 * Which acts on a control of the person's app wait for their word (`press-rule.ts`), and what they are asked: the
 * control by what they call it, and what a command is done to.
 */
import type { ProbeAct } from '@localix-code/hands'

import { calledOf, forChosen, forMenuOf, isCommand } from './app-asked.ts'
import type { Args, Known, Read } from './app-known.ts'
import { asksChoice, asksDrop, asksFirst, asksInSettings, isOfChosen } from './press-rule.ts'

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

/** Their rows are only chosen. */
const LISTS = new Set(['list', 'table', 'tree'])

/** Puts a question, which ends with what `of` says is chosen; it answers with what was asked, for the agent to know. */
export type Allowed = (words: string, yes: string, of?: () => Promise<string>) => Promise<string>

interface WordPorts {
  readonly ask: (what: string, args: Args) => Promise<unknown>
  readonly allowed: Allowed
  readonly known: Known
  readonly isSettings: () => boolean
  /** A control as it was read. */
  readonly readAs: (ref: string, epoch: string) => Read
}

export function wordFor({ ask, allowed, known, isSettings, readAs }: WordPorts) {
  const ofWhat = async (control: Read): Promise<string> => {
    const { menu } = known
    if (menu === null || !isCommand(control)) return ''
    if (menu.by.op === 'context') return forMenuOf(ask, menu.of)
    return isOfChosen(control.name) ? forChosen(ask) : ''
  }
  const allowedDrop = (control: Read, onto: Read) =>
    allowed(`Drop ${calledOf(control)} on ${calledOf(onto)}`, 'Drop')
  const agreedChoice = (control: Read, value: string) => {
    if (!asksChoice(control.role, value)) return null
    return allowed(`Choose “${value}” in ${calledOf(control)}`, 'Choose')
  }
  /** The person's word for the act, where it needs one; null, it does not. */
  const agreed = async ({ op, value = '', epoch }: ProbeAct, control: Read) => {
    if (op === 'drag') {
      const onto = readAs(value, epoch)
      return isSettings() || asksDrop(calledOf(onto)) ? allowedDrop(control, onto) : null
    }
    const { role, leads = false } = control
    // Rows of a list are only chosen; what would be pressed among them the desk tells by its name.
    if (op === 'select' && !LISTS.has(role)) return agreedChoice(control, value)
    const rule = isSettings() ? asksInSettings : asksFirst
    // One with no name may say what it is in other words.
    if (!rule({ op, role, name: control.name || (control.says ?? ''), leads })) return null
    const does = TURNED.has(role) ? 'Change' : 'Press'
    return allowed(`${does} ${calledOf(control)}`, does, () => ofWhat(control))
  }
  return { agreed, agreedChoice, allowedDrop }
}
