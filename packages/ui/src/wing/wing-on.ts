/**
 * Localix Wing as this window has it (docs/ui.md "Localix Wing"): how it stands, told by the host's
 * shell (`setWing`), and the person's switch, off until they choose it (this device's preference).
 * The switch says what is: Wing quit by its own icon is off here, and one the person opened by itself
 * is on. Off, nothing of it is there but the button that opens it: its shortcut is not taken nor
 * listed (`workspace/anywhere.ts`) and nothing is told of what is open (`open-now.ts`).
 */
import { useSyncExternalStore } from 'react'

import {
  preferences,
  preferencesKept,
  setPreference,
  takeChosen,
  watchPreferences,
} from '../lib/preferences.ts'
import type { SpotLeaves } from '../spot/spot-port.ts'
import type { WingPort, WingThere } from './wing-port.ts'

/** How it stands now, and the person's switch. */
export interface WingState {
  readonly there: WingThere
  readonly on: boolean
}

let port: WingPort | null = null
let now: WingState | null = null
/** Each is told whether the person has just chosen the change. */
const watchers = new Set<(chosen: boolean) => void>()

function put(next: WingState | null, chosen: boolean): void {
  if (JSON.stringify(next) === JSON.stringify(now)) return
  now = next
  for (const watcher of watchers) watcher(chosen)
}

/** What the switch is to be, as Wing stands: quit, or opened, by the person without it. */
const meant = (there: WingThere, on: boolean): boolean => (on ? !there.left : there.runs)

/** The host's shell, once at the page's start; the returned call takes it away (a test). */
export function setWing(next: WingPort): () => void {
  port = next
  let stops: readonly (() => void)[] = []
  const begin = (first: WingThere | null) => {
    if (first === null || port !== next) return
    setPreference('wing', meant(first, preferences().wing))
    let on = preferences().wing
    let looks = preferencesKept()
    next.looks(looks)
    next.on(on)
    put({ there: first, on }, false)
    const follow = () => {
      const kept = preferencesKept()
      if (kept !== looks) next.looks(kept)
      looks = kept
      const wanted = preferences().wing
      if (wanted === on) return
      on = wanted
      next.on(on)
      put(now === null ? null : { ...now, on }, true)
    }
    const hear = (there: WingThere) => {
      put({ there, on }, false)
      setPreference('wing', meant(there, on))
    }
    stops = [watchPreferences(follow), next.hear(hear), next.chosen(takeChosen)]
  }
  // A shell that cannot say has no Wing, and nothing of it shows.
  next.there().then(begin, () => undefined)
  return () => {
    for (const stop of stops) stop()
    if (port !== next) return
    port = null
    put(null, false)
  }
}

/** The person's switch. */
export const switchWing = (on: boolean): void => setPreference('wing', on)

/** Opens it over the app in front: turned on by that, where it was off. */
export function openWing(): void {
  switchWing(true)
  port?.open()
}

/** Has the system ask the person for its leave. */
export const allowWing = (what: keyof SpotLeaves): void => port?.allow(what)

const look = (): void => port?.look()

/** Looks again what the system lets it do each time the window comes back in front, as the person
 *  gives a leave in the system's own settings; now too. The returned call stops. */
export function watchLeaves(front: EventTarget = globalThis.window): () => void {
  look()
  front.addEventListener('focus', look)
  return () => front.removeEventListener('focus', look)
}

/** Whether it is there and the person has it on. */
export const wingOn = (): boolean => now?.on === true

/** Calls `watcher` as any of it changes, with whether the person has just chosen that. */
export function followWing(watcher: (chosen: boolean) => void): () => void {
  watchers.add(watcher)
  return () => void watchers.delete(watcher)
}

/** What there is of it, drawn again as it changes; null where there is no Wing. */
export const useWing = (): WingState | null => useSyncExternalStore(followWing, () => now)
