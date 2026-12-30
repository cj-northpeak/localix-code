/**
 * What the person picked last for a chat is what the next chat starts with: the model of all, the
 * mode and every other option (the thought level and the like) by harness, kept in the settings
 * every client shares. One rule for each place a chat begins: the new chat's page, a model picked
 * in a started chat, the window over other apps. A chat that stands keeps its own, which localixd
 * remembers; nothing here changes one.
 *
 * A value the chosen model does not offer stays kept and counts again with a model that has it.
 */
import type { InitialSessionConfigOption } from '@localix-ai/localixd-sdk'
import type { HarnessId, OptionView } from '@localix-code/contracts'
import { PREFS, withRecentMode, withRecentModel, withRecentOption } from '@localix-code/contracts'

import { putPref } from './prefs.ts'
import type { Tx } from './tx.ts'

type Value = string | boolean

/** The name the picks of a chat whose harness nobody said are kept under. */
const UNNAMED = 'default'

const MODE = 'mode'

/** A model picked: first in the recent list, kept for every client. */
export function noteModel(tx: Tx, value: string): void {
  const recent = tx.state.view.settings.recentModels
  if (recent[0] === value) return
  putPref(tx, PREFS.recentModels.key, withRecentModel(recent, value))
}

function noteMode(tx: Tx, harness: string, value: string): void {
  const recent = tx.state.view.settings.recentModes
  if (value === '' || recent[harness] === value) return
  putPref(tx, PREFS.recentModes.key, withRecentMode(recent, harness, value))
}

/** The person picked `value` for `option` in a chat of `harness`, or for a new one. */
export function notePick(
  tx: Tx,
  harness: HarnessId | null,
  option: OptionView,
  value: Value,
): void {
  const of = harness ?? UNNAMED
  if (option.category === 'model')
    return typeof value === 'string' ? noteModel(tx, value) : undefined
  if (option.category === MODE)
    return typeof value === 'string' ? noteMode(tx, of, value) : undefined
  const recent = tx.state.view.settings.recentOptions
  if (recent[of]?.[option.id] === value) return
  putPref(tx, PREFS.recentOptions.key, withRecentOption(recent, of, option.id, value))
}

/** What was picked last for `option` with `harness`; undefined, nothing, or it is a model. */
export function pickedLast(
  tx: Tx,
  harness: HarnessId | null,
  option: OptionView,
): Value | undefined {
  const of = harness ?? UNNAMED
  const { recentModes, recentOptions } = tx.state.view.settings
  if (option.category === 'model') return undefined
  return option.category === MODE ? recentModes[of] : recentOptions[of]?.[option.id]
}

const entry = (configId: string, value: Value): InitialSessionConfigOption =>
  typeof value === 'boolean'
    ? { configId, type: 'boolean', value }
    : { configId, type: 'id', value }

/** Every other option picked last with `harness`, as a new chat's first values. localixd leaves out
 *  what the chat's model does not offer. */
export function lastOptions(tx: Tx, harness: HarnessId | null): InitialSessionConfigOption[] {
  const kept = tx.state.view.settings.recentOptions[harness ?? UNNAMED] ?? {}
  return Object.entries(kept).map(([id, value]) => entry(id, value))
}

/** The mode picked last with `harness`, by the id modes go by. */
export function lastMode(tx: Tx, harness: HarnessId | null): InitialSessionConfigOption[] {
  const mode = harness ? tx.state.view.settings.recentModes[harness] : undefined
  return mode ? [entry(MODE, mode)] : []
}

/** `first` and, after it, the values of `more` for options it does not name. */
export function besides(
  first: readonly InitialSessionConfigOption[],
  more: readonly InitialSessionConfigOption[],
): InitialSessionConfigOption[] {
  const named = new Set(first.map(({ configId }) => configId))
  return [...first, ...more.filter(({ configId }) => !named.has(configId))]
}
