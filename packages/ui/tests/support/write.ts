/** A shell with a way to other apps (`write-port.ts`) that keeps what it is asked, for a test. */
import type { WritePort, WriteThere, WriteTold } from '../../src/write/write-port.ts'

type Called = readonly [string, ...(readonly unknown[])]

export function fakeWrite(there: WriteThere | null = { reads: true, sees: true }) {
  const called: Called[] = []
  const heard = new Set<(told: WriteTold) => void>()
  const chats = new Set<(text: string) => void>()
  const call =
    (name: string) =>
    (...given: readonly unknown[]) =>
      void called.push([name, ...given])
  let now = there
  const port: WritePort = {
    there: () => Promise.resolve(now),
    on: call('on'),
    allow: call('allow'),
    now: call('now'),
    chats: (hears) => {
      chats.add(hears)
      return () => void chats.delete(hears)
    },
    card: {
      hear: (hears) => {
        heard.add(hears)
        return () => void heard.delete(hears)
      },
      ask: call('ask'),
      change: call('change'),
      stop: call('stop'),
      leave: call('leave'),
      put: (text, how) => {
        called.push(['put', text, how])
        return Promise.resolve({ kind: 'done' })
      },
      size: call('size'),
      chat: call('chat'),
      allow: call('allow'),
    },
  }
  return {
    port,
    called,
    /** The calls of `name`, in order. */
    of: (name: string) => called.filter(([each]) => each === name).map(([, ...given]) => given),
    tell: (told: WriteTold) => heard.forEach((hears) => hears(told)),
    chat: (text: string) => chats.forEach((hears) => hears(text)),
    /** What the system allows from now on. */
    allows: (next: WriteThere) => {
      now = next
    },
  }
}
