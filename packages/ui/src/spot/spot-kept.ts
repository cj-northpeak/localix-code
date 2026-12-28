/**
 * The talks of the window over other apps that were left, one for each app: the shortcut pressed
 * there again goes on with it, whatever window or page it shows by now, until the person begins a
 * new session there. What was answered last can still be put in only where it is of what stands
 * there now. Pure.
 */
import type { SessionId } from '@localix-code/contracts'

import { DEEDS } from './deeds.ts'
import { givesText } from './result.ts'
import type { Look } from './spot-port.ts'
import type { Asked } from './spot-state.ts'

export interface KeptTalk {
  readonly session: SessionId
  /** Null: words were written and not sent yet. */
  readonly asked: Asked | null
  readonly look: Look
}

const appOf = ({ spot }: Look): string => (spot.app.id === '' ? spot.app.name : spot.app.id)

/** The talk of the app the person is in. */
export const talkAt = (kept: readonly KeptTalk[], look: Look): KeptTalk | undefined =>
  kept.find((each) => appOf(each.look) === appOf(look))

/** A title without its numbers and marks: how many messages are unread comes and goes. */
const lettersOf = (title: string): string => title.replaceAll(/[^\p{L}]/gu, '')

const pageOf = ({ window }: Look['spot']): string =>
  window.address ?? window.file ?? lettersOf(window.title)

/** The field the person types in, by its name; null, they are in none. */
const fieldOf = ({ spot }: Look): string | null => {
  const [at] = spot.path
  return at?.can.includes('write') ? `${at.part} ${at.name}` : null
}

/** Whether what was answered last is still of what stands there: on another page, in another field
 *  or of another text the buttons are offered again, and the talk goes on. */
export function answers({ asked, look }: KeptTalk, now: Look): boolean {
  const field = fieldOf(now)
  if (asked === null || pageOf(now.spot) !== pageOf(look.spot)) return false
  if (field !== null && field !== fieldOf(look)) return false
  const gives = asked === 'own' ? null : DEEDS[asked].gives
  return gives === null || !givesText(gives) || now.text === look.text
}
