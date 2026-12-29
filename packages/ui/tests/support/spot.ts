/**
 * What the tests of the window over other apps stand on: a place in an app, a machine that makes the
 * sessions it is asked for, and a shell that writes down what it is told.
 */
import type { Intent, SessionView } from '@localix-code/contracts'
import { sessionId } from '@localix-code/contracts'
import { EMPTY_STATE } from '@localix-code/view'

import type { PageStore } from '../../src/page/store.ts'
import type { Look, SpotNow, SpotPort, SpotPut, SpotTold } from '../../src/spot/spot-port.ts'

export const NOW: SpotNow = {
  project: '/w/shop',
  folder: '/w/shop',
  harness: 'codex',
  options: [{ option: 'model', value: 'codex/large' }],
}
export const LOOK: Look = {
  text: 'teh cat',
  window: 'w1',
  spot: {
    app: { id: 'com.apple.mail', name: 'Mail' },
    window: { title: 'Cats', file: null, address: null },
    path: [{ part: 'text', name: 'Message', value: 'teh cat', can: ['write'] }],
    chosen: { text: '', editable: true, files: [], rows: 0 },
    fields: 1,
  },
}

/** The window opened over a place, by the shortcut where nothing else is said. */
export const opened = (
  look: Look = LOOK,
  desk = 1,
  from: number | null = null,
  asked = true,
): Extract<SpotTold, { kind: 'opened' }> => ({
  kind: 'opened',
  desk,
  from,
  asked,
  look,
  now: NOW,
})

/** A machine that makes each session it is asked for, and the page's store over it. */
export function machine() {
  const posted: Intent[] = []
  const listeners = new Set<() => void>()
  let made = 0
  let view = { ...EMPTY_STATE, connection: { ...EMPTY_STATE.connection, phase: 'ready' as const } }
  let route: ReturnType<PageStore['snapshot']>['route'] = { kind: 'home' }
  const tell = () => {
    for (const listener of listeners) listener()
  }
  const answer = () => {
    const id = sessionId(`s${(made += 1)}`)
    if (id === null) throw new Error('fixture id rejected')
    const session = {
      id,
      items: [],
      options: [],
      harness: null,
      turn: { state: 'idle' },
    } as unknown as SessionView
    view = { ...view, open: { ...view.open, [id]: session } }
    route = { kind: 'session', session: id }
    tell()
  }
  const drafts = new Map<string, string>()
  const store = {
    host: {
      post: (intent: Intent) => posted.push(intent),
      signal: () => undefined,
      readDraft: (id: string) => ({ text: drafts.get(id) ?? '', parts: [] }),
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    snapshot: () => ({ view, route, asked: null }),
  } as unknown as PageStore
  return {
    store,
    posted,
    answer,
    of: (type: Intent['type']) => posted.filter((intent) => intent.type === type),
    /** Something of a session is told anew. */
    tells: (id: string, next: Partial<SessionView>) => {
      const at = sessionId(id)
      const session = at === null ? undefined : view.open[at]
      if (at === null || session === undefined) throw new Error('no session')
      view = { ...view, open: { ...view.open, [at]: { ...session, ...next } } }
      tell()
    },
    writes: (id: string, text: string) => void drafts.set(id, text),
    goes: (phase: 'ready' | 'stopped') => {
      view = { ...view, open: {}, connection: { ...view.connection, phase } } as typeof view
      tell()
    },
  }
}

/** `again`: what the shell sees as it looks again; `goes`: where it is once an app is opened by its name. */
export function shell(
  again: () => Look | null = () => null,
  goes: (app: string) => { readonly desk: number; readonly look: Look } = () => ({
    desk: 9,
    look: LOOK,
  }),
  puts: () => SpotPut = () => ({ kind: 'done' }),
  /** What the window has written down, now and from before. */
  shelf: { text: string | null } = { text: null },
) {
  const called: string[] = []
  let heard: ((told: SpotTold) => void) | null = null
  const port: SpotPort = {
    hear: (hears) => {
      heard = hears
      return () => undefined
    },
    around: () => {
      called.push('around')
      return Promise.resolve({ before: 'Do you like it?', after: '', page: '' })
    },
    again: (desk, any) => {
      called.push(`again ${desk}${any ? ' any' : ''}`)
      return Promise.resolve(again())
    },
    icon: () => Promise.resolve('data:image/png;base64,aGk='),
    commands: () => Promise.resolve([]),
    files: () => Promise.resolve(['prices.md']),
    shot: () => Promise.resolve({ kind: 'shot', mime: 'image/jpeg', data: 'aGk=' }),
    put: (_desk, text, how) => {
      called.push(`put ${how} ${text}`)
      return Promise.resolve(puts())
    },
    size: () => undefined,
    open: (from, asked) => void called.push(`open ${from}${asked ? '' : ' unasked'}`),
    go: (app, quiet) => {
      called.push(`go ${app}${quiet ? ' quiet' : ''}`)
      return Promise.resolve(goes(app))
    },
    where: (desk) => {
      called.push(`where ${desk}`)
      return Promise.resolve(goes('').look)
    },
    drag: () => void called.push('drag'),
    prefer: (chosen) => void called.push(`prefer ${JSON.stringify(chosen)}`),
    leave: (_desk, stays) => void called.push(stays ? 'folds' : 'leave'),
    release: (desk) => void called.push(`release ${desk}`),
    bring: (desk) => void called.push(`bring ${desk}`),
    chat: (text) => void called.push(`chat ${text}`),
    allow: () => undefined,
    voices: () => undefined,
    keep: () => Promise.resolve({ file: '/w/shop/ideas/2026-12/27-a.md', again: false }),
    unkeep: (file) => void called.push(`unkeep ${file}`),
    shelf: { read: () => shelf.text, write: (text) => void (shelf.text = text) },
    warn: (text) => void called.push(`warn ${text}`),
  }
  return { port, called, tell: (told: SpotTold) => heard?.(told) }
}

export const turns = async () => {
  for (let at = 0; at < 6; at += 1) await Promise.resolve()
}
