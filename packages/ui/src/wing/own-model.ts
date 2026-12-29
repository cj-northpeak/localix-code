/**
 * The model that answers in Localix Wing, once the person has picked one of its own: in Settings, or in
 * Wing itself. Until then it is the open chat's. Both pages go by it, so it is the same one whether
 * Localix Code is open or not.
 */
import type { OptionView, SessionView, ViewState } from '@localix-code/contracts'

import { catalogOf, effortOption } from '../composer/model/model-catalog.ts'
import type { WingModel } from '../lib/preferences.ts'
import { preferences } from '../lib/preferences.ts'
import type { WingNow } from './wing-port.ts'

/** What is open, with the person's own model for Wing in the place of the chat's. */
export function withOwnModel<T extends WingNow>(now: T): T {
  const own = preferences().wingModel
  if (own === null) return now
  const { harness, option, value, level } = own
  return { ...now, harness, options: [{ option, value }, ...(level === null ? [] : [level])] }
}

/** What is picked in a session of Wing's: a model, maybe another agent's, or how long it thinks. */
interface Picked {
  readonly harness: string | null
  readonly option: string
  readonly value: string
}

const modelOf = (options: readonly OptionView[]): OptionView | null =>
  options.find(({ category }) => category === 'model') ?? null

/** The model as it is kept once that was picked there; null, the pick is of neither. */
export function modelPicked(
  { draft, connection }: ViewState,
  session: SessionView,
  { harness: other, option, value }: Picked,
): WingModel | null {
  const harness = other ?? session.harness?.id ?? null
  if (harness === null) return null
  const own = modelOf(session.options)
  if (option === own?.id || other !== null) {
    const all = [own, modelOf(draft.options)].flatMap(
      (each) => catalogOf(each, connection.harnesses, session.harness).entries,
    )
    // Another model has levels of its own.
    const name = all.find((entry) => entry.value === value)?.short ?? value
    return { harness, option, value, name, level: null }
  }
  if (option !== effortOption(session.options)?.id) return null
  const now = catalogOf(own, connection.harnesses, session.harness).current
  if (own === null || now === null) return null
  return { harness, option: own.id, value: now.value, name: now.short, level: { option, value } }
}
