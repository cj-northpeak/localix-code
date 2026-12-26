/** The words of the card over other apps (docs/ui.md "Over other apps"), by its modes. Pure. */
import type { CardState } from './card-state.ts'
import { answerText, isOpen, piecesOf, pieceText, rowsOf } from './card-state.ts'
import type { CardPiece } from './card-state.ts'
import type { WriteMode } from './write-port.ts'

export const MODE_WORDS: {
  readonly [M in WriteMode]: { readonly title: string; readonly doing: string }
} = {
  correct: { title: 'Correct', doing: 'Checking…' },
  translate: { title: 'Translate', doing: 'Translating…' },
  continue: { title: 'Continue', doing: 'Thinking…' },
  reply: { title: 'Reply', doing: 'Thinking…' },
}

/** What the agent does now, in its own words where it says them. */
export const doingWords = ({ doing, mode }: CardState): string => doing ?? MODE_WORDS[mode].doing

/** A corrected word and what it was, as a pointer resting on it and assistive tools have it. */
export function pieceWords(piece: CardPiece): string {
  const typed = piece.typed.trim()
  const put = piece.put.trim()
  if (piece.kept) return put === '' ? 'Click to leave it out' : `Click to correct it to “${put}”`
  return typed === '' ? 'Added. Click to leave it out' : `You typed “${typed}”. Click to keep it`
}

/** What a person who does not see the card is told: the word or the row they are at, else the
 *  answer; nothing while there is none. */
export function spoken(state: CardState): string {
  const text = answerText(state)
  if (text === null || state.busy) return ''
  const rows = rowsOf(state)
  if (rows.length > 0) return `${state.row + 1} of ${rows.length}. ${text.trim()}`
  const piece = state.word === null ? undefined : piecesOf(state)[state.word]
  if (piece !== undefined && isOpen(piece))
    return `${pieceText(piece).trim()}. ${pieceWords(piece)}`
  return text
}
