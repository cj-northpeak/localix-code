/**
 * The apps of one chat as the tabs of its `app` tool: each by its own name, the one the session is
 * in now also as `app`, and what the system shows over them all as `system`. What the agent has read of an
 * app is known at its next call, however many others it has been in meanwhile. An act may bring another
 * app in front: the tab is that app's from then on, by the new name.
 */
import type { KeyedTab, Reads } from '@localix-code/hands'

import type { AppUnder, Known } from './app-known.ts'
import { nothingKnown } from './app-known.ts'
import { SYSTEM } from './system-page.ts'

/** What names the app the session is in now. */
const APP = 'app'

const LEFT = 'no app is open in this chat now: `open` one by its name'

const isNamed = (one: string, other: string): boolean => one.toLowerCase() === other.toLowerCase()

export class AppTabs {
  private readonly known = new Map<string, Known>([[SYSTEM, nothingKnown()]])
  /** The tab used last, and the app the session was in then: asked in another one, that is meant. */
  private last: string | null = null
  private at: string | null = null
  private readonly said = new Map<string, string>()

  /** `apps`: where the session is and has been, where it is now last; none, the person has taken it back. */
  constructor(
    private readonly apps: () => readonly AppUnder[],
    private readonly reads: Reads,
  ) {}

  /** The app the session is in now. */
  now(): AppUnder {
    const now = this.apps().at(-1)
    if (now === undefined) throw new Error(LEFT)
    return now
  }

  /** Every word that names a tab. */
  get names(): readonly string[] {
    return [APP, SYSTEM, ...this.apps().map(({ name }) => name)]
  }

  /** The app of that tab; the system's own place is reached through the one the session is in. */
  under({ key }: KeyedTab): AppUnder {
    return this.apps().findLast(({ name }) => name === key) ?? this.now()
  }

  of({ key }: KeyedTab): Known {
    const known = this.known.get(key) ?? nothingKnown()
    this.known.set(key, known)
    return known
  }

  /** The tab that is named; with none, the one used last, until the session goes to another app. */
  readonly get = (key: unknown): KeyedTab => {
    const now = this.now()
    if (this.at !== now.name) this.last = null
    this.at = now.name
    const wanted = typeof key === 'string' ? key.trim() : ''
    this.last = wanted === '' ? (this.last ?? now.name) : this.named(wanted, now)
    return { key: this.last }
  }

  /** The session has gone to `now`, which is the tab used last. `said`: as it was asked for, which names it too. */
  goes({ name }: { readonly name: string }, said?: string): KeyedTab {
    if (said !== undefined) this.said.set(said.trim().toLowerCase(), name)
    this.at = this.last = name
    return { key: name }
  }

  /** What was the app `from` is `to` now, with all that was read of it since. */
  renamed(from: string, to: string): void {
    const known = this.known.get(from)
    const read = this.reads.known.get(from)
    this.known.delete(from)
    this.reads.known.delete(from)
    if (known !== undefined) this.known.set(to, known)
    if (read !== undefined) this.reads.known.set(to, read)
    if (this.last === from) this.goes({ name: to })
  }

  private named(wanted: string, now: AppUnder): string {
    if (isNamed(wanted, SYSTEM)) return SYSTEM
    if (isNamed(wanted, APP)) return now.name
    const called = this.said.get(wanted.toLowerCase())
    const isIt = (sought: string) => this.apps().find(({ name }) => isNamed(name, sought))
    const app = isIt(wanted) ?? (called === undefined ? undefined : isIt(called))
    if (app !== undefined) return app.name
    throw new Error(
      `there is no tab \`${wanted}\`: the tabs are ${this.names.join(', ')}. \`open\` an app by its name`,
    )
  }
}
