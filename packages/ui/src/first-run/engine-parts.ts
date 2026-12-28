/**
 * How the computer's own engine stands on its way to running, as the parts a person watches
 * (`start-parts.ts`), from what the app that keeps it tells (`home/keeper.ts`): its download with the
 * bytes, its check and its start; and, where it does not run, what is to be done about it. Pure.
 */
import type { ConnectionView, EngineStep } from '@localix-code/contracts'

import { megabytes } from '../home/app-updates.ts'
import type { KeeperTold } from '../home/keeper.ts'
import type { StartPart } from './start-parts.ts'

/** Where the engine stands: running or found, on its way, not to be had, or an older one that the page
 *  cannot speak to in its place. */
export type EngineAt = 'here' | 'coming' | 'down' | 'older'

/** The place of each step in their order. */
const PLACE: { readonly [S in EngineStep['at']]: number } = { download: 0, check: 1, start: 2 }

const NAMES = ['Download', 'Check', 'Start'] as const

/** What a download says of itself: how much of it is here. */
const came = ({ received, size }: Extract<EngineStep, { at: 'download' }>): string =>
  size === null
    ? `${Math.floor(received / 1e6)} MB`
    : `${Math.floor(received / 1e6)} of ${megabytes(size)}`

/** The parts as they stand at `step`, those before the one at work done. */
export const partsAt = (step: EngineStep): readonly StartPart[] =>
  NAMES.map((name, place): StartPart => {
    const now = PLACE[step.at]
    const part = { id: name, name, share: null, said: null, runs: false }
    if (place !== now) return { ...part, at: place < now ? 'done' : 'waiting' }
    if (!('received' in step)) return { ...part, at: 'running' }
    const share = step.size === null ? null : Math.min(1, step.received / step.size)
    // Before its bytes come it only works.
    const said = step.received === 0 ? null : came(step)
    return { ...part, at: 'running', share, said, runs: share !== null }
  })

const COMES: EngineStep = { at: 'download', received: 0, size: null }

/** The parts by what the keeper tells; a copy that is here has only to start. */
export function engineParts(told: KeeperTold): readonly StartPart[] {
  const brings = told.installing !== null || told.used === null
  return partsAt(told.step ?? (brings ? COMES : { at: 'start' }))
}

/** Whether the connection failed as the one that answered speaks an older protocol, which a newer
 *  copy in its place mends. */
const speaksOlder = ({ phase, problem }: ConnectionView): boolean =>
  phase === 'failed' && problem !== null && problem.actions.includes('install')

export function engineAt(told: KeeperTold, connection: ConnectionView): EngineAt {
  if (connection.phase === 'ready') return 'here'
  if (speaksOlder(connection)) return 'older'
  // One tried again by itself every few seconds says what is wrong all the while, not both in turn.
  if (told.down !== null && told.step?.at !== 'download') return 'down'
  // The app starts it, a newer one in an older one's place say: the drop meanwhile is no failure.
  const starts = told.step !== null && connection.problem !== null
  return told.used !== null && told.installing === null && !starts ? 'here' : 'coming'
}
