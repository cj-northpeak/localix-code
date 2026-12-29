/**
 * The mode a window's own session is put in (`OwnStart`): asked for one thing after another, it does not
 * stop at each step. An agent whose process was started again is in the mode it starts in, so it is
 * asked for as the session is made and as it is opened again.
 */
import type { OptionView, SessionId } from '@localix-code/contracts'

import { onOptionIntent } from './options.ts'
import type { Tx } from './tx.ts'

/** Modes in which an agent goes on by itself and asks only for what is past its bounds, the best
 *  first; full access is never one of them. */
const ALONE = ['auto', 'agent', 'acceptEdits', 'build', 'code'] as const
/** A mode's name: some agents give it as an address that ends in it. */
const modeName = (value: string): string => value.slice(value.lastIndexOf('#') + 1)

/** A window's own session is asked for one thing after another: it begins in a mode that does not
 *  stop at each step; an agent with none stays in its own. */
export function goesAlone(tx: Tx, session: SessionId, options: readonly OptionView[]): void {
  const mode = options.find((option) => option.category === 'mode')
  if (mode === undefined || !('choices' in mode)) return
  const values = mode.choices.groups.flatMap((group) => group.values.map(({ value }) => value))
  const value = ALONE.flatMap((name) => values.filter((one) => modeName(one) === name))[0]
  if (value !== undefined && value !== mode.value)
    onOptionIntent(tx, { type: 'option', session, option: mode.id, value })
}
