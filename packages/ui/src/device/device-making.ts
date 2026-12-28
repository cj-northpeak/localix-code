/**
 * The devices being made on a computer (TERM-183, TERM-200), held for the window and not by the tab
 * that asked: what a system needs can take minutes to come, and a tab left and come back to shows it
 * still under way. One press goes all the way: the program that runs devices is brought, what the
 * system needs is looked at, the person is asked once where there is something to bring, and then it
 * is brought, and the device made and started, with nothing more to press. A device that is there and
 * will not start for want of the same is started after it in place of a new one. The tab that asked
 * becomes the device; why it did not come about stands until it is put away or tried again.
 */
import type { DeviceSetup, Devices, MadeSystem } from '@localix-code/contracts'
import { useSyncExternalStore } from 'react'

import type { DevicesPort } from './devices-port.ts'

/** Where one is: looked at, waiting for the person's yes, its system's needs coming, or the device
 *  itself being made. */
export type MakingAt = 'look' | 'ask' | 'setup' | 'make'

export interface Making {
  readonly os: MadeSystem
  /** The device to start after; null for a new one. */
  readonly start: string | null
  readonly at: MakingAt
  /** What the system needs was brought on the way, so its parts are shown to the end. */
  readonly brought: boolean
  /** Why it did not come about; null while it is under way. */
  readonly why: string | null
  /** Left to go on by itself: the devices stand in its place, and it takes no tab when it ends. */
  readonly away: boolean
}

/** What whoever asked does as it goes on. */
interface Told {
  /** The device is made, or started. */
  readonly made: (id: string) => void
  /** The person's yes is waited for. */
  readonly asks?: () => void
}

type All = Readonly<Partial<Record<MadeSystem, Making>>>

const NONE: All = {}

class Makings {
  private all: All = NONE
  private readonly listeners = new Set<() => void>()

  constructor(private readonly port: DevicesPort) {}

  readonly get = (): All => this.all
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  readonly begin = async (os: MadeSystem, start: string | null, told: Told): Promise<void> => {
    const now = this.all[os]
    // One under way already is gone back to.
    if (now !== undefined && now.why === null) return this.set({ ...now, away: false })
    this.set({ os, start, at: 'look', brought: false, why: null, away: false })
    const looked = await this.look(os)
    if ('why' in looked) return this.change(os, { why: looked.why })
    const { setup } = looked
    if (setup === null || setup.ready) return this.make(os, told)
    if (setup.running) return this.bring(os, told)
    this.change(os, { at: 'ask' })
    told.asks?.()
    return undefined
  }

  /** The person said yes: what the system needs is brought, and then the device. */
  readonly bring = async (os: MadeSystem, told: Told): Promise<void> => {
    this.change(os, { at: 'setup', brought: true, why: null })
    const why = await this.port.setup(os)
    return why === null ? this.make(os, told) : this.change(os, { why })
  }

  readonly leave = (os: MadeSystem): void => {
    const now = this.all[os]
    if (now === undefined) return
    if (now.why === null && now.at !== 'ask') return this.set({ ...now, away: true })
    this.drop(os)
  }

  /** What `os` needs here, the program that runs devices brought first where it is not here. */
  private async look(
    os: MadeSystem,
  ): Promise<{ readonly setup: DeviceSetup | null } | { readonly why: string }> {
    let devices = await this.port.list()
    if (LACKS_PROGRAM[devices.kind]) {
      const why = await this.port.install()
      if (why !== null) return { why }
      devices = await this.port.list()
    }
    if ('why' in devices) return { why: devices.why }
    return { setup: setupOf(devices, os) }
  }

  private async make(os: MadeSystem, told: Told): Promise<void> {
    this.change(os, { at: 'make' })
    const { start = null } = this.all[os] ?? {}
    const answer = start === null ? await this.port.create(os) : await this.started(start)
    if ('why' in answer) return this.change(os, { why: answer.why })
    const away = this.all[os]?.away === true
    this.drop(os)
    if (!away) told.made(answer.id)
    return undefined
  }

  private async started(id: string): Promise<{ readonly id: string } | { readonly why: string }> {
    const why = await this.port.start(id)
    return why === null ? { id } : { why }
  }

  private change(os: MadeSystem, to: Partial<Making>): void {
    const now = this.all[os]
    if (now !== undefined) this.set({ ...now, ...to })
  }

  private set(making: Making): void {
    this.tell({ ...this.all, [making.os]: making })
  }

  private drop(os: MadeSystem): void {
    const { [os]: _gone, ...rest } = this.all
    this.tell(rest)
  }

  private tell(all: All): void {
    this.all = all
    for (const listener of this.listeners) listener()
  }
}

/** The computers that have to be given the program first: it says what the systems need. */
const LACKS_PROGRAM: { readonly [K in Devices['kind']]: boolean } = {
  here: false,
  missing: true,
  old: true,
  coming: true,
  unavailable: false,
  older: false,
  failed: false,
}

/** What `os` needs, as the computer last said; null where it says nothing of it. */
export const setupOf = (devices: Devices | null, os: string): DeviceSetup | null =>
  devices !== null && 'setups' in devices
    ? (devices.setups.find((setup) => setup.os === os) ?? null)
    : null

const stores = new WeakMap<DevicesPort, Makings>()

function storeFor(port: DevicesPort): Makings {
  const store = stores.get(port) ?? new Makings(port)
  stores.set(port, store)
  return store
}

export interface MakingWays {
  /** All of them, those under way and those that did not come about. */
  readonly all: readonly Making[]
  readonly make: (os: MadeSystem) => void
  /** Brings what device `id` of `os` needs, and starts it. */
  readonly startAfter: (os: MadeSystem, id: string) => void
  readonly approve: (making: Making) => void
  /** The same asked for again. */
  readonly again: (making: Making) => void
  /** Puts it away; one under way goes on by itself. */
  readonly leave: (making: Making) => void
}

/** What is being made, and the ways to it; `told` hears how what was asked here goes. */
export function useMaking(port: DevicesPort, told: Told): MakingWays {
  const store = storeFor(port)
  const all = useSyncExternalStore(store.subscribe, store.get)
  return {
    all: Object.values(all),
    make: (os) => void store.begin(os, null, told),
    startAfter: (os, id) => void store.begin(os, id, told),
    approve: ({ os }) => void store.bring(os, told),
    again: ({ os, start, brought }) =>
      void (brought ? store.bring(os, told) : store.begin(os, start, told)),
    leave: ({ os }) => store.leave(os),
  }
}
