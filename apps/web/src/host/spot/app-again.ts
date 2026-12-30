/**
 * An act on a control that has gone from under it, done on the one that stands for it now. A ref is of
 * one outline, and an app draws its controls anew: the person opens the window again, or answers a
 * question about a panel, which shuts by that very press. The control of the same kind and name is
 * then the one that was meant; where several are, none is.
 */
import type { Acted, ProbeAct } from '@localix-code/hands'

import type { Outline, Read } from './app-known.ts'
import { bookOf } from './app-known.ts'

const isStale = (error: unknown): boolean => /^(Error: )?stale:/.test(String(error))

/** How long what was opened again may take to show its controls, and between two looks. */
const LATE_MS = 1500
const ANYWAY_MS = 250

interface AgainPorts {
  readonly outline: Outline
  /** One act as the desk does it. */
  readonly act: (one: ProbeAct) => Promise<Acted>
  /** Shows again what the control stood in; false, nothing is known to. */
  readonly reopen: () => Promise<boolean>
  /** Until something has changed, or for so long. */
  readonly changed: (most: number) => Promise<void>
}

export function again({ outline, act, reopen, changed }: AgainPorts) {
  const now = async ({ role, name, of }: Read, isAgreed: boolean) => {
    if (name === '') return null
    const { elements, epoch } = await outline({ named: name })
    const alike = elements.filter((one) => one.role === role && one.name === name)
    // What the person agreed to is of the very row they were told of, though one alone has such a button by now.
    const found = isAgreed || alike.length > 1 ? alike.filter((one) => one.of === of) : alike
    const [one] = found
    return one === undefined || found.length > 1 ? null : { ref: one.ref, epoch }
  }
  const late = async (control: Read, isAgreed: boolean) => {
    const end = Date.now() + LATE_MS
    for (;;) {
      const found = await now(control, isAgreed)
      const left = end - Date.now()
      if (found !== null || left <= 0) return found
      await changed(Math.min(left, ANYWAY_MS))
    }
  }
  /** `anywhere`: in another window of the app too, which one that sends or pays is never looked for in. */
  return async (one: ProbeAct, control: Read, anywhere: boolean): Promise<Acted> => {
    try {
      return await act(one)
    } catch (error) {
      // Where a drag lets go is a ref too, of the same old outline.
      if (!isStale(error) || one.op === 'drag') throw error
      const isAgreed = one.asked === true
      const found =
        (await now(control, isAgreed)) ?? ((await reopen()) ? await late(control, isAgreed) : null)
      if (found === null || (!anywhere && bookOf(found.epoch) !== bookOf(one.epoch))) throw error
      return act({ ...one, ...found })
    }
  }
}
