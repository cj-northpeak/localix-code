/**
 * What the card over another app is at (docs/ui.md "Over other apps"): one text from the shortcut
 * until the person goes on, its modes, and the answer of each. What is told of it is `CardAct`,
 * what it asks out is `CardAsk`, and what comes of an act is `card-step.ts`. Pure.
 */
import { languageName } from './language.ts'
import type { Languages } from './language.ts'
import type {
  WriteEvent,
  WriteHow,
  WriteLeave,
  WriteMode,
  WritePiece,
  WritePut,
  WriteRefusal,
  WriteTold,
  WriteUnasked,
  WriteWork,
} from './write-port.ts'

/** `waiting`: a line, while the agent is asked. `told`: a line that goes by itself. */
const CARD_STAGES = ['gone', 'waiting', 'told', 'open'] as const
export type CardStage = (typeof CARD_STAGES)[number]

/** A piece of a corrected text; `kept`: the person has what they typed. */
export interface CardPiece extends WritePiece {
  readonly kept: boolean
}

/** What the agent has made of the text in one mode. */
export type CardAnswer =
  | { readonly kind: 'corrected'; readonly pieces: readonly CardPiece[] }
  | { readonly kind: 'translated'; readonly text: string }
  | { readonly kind: 'replied'; readonly rows: readonly string[] }

/** A line's words; `offers`: what can be done from it. */
export interface CardLine {
  readonly words: string
  readonly done: boolean
  readonly offers: 'translate' | 'allow' | null
}

export interface CardState {
  /** Another for each text and each line, so nothing of the last one glides into it. */
  readonly turn: number
  readonly stage: CardStage
  readonly line: CardLine | null
  readonly text: string
  readonly modes: readonly WriteMode[]
  readonly mode: WriteMode
  /** The agent is asked for what the card is to show. */
  readonly busy: boolean
  /** An answer is on its way into the app or onto the clipboard: nothing else is taken. */
  readonly putting: boolean
  /** The person is in another app: the card takes no keys from it. */
  readonly away: boolean
  readonly doing: string | null
  readonly answer: CardAnswer | null
  /** The corrected word the arrows are at, and the row Return is for. */
  readonly word: number | null
  readonly row: number
  /** The language of the translation, by its tag, and what it is chosen by. */
  readonly into: string
  readonly languages: Languages
  /** What is typed in the card's field, and the change under way. */
  readonly words: string
  readonly wish: string
  readonly problem: { readonly why: string; readonly localixd: boolean } | null
  /** The system asks the person for a leave, in a window of its own: the card waits for them. */
  readonly asking: boolean
  /** Why something just asked of the card did not come off. */
  readonly note: string | null
  /** The answers there are, by what was asked (`askedKey`): a mode come back to asks nothing. */
  readonly known: Readonly<Record<string, CardAnswer>>
}

export const NO_CARD: CardState = {
  turn: 0,
  stage: 'gone',
  line: null,
  text: '',
  modes: [],
  mode: 'correct',
  busy: false,
  putting: false,
  away: false,
  doing: null,
  answer: null,
  word: null,
  row: 0,
  into: 'en',
  languages: { chosen: 'en', own: [] },
  words: '',
  wish: '',
  problem: null,
  asking: false,
  note: null,
  known: {},
}

