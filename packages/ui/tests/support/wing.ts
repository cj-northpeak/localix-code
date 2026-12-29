/** A shell with Localix Wing in it (`wing-port.ts`) that keeps what it is asked, for a test. */
import type { SpotLeaves } from '../../src/spot/spot-port.ts'
import type { WingPort, WingTold } from '../../src/wing/wing-port.ts'

type Called = readonly [string, ...(readonly unknown[])]

const LEAVES: SpotLeaves = { reads: true, sees: true }

/** `there`: what the system lets it do; null, this app has no Wing. */
export function fakeWing(there: Partial<SpotLeaves> | null = {}) {
  const called: Called[] = []
  const hearers = new Set<(told: WingTold) => void>()
  const call =
    (name: string) =>
    (...given: readonly unknown[]) =>
      void called.push([name, ...given])
  const tells = (told: WingTold) => {
    for (const hears of hearers) hears(told)
  }
  let now = there && { ...LEAVES, ...there }
  const port: WingPort = {
    there: () => Promise.resolve(now),
    hear: (hears) => {
      hearers.add(hears)
      return () => void hearers.delete(hears)
    },
    on: call('on'),
    full: call('full'),
    open: call('open'),
    from: call('from'),
    lands: call('lands'),
    look: call('look'),
    allow: call('allow'),
    now: call('now'),
  }
  return {
    port,
    called,
    tells,
    /** The calls of `name`, in order. */
    of: (name: string) => called.filter(([each]) => each === name).map(([, ...given]) => given),
    /** The system lets it do so much from now on, and it is told. */
    lets: (next: Partial<SpotLeaves>) => {
      now = { ...LEAVES, ...now, ...next }
      tells({ kind: 'there', there: now })
    },
  }
}
