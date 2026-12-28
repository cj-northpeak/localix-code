/**
 * What each system's devices need, as a computer without it says so (TERM-200): the stand-ins of the
 * device frames (`device-frame.tsx`), before a person approved it, on its way, waiting for the person,
 * and stopped.
 */
import type { DevicesPort } from '@localix-code/ui'

type Setup = Extract<Awaited<ReturnType<DevicesPort['list']>>, { kind: 'here' }>['setups'][number]
type Step = Setup['steps'][number]

const step = (id: string, name: string, size: number | null, more: Partial<Step> = {}): Step => ({
  id,
  name,
  state: 'waiting',
  received: null,
  size,
  said: null,
  act: null,
  ...more,
})
const DONE = { state: 'done' } as const

const EMULATOR = 440_000_000
const TOOLS = 16_500_000
const SYSTEM = 1_960_000_000

const android = (steps: readonly Step[], running = false): Setup => ({
  os: 'android',
  ready: false,
  running,
  download: EMULATOR + TOOLS + SYSTEM,
  licenses: [
    {
      name: 'Android SDK License',
      url: 'https://developer.android.com/studio/terms',
    },
  ],
  steps,
})
const iphone = (xcode: Partial<Step>, running = false): Setup => ({
  os: 'ios',
  ready: false,
  running,
  download: null,
  licenses: [],
  steps: [
    step('xcode', 'Xcode', null, xcode),
    step('first-launch', 'Xcode’s Parts', null),
    step('runtime', 'iOS', null),
  ],
})

const XCODE: Partial<Step> = {
  state: 'person',
  said: 'Get Xcode from the App Store. The rest goes on by itself once it is here.',
  act: { label: 'Open the App Store', url: 'https://apps.apple.com/app/xcode/id497799835' },
}

export const SETUPS = {
  android: android([
    step('emulator', 'Emulator', EMULATOR),
    step('tools', 'Platform Tools', TOOLS),
    step('system', 'Android 16', SYSTEM),
  ]),
  androidComes: android(
    [
      step('emulator', 'Emulator', EMULATOR, DONE),
      step('tools', 'Platform Tools', TOOLS, DONE),
      step('system', 'Android 16', SYSTEM, { state: 'running', received: 812_000_000 }),
    ],
    true,
  ),
  androidStops: android([
    step('emulator', 'Emulator', EMULATOR, DONE),
    step('tools', 'Platform Tools', TOOLS, DONE),
    step('system', 'Android 16', SYSTEM, { state: 'failed', received: 812_000_000 }),
  ]),
  androidHere: {
    ...android([
      step('emulator', 'Emulator', null, DONE),
      step('tools', 'Platform Tools', null, DONE),
      step('system', 'Android 16', null, DONE),
    ]),
    ready: true,
    download: 0,
  },
  iphone: iphone(XCODE),
  iphoneWaits: iphone(XCODE, true),
} satisfies Readonly<Record<string, Setup>>
export type SetupName = keyof typeof SETUPS
