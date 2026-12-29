/**
 * The mode a chat begins in that is made for the window over other apps (`ChatStart`): asked for one thing
 * after another, it does not stop at each step. It is no choice of the person's, so nothing keeps it
 * as their last; in the chat they change it as in any other.
 */
import type { SetSessionConfigOptionRequest } from '@localix-ai/localixd-sdk'
import type { OptionView, SessionId } from '@localix-code/contracts'

import { typedOf } from './options.ts'
import type { Tx } from './tx.ts'
import { call } from './tx.ts'

/** Modes in which an agent goes on by itself and asks only for what is past its bounds, the best
 *  first; full access is never one of them. */
const ALONE = ['auto', 'agent', 'acceptEdits', 'build', 'code'] as const
/** A mode's name: some agents give it as an address that ends in it. */
const modeName = (value: string): string => value.slice(value.lastIndexOf('#') + 1)

/** Puts it in that mode; an agent with none stays in its own. */
export function goesAlone(tx: Tx, session: SessionId, options: readonly OptionView[]): void {
  const mode = options.find((option) => option.category === 'mode')
  if (mode === undefined || !('choices' in mode)) return
  const values = mode.choices.groups.flatMap((group) => group.values.map(({ value }) => value))
  const value = ALONE.flatMap((name) => values.filter((one) => modeName(one) === name))[0]
  const typed = value === undefined || value === mode.value ? null : typedOf(mode, value)
  if (typed === null) return
  const params = {
    sessionId: session,
    configId: mode.id,
    ...typed,
  } as SetSessionConfigOptionRequest
  call(tx, 'session/set_config_option', params, { kind: 'option', session })
}
