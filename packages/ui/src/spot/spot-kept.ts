/**
 * A talk of the window over other apps that was left, and what of it stands as the window is opened
 * again. What was answered last can still be put in only where it is of what stands there now; what is
 * only read goes along with the person for a while, and then the window offers what can be done, the
 * talk going on underneath. Pure.
 */
import type { SessionId } from '@localix-code/contracts'

import { DEEDS } from './deeds.ts'
import { givesText } from './result.ts'
import type { Look, SpotNow } from './spot-port.ts'
import { hasSomething, scopeOf } from './spot-scope.ts'
import type { Asked } from './spot-state.ts'
import type { Spot } from './spot.ts'

export interface KeptTalk {
  readonly session: SessionId
  /** Null: words were written and not sent yet. */
  readonly asked: Asked | null
  /** Where it was asked last, as it was then; null, before the window was started again: what an app
   *  showed is not written down. */
  readonly look: Look | null
  readonly app: Spot['app']
  /** What was asked in it last, in its own words. */
  readonly title: string
  /** The project it is in. */
  readonly of: Pick<SpotNow, 'project' | 'folder'>
  /** When it was left, by the clock of the page. */
  readonly left: number
}

/** An answer is of what the person is doing now for so long after it was left, wherever they go. */
export const STILL_MS = 15 * 60_000

const idOf = ({ id, name }: Spot['app']): string => (id === '' ? name : id)

/** The same app, whatever it shows. */
export const isSameApp = (one: Spot['app'], other: Spot['app']): boolean =>
  idOf(one) === idOf(other)

/** Whether it was left so lately that the person is still at it. */
export const isStill = ({ left }: KeptTalk, now: number): boolean => now - left < STILL_MS

/** A title without its numbers and marks: how many messages are unread comes and goes. */
const lettersOf = (title: string): string => title.replaceAll(/[^\p{L}]/gu, '')

const pageOf = ({ window }: Look['spot']): string =>
  window.address ?? window.file ?? lettersOf(window.title)

/** The field the person types in, by its name; null, they are in none. */
const fieldOf = ({ spot }: Look): string | null => {
  const [at] = spot.path
  return at?.can.includes('write') ? `${at.part} ${at.name}` : null
}

type Kept = Pick<KeptTalk, 'asked' | 'look'>
type Answered = Pick<KeptTalk, 'asked'> & { readonly look: Look }

/** Whether what was answered last stands in the window that is opened there. A text to put in does
 *  where it is of the same place; what is only read goes along with a talk that `goes` on, but for words
 *  chosen since, which are then asked about. Else the buttons are offered again, and the talk goes on. */
export function answers({ asked, look }: Kept, now: Look, goes = false): boolean {
  const field = fieldOf(now)
  if (asked === null) return false
  if (goes && !putsIn(asked) && !scopeOf(now).chosen) return true
  if (look === null) return false
  if (!isSameApp(now.spot.app, look.spot.app)) return false
  if (pageOf(now.spot) !== pageOf(look.spot)) return false
  if (field !== null && field !== fieldOf(look)) return false
  const gives = asked === 'own' ? null : DEEDS[asked].gives
  return gives === null || !givesText(gives) || now.text === look.text
}

/** Whether what the person did in the app was for the window: they chose something there, or went to
 *  another field with nothing asked yet. Else they have gone on with their own work. */
function choosesIn(now: Look, last: Look, asked: Asked | null): boolean {
  const field = fieldOf(now)
  return scopeOf(now).chosen || (asked === null && field !== null && field !== fieldOf(last))
}

/** An answer that is to be put in stands until something else is chosen. */
export const putsIn = (asked: Asked | null): boolean =>
  asked !== null && asked !== 'own' && givesText(DEEDS[asked].gives)

/** What a click or a key in the app comes to for the window over it: it takes what stands there now, stays as
 *  it is, or goes out of the way. `begun`: a question is half written there, or is being spoken; `brings`: a text
 *  waits there for the place they are going to. */
export function touch(
  now: Look,
  { look, asked }: Answered,
  { begun, brings }: { readonly begun: boolean; readonly brings: boolean },
): 'takes' | 'stays' | 'leaves' {
  if (brings) return 'takes'
  if (putsIn(asked)) return hasSomething(now) ? 'takes' : 'stays'
  return begun || choosesIn(now, look, asked) ? 'takes' : 'leaves'
}

/** What was asked last, where its answer is still of what stands there now. */
export const stillAsked = (
  { session, asked, look }: Answered & { readonly session: SessionId | null },
  now: Look,
): Asked | null => (session !== null && answers({ asked, look }, now) ? asked : null)
