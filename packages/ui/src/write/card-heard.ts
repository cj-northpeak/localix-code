/**
 * What the card makes of what is heard of its question (`card-state.ts`): news of an answer opens
 * it, the last of one is known from then on, and no answer says why. What was given up, or asked
 * in another mode, is never shown as this one's. Pure.
 */
import type { CardAnswer, CardAsk, CardStage, CardState } from './card-state.ts'
import { askedKey, isOpen } from './card-state.ts'
import type { WriteEvent, WriteMode } from './write-port.ts'

export interface CardStep {
  readonly state: CardState
  readonly asks: readonly CardAsk[]
}

export const still = (state: CardState): CardStep => ({ state, asks: [] })

const WAITING: CardStage = 'waiting'

/** `state` with `answer` shown, and known from now on. */
export const keep = (state: CardState, answer: CardAnswer): CardState => ({
  ...state,
  answer,
  known: { ...state.known, [askedKey(state)]: answer },
})

/** The last of an answer. */
function answered(state: CardState, answer: CardAnswer): CardStep {
  const rows = 'rows' in answer ? answer.rows.length : 0
  const shown: CardState = {
    ...keep(state, answer),
    stage: 'open',
    busy: false,
    doing: null,
    word: null,
    row: Math.min(state.row, Math.max(rows - 1, 0)),
    wish: '',
  }
  return still(shown)
}

/** The rows there are to choose from: the card opens with the first. */
const rowsCame = (state: CardState, rows: readonly string[]): CardStep =>
  still(rows.length === 0 ? state : { ...state, stage: 'open', answer: { kind: 'replied', rows } })

type Heard = {
  readonly [K in WriteEvent['kind']]: {
    /** The modes it is of; null, any. */
    readonly of: readonly WriteMode[] | null
    readonly step: (state: CardState, event: Extract<WriteEvent, { kind: K }>) => CardStep
  }
}

const HEARD: Heard = {
  part: {
    of: ['translate'],
    step: (state, { text }) =>
      still({ ...state, stage: 'open', answer: { kind: 'translated', text } }),
  },
  replies: {
    of: ['continue', 'reply'],
    step: (state, { replies }) => rowsCame(state, replies),
  },
  does: { of: null, step: (state, { what }) => still({ ...state, doing: what }) },
  corrected: {
    of: ['correct'],
    step: (state, heard) => {
      const pieces = heard.pieces.map((piece) => ({ ...piece, kept: false }))
      const answer: CardAnswer = { kind: 'corrected', pieces }
      // Nothing to put right is a line; a person at the card already is told there.
      if (state.stage !== WAITING || pieces.some(isOpen)) return answered(state, answer)
      return still({
        ...keep(state, answer),
        turn: state.turn + 1,
        stage: 'told',
        line: { words: 'No mistakes found', done: true, offers: 'translate' },
        busy: false,
        doing: null,
      })
    },
  },
  translated: {
    of: ['translate'],
    step: (state, { text }) => answered(state, { kind: 'translated', text }),
  },
  replied: {
    of: ['continue', 'reply'],
    step: (state, { replies }) => answered(state, { kind: 'replied', rows: replies }),
  },
  problem: {
    of: null,
    step: (state, { why, localixd }) => {
      const known = state.known[askedKey(state)]
      const open: CardState = {
        ...state,
        stage: 'open',
        busy: false,
        doing: null,
        wish: '',
      }
      if (state.wish === '' || known === undefined)
        return still({ ...open, answer: null, problem: { why, localixd } })
      // The answer that was to be changed is still good, and its words are not typed again.
      const words = state.words === '' ? state.wish : state.words
      return still({ ...open, answer: known, words, note: why })
    },
  },
}

export function hear(state: CardState, event: WriteEvent): CardStep {
  const { of, step } = HEARD[event.kind] as {
    of: readonly WriteMode[] | null
    step: (state: CardState, event: WriteEvent) => CardStep
  }
  if (!state.busy || (of !== null && !of.includes(state.mode))) return still(state)
  return step(state, event)
}
