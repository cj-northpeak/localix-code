/**
 * The computer's devices with a screen (a virtual machine, an emulator, a simulator), as a window
 * shows them (TERM-183): the list with what each is doing, a device's live screen as it stands, and
 * what a person does to it. Places on a screen are shares of the picture, from 0 to 1, so nobody
 * but the device knows its pixels.
 */

/** Whether a device runs; `starting` is one a client asked to start and is not up yet. */
export const DEVICE_STATES = ['running', 'stopped', 'starting'] as const
export type DeviceState = (typeof DEVICE_STATES)[number]

/** The systems a device can be made with from a tab. */
export const MADE_SYSTEMS = ['ios', 'android', 'linux'] as const
export type MadeSystem = (typeof MADE_SYSTEMS)[number]

/** The device just made, or why it was not. */
export type Made = { readonly id: string } | { readonly why: string }

export interface Device {
  readonly id: string
  readonly name: string
  /** `ios`, `android`, `macos`, `linux`; another as the computer says it. */
  readonly os: string
  readonly state: DeviceState
  /** What it was made from, where that is known. */
  readonly image: string | null
}

/** How far a step of a system's setup is; `person`: it waits for what only they can do. */
export const SETUP_STATES = ['waiting', 'running', 'done', 'person', 'failed'] as const
export type SetupState = (typeof SETUP_STATES)[number]

/** A button that takes the person to what only they can do: the page it opens, or with none the
 *  computer's own dialog, brought up by the setup asked for again. */
export interface SetupAct {
  readonly label: string
  readonly url: string | null
}

export interface SetupStep {
  readonly id: string
  readonly name: string
  readonly state: SetupState
  /** The bytes that came and how many there are, where it downloads and that is known. */
  readonly received: number | null
  readonly size: number | null
  /** What it does now, why it was not done, or what the person is to do. */
  readonly said: string | null
  readonly act: SetupAct | null
}

/** What the devices of one system need on this computer (TERM-200), brought once approved. */
export interface DeviceSetup {
  readonly os: MadeSystem
  /** Nothing is missing. */
  readonly ready: boolean
  /** It is being brought now, as some client asked. */
  readonly running: boolean
  /** The bytes still to come, where that is known. */
  readonly download: number | null
  /** The terms a person accepts by asking for it. */
  readonly licenses: readonly { readonly name: string; readonly url: string }[]
  readonly steps: readonly SetupStep[]
}

/** What mends a problem: the device restarted, or its system's setup brought again; none where only
 *  a newer version would. */
export type DeviceFix = 'restart' | 'setup'

/** Something wrong with the devices, as the computer found it. */
export interface DeviceProblem {
  readonly id: string
  /** The device it is about, where it is about one. */
  readonly device: string | null
  readonly os: string | null
  readonly said: string
  readonly fix: DeviceFix | null
}

/** What the computer answers of its devices: them, with what each system needs and what is wrong,
 *  where it says (empty on one from before that); that the program that runs them is not there, or
 *  the person's own is too old, with how many bytes there are to download where that is known; that
 *  it is on its way; that this kind of computer runs none; that its localixd is older than devices; or
 *  why they were not read. */
export type Devices =
  | {
      readonly kind: 'here'
      readonly devices: readonly Device[]
      readonly setups: readonly DeviceSetup[]
      readonly problems: readonly DeviceProblem[]
    }
  | { readonly kind: 'missing'; readonly size: number | null }
  | { readonly kind: 'old'; readonly size: number | null }
  | { readonly kind: 'coming'; readonly received: number; readonly size: number | null }
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'older' }
  | { readonly kind: 'failed'; readonly why: string }

/** The device's own pixels, and which system it runs. */
export interface ScreenShape {
  readonly width: number
  readonly height: number
  /** How round the corners of its glass are, in those pixels, where the device says it. */
  readonly corner?: number
  readonly os: string
}

/** A live screen: on its way, its pictures coming, or ended with why (none: the device was
 *  stopped); `lost` while the way to it is gone and is being made again. */
export type ScreenStanding =
  | { readonly kind: 'opening' }
  | { readonly kind: 'live' }
  | { readonly kind: 'lost' }
  | { readonly kind: 'ended'; readonly why: string | null }

export interface ScreenState {
  readonly standing: ScreenStanding
  /** The screen's shape as it was last said; null before the first. It stays when the way is lost. */
  readonly shape: ScreenShape | null
}

/** The device's own buttons. */
export const DEVICE_BUTTONS = [
  'home',
  'back',
  'recents',
  'lock',
  'volumeUp',
  'volumeDown',
  'rotate',
] as const
export type DeviceButton = (typeof DEVICE_BUTTONS)[number]

/** What a person does to a screen. */
export type ScreenAct =
  | {
      readonly kind: 'pointer'
      /** Tells fingers apart: two at once are two ids. */
      readonly id: number
      readonly phase: 'down' | 'move' | 'up' | 'hover'
      readonly x: number
      readonly y: number
      /** `MouseEvent.button`: 0 left, 1 middle, 2 right. */
      readonly button?: number
    }
  /** Positive `dy` shows what is below, positive `dx` what is to the right. */
  | {
      readonly kind: 'scroll'
      readonly x: number
      readonly y: number
      readonly dx: number
      readonly dy: number
    }
  | { readonly kind: 'press'; readonly down: boolean; readonly code: string; readonly key: string }
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'button'; readonly name: DeviceButton }
