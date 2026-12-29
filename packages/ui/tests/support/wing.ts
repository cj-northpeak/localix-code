/** A shell with Localix Wing beside it (`wing-port.ts`) that keeps what it is asked, for a test. */
import type { WingPort, WingThere } from '../../src/wing/wing-port.ts'

type Called = readonly [string, ...(readonly unknown[])]

const THERE: WingThere = { runs: true, reads: true, sees: true, left: false }

const heardBy =
  <T>(all: Set<(told: T) => void>) =>
  (hears: (told: T) => void) => {
    all.add(hears)
    return () => void all.delete(hears)
  }

/** `there`: how Wing stands; null, this app has none. */
export function fakeWing(there: Partial<WingThere> | null = {}) {
  const called: Called[] = []
  const chats = new Set<(text: string) => void>()
  const chosen = new Set<(chosen: string) => void>()
  const hearers = new Set<(there: WingThere) => void>()
  const call =
    (name: string) =>
    (...given: readonly unknown[]) =>
      void called.push([name, ...given])
  let now = there && { ...THERE, ...there }
  const port: WingPort = {
    there: () => Promise.resolve(now),
    hear: heardBy(hearers),
    on: call('on'),
    open: call('open'),
    look: call('look'),
    allow: call('allow'),
    now: call('now'),
    looks: call('looks'),
    chosen: heardBy(chosen),
    chats: heardBy(chats),
  }
  return {
    port,
    called,
    /** The calls of `name`, in order. */
    of: (name: string) => called.filter(([each]) => each === name).map(([, ...given]) => given),
    chooses: (what: object) => chosen.forEach((hears) => hears(JSON.stringify(what))),
    chat: (text: string) => chats.forEach((hears) => hears(text)),
    /** Wing stands so from now on, and says it. */
    stands: (next: Partial<WingThere>) => {
      now = { ...THERE, ...now, ...next }
      for (const hears of hearers) hears(now)
    },
  }
}
