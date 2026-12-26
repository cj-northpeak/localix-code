/**
 * A card over another app played event by event, and the events its tests play.
 */
import type { CardAct, CardAsk, CardState } from '../../src/write/card-state.ts'
import { NO_CARD } from '../../src/write/card-state.ts'
import { stepCard } from '../../src/write/card-step.ts'
import type { WriteEvent, WriteMode } from '../../src/write/write-port.ts'

const LANGUAGES = { chosen: 'en', own: ['ru'] }

/** A card played through `acts`: what it came to, and all it asked out, in order. */
export function played(...acts: readonly CardAct[]): { state: CardState; asks: CardAsk[] } {
  let state = NO_CARD
  const asks: CardAsk[] = []
  for (const act of acts) {
    const next = stepCard(state, act)
    state = next.state
    asks.push(...next.asks)
  }
  return { state, asks }
}

export const opened = (text: string, mode: WriteMode): CardAct => ({
  kind: 'opened',
  text,
  app: 'Notes',
  mode,
  languages: LANGUAGES,
})
export const heard = (event: WriteEvent): CardAct => ({ kind: 'heard', event })
export const TYPED = opened('I has a cat', 'correct')
const PIECES = [
  { typed: 'I', put: 'I' },
  { typed: ' has', put: ' have' },
  { typed: ' a cat', put: ' a cat' },
]
export const CORRECTED = heard({ kind: 'corrected', pieces: PIECES })
export const REPLIES = ['Yes, at five.', 'No, sorry.', 'Which one?']
export const REPLIED = heard({ kind: 'replied', replies: REPLIES })
export const PROBLEM = heard({ kind: 'problem', why: 'The model is busy', localixd: false })
export const enter: CardAct = { kind: 'enter' }
export const words = (text: string): CardAct => ({ kind: 'words', text })