/** What the shell tells, and what the person does. */
export type CardAct =
  | (Extract<WriteTold, { kind: 'opened' }> & { readonly languages: Languages })
  | { readonly kind: 'refused'; readonly why: WriteRefusal }
  | { readonly kind: 'left' }
  | { readonly kind: 'back' }
  | { readonly kind: 'closed' }
  | { readonly kind: 'heard'; readonly event: WriteEvent }
  | { readonly kind: 'unasked'; readonly why: WriteUnasked }
  /** An answer went in or was copied; or it is on the clipboard instead, and why. */
  | { readonly kind: 'landed'; readonly put: WritePut }
  /** It went nowhere, and why: the card stays with it. */
  | { readonly kind: 'undone'; readonly why: string }
  /** The line of this turn has been there long enough. */
  | { readonly kind: 'passed'; readonly turn: number }
  | { readonly kind: 'words'; readonly text: string }
  | { readonly kind: 'mode'; readonly mode: WriteMode }
  | { readonly kind: 'next'; readonly by: number }
  | { readonly kind: 'into'; readonly tag: string }
  | { readonly kind: 'choose'; readonly row: number }
  | { readonly kind: 'pick'; readonly row: number }
  /** To the next row, and to the next corrected word. */
  | { readonly kind: 'walk'; readonly by: number }
  | { readonly kind: 'step'; readonly by: number }
  /** The typed word is given back, or the right one taken again. */
  | { readonly kind: 'word'; readonly at: number }
  | { readonly kind: 'enter' }
  | { readonly kind: 'escape' }
  | { readonly kind: 'stop' }
  | { readonly kind: 'copy' }
  | { readonly kind: 'chat' }
  | { readonly kind: 'allow' }
  | { readonly kind: 'leave' }

/** What the card asks of its host: the port's calls, the clipboard, the language kept. */
export type CardAsk =
  | {
      readonly kind: 'ask'
      readonly work: WriteWork
      readonly text: string
      readonly picture: boolean
    }
  | { readonly kind: 'change'; readonly work: WriteWork; readonly wish: string }
  | { readonly kind: 'stop' }
  | { readonly kind: 'leave' }
  | { readonly kind: 'put'; readonly text: string; readonly how: WriteHow }
  | { readonly kind: 'chat'; readonly text: string }
  | { readonly kind: 'allow'; readonly what: WriteLeave }
  | { readonly kind: 'copy'; readonly text: string }
  | { readonly kind: 'into'; readonly tag: string }

/** There is something to choose about it. */
export const isOpen = (piece: WritePiece): boolean => piece.typed !== piece.put

export const pieceText = (piece: CardPiece): string => (piece.kept ? piece.typed : piece.put)

const WORKS: { readonly [M in WriteMode]: (into: string) => WriteWork } = {
  correct: () => ({ kind: 'correct' }),
  translate: (into) => ({ kind: 'translate', into: languageName(into) }),
  continue: () => ({ kind: 'continue' }),
  reply: () => ({ kind: 'reply' }),
}

export const workOf = ({ mode, into }: CardState): WriteWork => WORKS[mode](into)

/** Under this an answer is known: what is asked for, a translation by its language. */
export const askedKey = (state: CardState): string => JSON.stringify(workOf(state))

const PLACES: { readonly [M in WriteMode]: WriteHow } = {
  correct: 'instead',
  translate: 'instead',
  continue: 'after',
  reply: 'instead',
}

/** Where the chosen answer goes: a way to go on behind the text, any other in its place. */
export const howOf = ({ mode }: CardState): WriteHow => PLACES[mode]

/** The rows to choose from; none where the answer is one text. */
export const rowsOf = ({ answer }: CardState): readonly string[] =>
  answer !== null && 'rows' in answer ? answer.rows : []

export const piecesOf = ({ answer }: CardState): readonly CardPiece[] =>
  answer !== null && 'pieces' in answer ? answer.pieces : []

const TEXTS: {
  readonly [K in CardAnswer['kind']]: (
    answer: Extract<CardAnswer, { kind: K }>,
    row: number,
  ) => string | undefined
} = {
  corrected: ({ pieces }) => pieces.map(pieceText).join(''),
  translated: ({ text }) => text,
  replied: ({ rows }, row) => rows[row],
}

/** The text the card has to give; none while there is no answer. */
export function answerText({ answer, row, problem }: CardState): string | null {
  if (answer === null || problem !== null) return null
  const read = TEXTS[answer.kind] as (answer: CardAnswer, row: number) => string | undefined
  return read(answer, row) || null
}

/** There is something to put in: a row as soon as it is whole, a text once all of it has come. */
export function isReady(state: CardState): boolean {
  if (state.putting || answerText(state) === null) return false
  const { answer, busy } = state
  if (answer === null) return false
  if ('rows' in answer) return true
  return !busy && !('pieces' in answer && !answer.pieces.some(isOpen))
}

/** The person's words for a change, if any are typed. */
export const wished = ({ words }: CardState): string => words.trim()
