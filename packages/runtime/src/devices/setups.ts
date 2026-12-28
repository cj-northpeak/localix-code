/**
 * What the computer says its devices need, and what is wrong with them (TERM-200), as a window shows
 * them. A word a newer localixd added is read as the nearest one a person can act on here, and an
 * address is taken only where it is a web page's: it becomes a link.
 */
import type {
  DeviceFix,
  DeviceProblem,
  DeviceSetup,
  MadeSystem,
  SetupState,
  SetupStep,
} from '@localix-code/contracts'
import { MADE_SYSTEMS, SETUP_STATES } from '@localix-code/contracts'
import type { ScreensListResult } from '@localix-ai/localixd-sdk'

import { sentence } from './way-end.ts'

type Setups = NonNullable<ScreensListResult['setups']>
type Problems = NonNullable<ScreensListResult['problems']>
type Step = Setups[number]['steps'][number]

const isMade = (os: string): os is MadeSystem => (MADE_SYSTEMS as readonly string[]).includes(os)
const isState = (state: string): state is SetupState =>
  (SETUP_STATES as readonly string[]).includes(state)

/** A web page's address; a page of the App Store's own is the same one on the web, which every
 *  device of the person's can open, and which hands over to the store on a Mac. */
const page = (url: string | undefined): string | null => {
  const web = url?.replace(/^macappstore:/, 'https:')
  return web !== undefined && URL.parse(web)?.protocol === 'https:' ? web : null
}

const said = (words: string | undefined): string | null => (words ? sentence(words) : null)

const stepSaid = (step: Step): SetupStep => ({
  id: step.id,
  name: step.name,
  state: isState(step.state) ? step.state : 'running',
  received: step.received ?? null,
  size: step.size ?? null,
  said: said(step.said),
  act: step.act === undefined ? null : { label: step.act.label, url: page(step.act.url) },
})

export const setupsSaid = (setups: Setups | undefined): readonly DeviceSetup[] =>
  (setups ?? []).flatMap(({ os, ready, running, download, licenses, steps }) =>
    isMade(os)
      ? [
          {
            os,
            ready,
            running,
            download: download ?? null,
            licenses: licenses.flatMap(({ name, url }) => {
              const at = page(url)
              return at === null ? [] : [{ name, url: at }]
            }),
            steps: steps.map(stepSaid),
          },
        ]
      : [],
  )

const FIXES: Readonly<Record<string, DeviceFix>> = { restart: 'restart', setup: 'setup' }

export const problemsSaid = (problems: Problems | undefined): readonly DeviceProblem[] =>
  (problems ?? []).map(({ id, device, os, said: words, fix }) => ({
    id,
    device: device ?? null,
    os: os ?? null,
    said: sentence(words),
    fix: FIXES[fix ?? ''] ?? null,
  }))
