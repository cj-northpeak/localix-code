/**
 * Where each talk of the window over other apps is and has been: the apps it was asked in or its
 * agent has opened, one after another, as the tabs of a browser are. The last is where it is now. Each
 * is held by the shell, so an agent that is asked in the next app still reaches the ones before. A
 * hold nobody needs is given back.
 */
import type { SessionId } from '@localix-code/contracts'

import { isSameApp } from './spot-kept.ts'
import type { Spot } from './spot.ts'

export interface Hold {
  /** The shell's hold on the window. */
  readonly desk: number
  readonly app: Spot['app']
}

/** So many apps a talk keeps: past it the one it was in longest ago goes. */
const PLACES_MOST = 6

const NOWHERE: readonly Hold[] = []

export class SpotHolds {
  private readonly now = new Map<SessionId, readonly Hold[]>()
  /** What was taken the place of while the agent was at work: it may be in the middle of it. */
  private readonly olds = new Map<SessionId, readonly number[]>()

  constructor(private readonly release: (desk: number) => void) {}

  /** Where it is; null, nowhere. */
  readonly of = (session: SessionId): Hold | null => this.now.get(session)?.at(-1) ?? null

  /** Everywhere it is and was, where it is now last. */
  readonly places = (session: SessionId): readonly Hold[] => this.now.get(session) ?? NOWHERE

  /** It is there from now on. The same app is one place, whatever window of it is held; and a hold that has gone
   *  on to another app is that one's alone. */
  point(session: SessionId, hold: Hold): void {
    const before = this.places(session)
    const all = [
      ...before.filter(({ app, desk }) => desk !== hold.desk && !isSameApp(app, hold.app)),
      hold,
    ]
    const next = all.slice(-PLACES_MOST)
    this.now.set(session, next)
    const gone = before.filter(({ desk }) => !next.some((each) => each.desk === desk))
    if (gone.length === 0) return
    const olds = this.olds.get(session) ?? []
    this.olds.set(session, [...olds, ...gone.map(({ desk }) => desk)])
  }

  /** The person has gone on with another talk: it needs no more than where it was last. */
  rest(session: SessionId): void {
    const [last, ...before] = this.places(session).toReversed()
    if (last === undefined) return
    this.now.set(session, [last])
    this.free(before.map(({ desk }) => desk))
  }

  /** It reaches nothing any more; `but`: a hold that is still needed. */
  drop(session: SessionId, but: number | null): void {
    const held = this.places(session)
    this.now.delete(session)
    this.free(held.map(({ desk }) => desk).filter((desk) => desk !== but))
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

  /** Whether a talk is or was in the window of that hold. */
  readonly keeps = (desk: number): boolean =>
    [...this.now.values()].some((places) => places.some((each) => each.desk === desk))

  private letGo(session: SessionId): void {
    const olds = this.olds.get(session) ?? []
    this.olds.delete(session)
    this.free(olds)
  }

  /** Gives back what no other talk has: one that was begun in the same window has the same hold. */
  private free(desks: readonly number[]): void {
    for (const desk of new Set(desks)) if (!this.keeps(desk)) this.release(desk)
  }
}
