/**
 * The sessions of the window over other apps: its own ones, in no list (`OwnStart`), made in the
 * folder and with the agent and model of what is open. One is always made ahead, so the window
 * opens on a session that can be asked at once. Each that was talked in is kept
 * (`spot-history.ts`), one whose agent failed too: the next message goes on with it, and it is opened again
 * after the window or localixd was started anew. Only past a great many does the one left longest ago go.
 */
import type { OwnStart, SessionId } from '@localix-code/contracts'
import { harnessId } from '@localix-code/contracts'

import { BUSY } from '../lib/session-facts.ts'
import type { PageStore } from '../page/store.ts'
import type { SpotNow } from './spot-port.ts'

/** How long a session may take to be made before it is asked for again. */
const MADE_MS = 15_000
/** How many talks are kept: past it the one left longest ago goes. */
const KEPT_MOST = 24

export type Later = (run: () => void, ms: number) => () => void

export const later: Later = (run, ms) => {
  const timer = setTimeout(run, ms)
  return () => clearTimeout(timer)
}

const connected = (store: PageStore): boolean => store.snapshot().view.connection.phase === 'ready'

/** Asks for a session of what is open; it comes as the page's route. */
function askFor(store: PageStore, now: SpotNow): void {
  const own: OwnStart = { options: now.options }
  const harness = now.harness === null ? null : harnessId(now.harness)
  const start = { harness, cwd: now.folder, prompt: null, model: null, own }
  store.host.post({ type: 'session.new', ...start })
}

export class SpotSessions {
  private readonly known = new Set<SessionId>()
  private wanted: SpotNow | null = null
  /** The one made ahead, and of what. */
  private spare: SessionId | null = null
  private made = ''
  /** When the next one was asked for; null, none is on its way. */
  private asked: number | null = null
  /** The one that is talked in now. */
  private talk: SessionId | null = null
  /** All that were, the one left last at the end. */
  private readonly talks = new Set<SessionId>()
  /** Asked to be opened again, and here since: one that is here no more then is gone. */
  private readonly opened = new Map<SessionId, boolean>()
  /** One made ahead before the window was started again: nobody needs it. */
  private stale: SessionId | null = null
  private readonly unfollow: () => void

  constructor(
    private readonly store: PageStore,
    private readonly changed: () => void,
  ) {
    this.unfollow = store.subscribe(() => this.heard())
  }

  /** The session of the window now; null while it is still being made. */
  current(): SessionId | null {
    return this.talk ?? this.spare
  }

  /** Whether it was talked in and is there still. */
  readonly has = (id: SessionId): boolean => this.talks.has(id)

  /** Those of before the window was started again, the last one first. */
  restore(talks: readonly SessionId[], spare: SessionId | null): void {
    for (const id of talks.toReversed()) {
      this.known.add(id)
      this.talks.add(id)
    }
    this.stale = spare
    this.make()
  }

  /** The one nothing was asked in yet. */
  ahead(): SessionId | null {
    return this.spare ?? this.stale
  }

  /** What is open changed. */
  now(now: SpotNow): void {
    this.wanted = now
    this.make()
  }

  /** What is wanted has changed in the very session that stands: a model was picked there. */
  agrees(now: SpotNow): void {
    this.wanted = now
    if (this.spare !== null) this.made = JSON.stringify(now)
  }

  /** The window opens, to go on with the talk `on`, whose folder is `cwd`. True: it does. */
  open(now: SpotNow, on: SessionId | null, cwd = now.folder): boolean {
    this.wanted = now
    this.talk = on !== null && this.talks.has(on) ? on : null
    if (this.talk !== null) {
      this.last(this.talk)
      this.again(this.talk, cwd)
    }
    this.make()
    this.changed()
    return this.talk !== null
  }

  /** Something is asked in it: it is a talk from now, and the next session is another. */
  used(): void {
    if (this.talk !== null || this.spare === null) return
    this.talk = this.spare
    this.spare = null
    this.last(this.talk)
  }

  leave(): void {
    const left = this.talk
    this.talk = null
    if (left !== null) this.keep(left)
    // The next one is made while nobody waits for it.
    this.make()
    this.changed()
  }

  forget(id: SessionId): void {
    if (!this.talks.delete(id)) return
    if (this.talk === id) this.talk = null
    this.store.host.post({ type: 'session.delete', id })
  }

  stop(): void {
    this.unfollow()
    this.drop()
  }

  /** One that is not here is opened again, with all that was said in it. */
  private again(id: SessionId, cwd: string): void {
    if (this.store.snapshot().view.open[id] !== undefined || this.opened.has(id)) return
    this.opened.set(id, false)
    this.store.host.post({ type: 'session.open', id, own: { cwd } })
  }

  /** One that could not be opened again is no more. */
  private follow(): void {
    const { open } = this.store.snapshot().view
    for (const [id, was] of this.opened) {
      const is = open[id] !== undefined
      if (is && !was) this.opened.set(id, true)
      if (is || !was) continue
      this.opened.delete(id)
      this.talks.delete(id)
      if (this.talk === id) this.talk = null
      this.changed()
    }
  }

  private last(id: SessionId): void {
    this.talks.delete(id)
    this.talks.add(id)
  }

  private isBusy(id: SessionId): boolean {
    return BUSY[this.store.snapshot().view.open[id]?.turn.state ?? 'idle']
  }

  private keep(id: SessionId): void {
    this.last(id)
    const idle = [...this.talks].filter((each) => !this.isBusy(each))
    for (const old of idle.slice(0, Math.max(0, this.talks.size - KEPT_MOST))) this.forget(old)
  }

  /** The one made ahead is of what is open no more. */
  private drop(): void {
    if (this.spare !== null) this.store.host.post({ type: 'session.delete', id: this.spare })
    this.spare = null
  }

  private make(): void {
    if (this.stale !== null && connected(this.store)) {
      this.store.host.post({ type: 'session.delete', id: this.stale })
      this.stale = null
    }
    // While one is talked in the next can wait: the agent is at work.
    if (this.wanted === null || this.talk !== null || !connected(this.store)) return
    if (this.asked !== null && Date.now() - this.asked < MADE_MS) return
    const of = JSON.stringify(this.wanted)
    if (this.spare !== null && this.made === of) return
    this.drop()
    this.made = of
    this.asked = Date.now()
    askFor(this.store, this.wanted)
  }

  private heard(): void {
    if (!connected(this.store)) {
      // What was asked for went with the connection; what was made stays, and opens again.
      this.asked = null
      return
    }
    this.follow()
    const { route, view } = this.store.snapshot()
    const came = this.asked !== null && 'session' in route ? route.session : null
    if (came !== null && !this.known.has(came) && view.open[came]) {
      this.known.add(came)
      this.spare = came
      this.asked = null
      this.changed()
    }
    this.make()
  }
}
