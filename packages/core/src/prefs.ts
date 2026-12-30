/**
 * The person's settings, kept by localixd for every client of it (`@localix-code/contracts`
 * `PREFS`): asked once the daemon is ready (`_ai.localix/prefs/get`), followed by what it says
 * when any client changes one (`_ai.localix/prefs/changed`), and changed by a page's `setting`
 * (`_ai.localix/prefs/set`). A change shows at once; the daemon's answer is the map that stays,
 * and a refused one is said and the map asked again. What the person picks for a chat is kept here too
 * (`picks.ts`).
 */
import type { CoreIntent } from '@localix-code/contracts'
import {
  PAGE_FLAG_PREFIX,
  PREFS,
  fitsSetting,
  flagsOf,
  isFlagName,
  settingsOf,
} from '@localix-code/contracts'

import type { CallError } from './link.ts'
import type { Tx } from './tx.ts'
import { call, emit, log } from './tx.ts'
import { child, obj } from './wire.ts'

/**
 * The map shown: the settings always, the page flags once the daemon has answered (`heard`), so a
 * page that waits on a flag (the welcome) never acts on one only this client has guessed.
 */
function show(tx: Tx, prefs: Readonly<Record<string, unknown>>, heard: boolean): void {
  tx.state = { ...tx.state, prefs, prefsHeard: heard }
  emit(tx, { op: 'settings', settings: settingsOf(prefs) })
  if (heard) emit(tx, { op: 'flags', flags: flagsOf(prefs) })
}

/** One key set: shown at once and sent; the daemon's answer is the map that stays. */
export function putPref(tx: Tx, key: string, value: unknown): void {
  const prefs: Record<string, unknown> = { ...tx.state.prefs, [key]: value }
  // Null takes the key away, in the daemon and so here.
  if (value === null) delete prefs[key]
  show(tx, prefs, tx.state.prefsHeard)
  call(tx, '_ai.localix/prefs/set', { key, value }, { kind: 'pref' })
}

export function askPrefs(tx: Tx): void {
  call(tx, '_ai.localix/prefs/get', {}, { kind: 'prefs' })
}

/** The map in a result or a notification; anything else is an empty one. */
export function onPrefs(tx: Tx, payload: unknown): void {
  show(tx, child(obj(payload), 'prefs') ?? {}, true)
}

export function onPrefsFailed(tx: Tx, error: CallError): void {
  log(tx, 'warn', `the settings could not be read from localixd: ${error.message}`)
}

export function onPrefFailed(tx: Tx, error: CallError): void {
  log(tx, 'warn', `a setting could not be kept: ${error.message}`)
  askPrefs(tx)
}

export function onSettingIntent(
  tx: Tx,
  intent: Extract<CoreIntent, { readonly type: 'setting' }>,
): void {
  if (!fitsSetting(intent.field, intent.value)) {
    return log(tx, 'warn', `the setting '${intent.field}' does not take that value`)
  }
  putPref(tx, PREFS[intent.field].key, intent.value)
}

/** A page flag set (`true`) or cleared (the key taken away, so an unset flag costs no key). */
export function onFlagIntent(tx: Tx, intent: Extract<CoreIntent, { readonly type: 'flag' }>): void {
  if (!isFlagName(intent.name)) return log(tx, 'warn', `'${intent.name}' is not a page flag`)
  putPref(tx, `${PAGE_FLAG_PREFIX}${intent.name}`, intent.on ? true : null)
}
