/**
 * Whether the text of other apps is worked on from here (docs/ui.md "Over other apps"): the host's
 * shell has a way there (`setWrite`), its system has one, and the person has it on, off until they
 * choose it (this device's preference). Off, nothing of it is there: its keys are not taken nor
 * listed (`workspace/anywhere.ts`) and nothing is told of what is open (`open-now.ts`). The shell
 * hears the switch as the page starts and at each change, with whether the person pressed it here
 * just now, so the system asks them for its leave then and at no other time.
 */
import { useSyncExternalStore } from 'react'

import { preferences, setPreference, watchPreferences } from '../lib/preferences.ts'
import type { WriteLeave, WritePort, WriteThere } from './write-port.ts'

/** What the system allows now, and the person's switch. */
interface WriteState {
  readonly there: WriteThere
  readonly on: boolean
}

let port: WritePort | null = null
let now: WriteState | null = null
/** The person is pressing the switch here: the change is theirs, not another window's. */
let pressing = false
/** Each is told whether the person has just chosen the change. */
const watchers = new Set<(chosen: boolean) => void>()

function put(next: WriteState | null, chosen: boolean): void {
  if (JSON.stringify(next) === JSON.stringify(now)) return
  now = next
  for (const watcher of watchers) watcher(chosen)
}

/** Asks the system again what it allows: the person gives a leave in its own settings. */
export async function lookAgain(): Promise<void> {
  const asked = port
  const there = (await asked?.there()) ?? null
  if (port === asked && now !== null && there !== null) put({ ...now, there }, false)
}

const nothing = () => {}

/** The host's shell, once at the page's start; the returned call takes it away (a test). */
export function setWrite(next: WritePort): () => void {
  port = next
  let stop = nothing
  const begin = (there: WriteThere | null) => {
    if (there === null || port !== next) return
    let on = preferences().writeAnywhere
    next.on(on, false)
    put({ there, on }, false)
    stop = watchPreferences(() => {
      const wanted = preferences().writeAnywhere
      if (wanted === on) return
      on = wanted
      next.on(on, pressing)
      put(now === null ? null : { ...now, on }, true)
    })
  }
  // A shell that cannot say has no way to other apps, and nothing of it shows.
  next.there().then(begin, () => undefined)
  return () => {
    stop()
    if (port !== next) return
    port = null
    put(null, false)
  }
}

/** The person's switch, pressed here. */
export function switchWrite(on: boolean): void {
  pressing = true
  setPreference('writeAnywhere', on)
  pressing = false
}

/** Has the system ask the person for its leave. */
export const allowWrite = (what: WriteLeave): void => port?.allow(what)

/** Whether it works now: there is a way to other apps, and the person has it on. */
export const writeOn = (): boolean => now?.on === true

/** Calls `watcher` as any of it changes, with whether the person has just chosen that. */
export function followWrite(watcher: (chosen: boolean) => void): () => void {
  watchers.add(watcher)
  return () => void watchers.delete(watcher)
}

/** What there is of it, drawn again as it changes; null where there is no way to other apps. */
export const useWrite = (): WriteState | null => useSyncExternalStore(followWrite, () => now)
