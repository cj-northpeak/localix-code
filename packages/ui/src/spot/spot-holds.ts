/**
 * What each talk's agent may reach: the app and the window it was asked in last. Asked in another
 * one while it is at work, it goes on in the first until it is done, whose parts it has read. A hold
 * nobody needs is given back to the shell.
 */
import type { SessionId } from '@localix-code/contracts'

import type { Spot } from './spot.ts'

export interface Hold {
  /** The shell's hold on the window. */
  readonly desk: number
  readonly app: Spot['app']
}

export class SpotHolds {
  private readonly now = new Map<SessionId, Hold>()
  /** The holds a talk had before. */
  private readonly olds = new Map<SessionId, readonly number[]>()

  constructor(private readonly release: (desk: number) => void) {}

  readonly of = (session: SessionId): Hold | null => this.now.get(session) ?? null

  /** The agent acts there from its next message on. */
  point(session: SessionId, hold: Hold): void {
    const old = this.now.get(session)
    this.now.set(session, hold)
    if (old === undefined || old.desk === hold.desk) return
    this.olds.set(session, [...(this.olds.get(session) ?? []), old.desk])
  }

  /** It reaches nothing any more; `but`: a hold that is still needed. */
  drop(session: SessionId, but: number | null): void {
    const held = this.now.get(session)
    this.now.delete(session)
    if (held !== undefined && held.desk !== but) this.release(held.desk)
    this.letGo(session)
  }

  /** Those that are done give back what they had before. */
  settle(isBusy: (session: SessionId) => boolean): void {
    for (const id of this.olds.keys()) if (!isBusy(id)) this.letGo(id)
  }

  /** Every talk that holds something. */
  all(): readonly SessionId[] {
    return [...this.now.keys()]
  }

  private letGo(session: SessionId): void {
    for (const desk of this.olds.get(session) ?? []) this.release(desk)
    this.olds.delete(session)
  }
}
