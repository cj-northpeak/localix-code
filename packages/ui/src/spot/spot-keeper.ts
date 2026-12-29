/**
 * Keeps the talk of the window over other apps: in its history as it is left or was asked something
 * (`spot-history.ts`), and written down for the next time the window is started (`spot-shelf.ts`).
 */
import { sessionId } from '@localix-code/contracts'

import type { PageStore } from '../page/store.ts'
import type { SpotHistory } from './spot-history.ts'
import type { SpotHolds } from './spot-holds.ts'
import type { SpotPort } from './spot-port.ts'
import type { SpotSessions } from './spot-session.ts'
import { SpotShelf } from './spot-shelf.ts'
import { titleOf } from './spot-shown.ts'
import type { SpotState } from './spot-state.ts'

interface Window {
  readonly state: () => SpotState
  readonly history: SpotHistory
  readonly holds: SpotHolds
  readonly sessions: SpotSessions
}

export class SpotKeeper {
  /** Something was asked, and is not heard back yet: the talk is written down as it is. */
  private unsaid = false
  private readonly shelf: SpotShelf

  /** What was written down before is there again. */
  constructor(
    private readonly store: PageStore,
    place: SpotPort['shelf'],
    private readonly window: Window,
  ) {
    this.shelf = new SpotShelf(place)
    const { talks, spare } = this.shelf.read()
    window.history.restore(talks)
    window.sessions.restore(
      talks.map((talk) => talk.session),
      sessionId(spare ?? ''),
    )
  }

  asked(): void {
    this.unsaid = true
  }

  /** The machine told something: what was asked may have its title now. */
  heard(): void {
    const { session } = this.window.state()
    if (this.unsaid && session !== null && titleOf(this.store.snapshot().view.open[session]) !== '')
      this.keep()
  }

  /** The talk of the window as it stands, in the history. */
  keep(): void {
    const { history, holds } = this.window
    const { session, asked, look, now } = this.window.state()
    if (session === null || look === null || now === null) return
    const title = titleOf(this.store.snapshot().view.open[session])
    const last = history.get(session)
    history.keep({
      session,
      asked,
      look,
      // Where it was asked or its agent was, not where the window was only opened.
      app: holds.of(session)?.app ?? last?.app ?? look.spot.app,
      title: title || (last?.title ?? ''),
      of: now,
      left: Date.now(),
    })
    this.unsaid = false
    this.write()
  }

  /** What the window has of its sessions, for the next time it is started. */
  write(): void {
    this.shelf.write({ talks: this.window.history.all(), spare: this.window.sessions.ahead() })
  }
}
