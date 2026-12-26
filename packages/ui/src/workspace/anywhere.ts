/**
 * The shortcuts that work in any app (docs/ui.md "The keyboard reaches everything"): New Session
 * from Any App brings the window in front on a new chat, and two work on the text of the app in
 * front while the person has that on (`write/write-on.ts`). The system gives such a key to the
 * app's shell alone, so a host with one takes them (`takeAnywhereKeys`) and is told each chord by
 * the key's id as the person changes it, takes it off or no longer wants it; one that is not
 * wanted, or a host that takes none (a browser), has it in no list of Settings.
 */
import { showToast } from '../toast/store.ts'
import { followWrite, writeOn } from '../write/write-on.ts'
import type { AnywhereKeyId, WorkspaceKey } from './key-table.ts'
import { isAnywhere, onMac, WORKSPACE_KEYS } from './key-table.ts'
import { keyLabel } from './keys.ts'
import { bindings, followBindings } from './shortcuts.ts'

let taken = false

/** When each is wanted; one not named here always is. */
const WANTED: Partial<Record<AnywhereKeyId, () => boolean>> = {
  'write-anywhere': writeOn,
  'translate-anywhere': writeOn,
}
const wanted = (id: AnywhereKeyId): boolean => WANTED[id]?.() ?? true

const IDS = WORKSPACE_KEYS.filter(isAnywhere).map((key) => key.id)

/** The shortcuts this host has now: all, or all but those that would need the system's keys or
 *  are not wanted. */
export const hostKeys = (): readonly WorkspaceKey[] =>
  WORKSPACE_KEYS.filter((key) => !isAnywhere(key) || (taken && wanted(key.id)))

/** Takes the chord `keys` from the system for the key `id`, or gives its chord back with null. */
type TakeKeys = (id: AnywhereKeyId, keys: string | null) => Promise<unknown>

/**
 * The host takes the keys from the system: `take` is given each chord now and at each change of
 * it; one the system refuses, as another app holds it, is said to the person who has just chosen
 * it. The returned call stops.
 */
export function takeAnywhereKeys(take: TakeKeys): () => void {
  taken = true
  const held = new Map<AnywhereKeyId, string>()
  const again = (chosen: boolean) => {
    for (const id of IDS) {
      const keys = wanted(id) ? bindings()[id] : null
      if (keys === (held.get(id) ?? null)) continue
      if (keys === null) held.delete(id)
      else held.set(id, keys)
      take(id, keys).catch(() => {
        if (keys === null || !chosen) return
        showToast(`${keyLabel(keys, onMac())} is taken`, 'calm', {
          detail: 'Another app may have it. Choose other keys in Settings.',
        })
      })
    }
  }
  again(false)
  const stops = [followBindings(() => again(true)), followWrite(again)]
  return () => {
    taken = false
    for (const stop of stops) stop()
  }
}
