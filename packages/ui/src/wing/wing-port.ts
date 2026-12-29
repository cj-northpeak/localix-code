/**
 * What a host's shell gives Localix Code's own window for Localix Wing, the window over other apps
 * (docs/ui.md "Localix Wing"): a program of its own beside this one, so the window starts and ends
 * it, hears how it stands, and tells it what is open and how the person has their pages look. What
 * Wing's own page asks of its shell is `spot/spot-port.ts`. A host with no Wing beside it gives
 * none, and nothing of it shows.
 */
import type { SpotLeaves, SpotNow } from '../spot/spot-port.ts'

/** What is open in the window: the chat's own folder and agent; nulls where there is none, or it is
 *  another computer's. */
export type WingNow = Omit<SpotNow, 'folder'>

/** How Wing stands: whether it runs, and what the system lets it do, or let it when it ran last. */
export interface WingThere extends SpotLeaves {
  readonly runs: boolean
  /** The person quit it themselves, from its icon. */
  readonly left: boolean
}

export interface WingPort {
  /** Null where this app has no Wing in it. */
  readonly there: () => Promise<WingThere | null>
  /** Hears how it stands as that changes, until the returned call. */
  readonly hear: (heard: (there: WingThere) => void) => () => void
  /** The person's switch: Wing is started, and with this app from then on, or ended. */
  readonly on: (on: boolean) => void
  /** Opens it over the app in front, once it runs. */
  readonly open: () => void
  /** Has it look again what the system lets it do; `hear` tells. */
  readonly look: () => void
  /** Has the system ask the person for what Wing needs. */
  readonly allow: (what: keyof SpotLeaves) => void
  readonly now: (now: WingNow) => void
  /** The person's preferences as this page keeps them, which Wing's page goes by too. */
  readonly looks: (kept: string) => void
  /** Hears what the person has chosen in Wing's own window (`takeChosen`), until the returned call. */
  readonly chosen: (heard: (chosen: string) => void) => () => void
  /** Hears each text sent from there to a new chat here, until the returned call. */
  readonly chats: (heard: (text: string) => void) => () => void
}
