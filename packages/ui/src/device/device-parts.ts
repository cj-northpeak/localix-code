/**
 * What a new device needs on its way to a computer, as the parts a person watches
 * (`first-run/start-parts.ts`, TERM-200): each step the computer tells, its bytes as they come, and
 * at the end the device itself. The ring's share goes by the bytes, so a part of gigabytes and one of
 * a moment do not count the same. Pure.
 */
import type { DeviceSetup, SetupState, SetupStep } from '@localix-code/contracts'

import type { StartPart } from '../first-run/start-parts.ts'
import { sizeOf } from '../home/machine-section.tsx'

const AT: { readonly [S in SetupState]: StartPart['at'] } = {
  waiting: 'waiting',
  running: 'running',
  done: 'done',
  person: 'running',
  failed: 'stopped',
}

/** Whether a step waits for the person. */
const WAITS: { readonly [S in SetupState]: boolean } = {
  waiting: false,
  running: false,
  done: false,
  person: true,
  failed: false,
}

/** What all the downloads weigh beside one part that has none. */
const DOWNLOADS = 20

/** What a step says at its row's end while it is at work: its bytes, or what it does. */
function saidOf({ state, received, size, said }: SetupStep): string | null {
  // What the person is to do is the page's own line, over the button that does it.
  if (WAITS[state]) return 'Needs You'
  if (received === null) return size === null ? said : sizeOf(size)
  return size === null ? sizeOf(received) : `${sizeOf(received)} of ${sizeOf(size)}`
}

function partOf(step: SetupStep, all: number): StartPart {
  const { id, name, state, received, size } = step
  const share = size === null || size === 0 || received === null ? null : received / size
  return {
    id,
    name,
    at: AT[state],
    share: share === null ? null : Math.min(1, share),
    said: saidOf(step),
    runs: AT[state] === 'running' && share !== null && share < 1,
    ...(size === null || all === 0 ? {} : { weight: (size / all) * DOWNLOADS }),
  }
}

/** The steps of `setup` as parts. */
export function setupParts({ steps }: DeviceSetup): readonly StartPart[] {
  const all = steps.reduce((sum, { size }) => sum + (size ?? 0), 0)
  return steps.map((step) => partOf(step, all))
}

/** The last part, the device itself: `name` says what is done with it. */
export const devicePart = (name: string, at: StartPart['at']): StartPart => ({
  id: 'device',
  name,
  at,
  share: null,
  said: null,
  runs: false,
})

/** The step that waits for the person; null where none does. */
export const personStep = (setup: DeviceSetup | null): SetupStep | null =>
  setup?.steps.find((step) => WAITS[step.state]) ?? null
