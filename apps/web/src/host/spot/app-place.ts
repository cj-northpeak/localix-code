/**
 * A place of the last picture (`at 640,380`) as what is done there: the control that stands under it,
 * pressed and asked about as any other. Where none stands nobody can tell what a press does, so the
 * person is asked whatever it is, and only then the pointer goes there. The desk knows where the
 * window stood as the picture was taken, and refuses a place of one that has moved since.
 */
import type { Acted, ActOp, ProbeAct } from '@localix-code/hands'
import { pointOf } from '@localix-code/hands'

import type { Args, Known, Outline } from './app-known.ts'

const NO_PICTURE =
  'a place is one of the last picture of the app: take a `screenshot` first, or name a control'
const NOTHING_THERE = 'no control stands there: name one by its ref or its words'

/** What a pointer may do where no control stands, as the person is asked about it. */
const BARE: Readonly<Partial<Record<ActOp, string>>> = {
  click: 'Click',
  double: 'Double-click',
  context: 'Right-click',
}

/** The app's side of it: its controls, an act on one of them, and the person's word. */
interface PlacePorts {
  readonly known: Known
  readonly outline: Outline
  readonly ask: (what: string, args: Args) => Promise<unknown>
  readonly allowed: (words: string, yes: string) => Promise<string>
  /** An act on a control by its ref. */
  readonly act: (one: ProbeAct) => Promise<Acted>
}

/** Acts wherever they are named: a control by its ref, or a place. */
export function placed({ known, outline, ask, allowed, act }: PlacePorts) {
  /** A place, as the desk is asked about it; null, `ref` is a control's. */
  const placeOf = (ref: string) => {
    const point = pointOf(ref)
    if (point === null) return null
    if (known.picture === null) throw new Error(NO_PICTURE)
    return { ...point, ...known.picture }
  }
  /** The control that stands there now; null, none does. */
  const under = async (at: Args) => {
    const { elements, epoch } = await outline({ at })
    const [control] = elements
    return control === undefined ? null : { ...control, epoch }
  }
  /** A drag lets go over a control, which a place is turned into. */
  const landing = async (one: ProbeAct): Promise<ProbeAct> => {
    const at = one.op === 'drag' ? placeOf(one.value ?? '') : null
    if (at === null) return one
    const control = await under(at)
    if (control === null) throw new Error(NOTHING_THERE)
    return { ...one, value: control.ref }
  }
  return async (given: ProbeAct): Promise<Acted> => {
    const one = await landing(given)
    const at = placeOf(one.ref)
    if (at === null) return act(one)
    const control = await under(at)
    if (control !== null) {
      const { ref, epoch, role, name } = control
      const acted = await act({ ...one, ref, epoch })
      return { ...acted, on: name === '' ? role : `${role} “${name}”` }
    }
    const does = BARE[one.op]
    if (does === undefined) throw new Error(NOTHING_THERE)
    await allowed(`${does} a place with no name`, does)
    // Whatever has the keys after it, nobody knows its name.
    known.at = null
    await ask('act', { op: one.op, at })
    return { on: 'a place with no name' }
  }
}
