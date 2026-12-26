/**
 * What the agent has made of the text, by the card's mode (`card-state.ts`): the corrected text
 * with what changed marked, each word given back by a click; the translation under its language;
 * the replies, or the ways to go on, as the rows a question's answers are; that the agent is at it;
 * and why there is no answer.
 */
import { Fragment, useEffect, useRef } from 'react'

import { Button } from '../controls/button.tsx'
import { Menu } from '../controls/menu.tsx'
import { AnswerRows } from '../dock/answer-rows.tsx'
import { Icon } from '../icons/icon.tsx'
import type { CardAct, CardPiece, CardState } from './card-state.ts'
import { isOpen, piecesOf, pieceText, rowsOf, wished } from './card-state.ts'
import { doingWords, MODE_WORDS, pieceWords } from './card-words.ts'
import { languageName, LANGUAGES } from './language.ts'
import type { WriteMode } from './write-port.ts'

export interface CardPartProps {
  readonly state: CardState
  readonly act: (act: CardAct) => void
}

/** The agent is asked: in the place its answer is to stand, or in the line before the card. */
export function Doing({ state }: { readonly state: CardState }) {
  return (
    <>
      <span className="lx-spinner" aria-hidden="true" />
      <span className="lx-write-doing" role="status">
        {doingWords(state)}
      </span>
    </>
  )
}

export function Right() {
  return (
    <>
      <Icon name="check" className="lx-write-check" />
      <span role="status">No mistakes found</span>
    </>
  )
}

/** One piece: its blanks as text around it, so a line breaks where the text's own would. */
function Word(props: {
  readonly piece: CardPiece
  readonly here: boolean
  readonly turn: () => void
}) {
  const { piece, here, turn } = props
  const text = pieceText(piece)
  if (!isOpen(piece)) return <>{text}</>
  const word = text.trim()
  const from = word === '' ? text.length : text.indexOf(word)
  return (
    <>
      {text.slice(0, from)}
      <span
        role="button"
        tabIndex={-1}
        className="lx-write-word"
        data-kept={piece.kept || undefined}
        data-here={here || undefined}
        aria-label={`${word}. ${pieceWords(piece)}`}
        title={pieceWords(piece)}
        onClick={turn}
      >
        {word}
      </span>
      {text.slice(from + word.length)}
    </>
  )
}

function Corrected({ state, act }: CardPartProps) {
  const pieces = piecesOf(state)
  if (!pieces.some(isOpen))
    return (
      <div className="lx-write-said">
        <Right />
      </div>
    )
  return (
    <p className="lx-write-text" data-past={state.busy || undefined}>
      {pieces.map((piece, at) => (
        <Fragment key={at}>
          <Word piece={piece} here={state.word === at} turn={() => act({ kind: 'word', at })} />
        </Fragment>
      ))}
    </p>
  )
}

/** The language the text goes into, another chosen in the ui's one menu. */
function Into({ state, act }: CardPartProps) {
  return (
    <Menu
      label="Translate to"
      filter="Find a language"
      entries={LANGUAGES.map(({ tag, name }) => ({
        id: tag,
        label: name,
        checked: tag === state.into,
      }))}
      pick={({ id }) => act({ kind: 'into', tag: id })}
      trigger={(props) => (
        <Button
          {...props}
          small
          trail="chevron-down"
          aria-label={`Translate to ${languageName(state.into)}`}
        >
          {languageName(state.into)}
        </Button>
      )}
    />
  )
}

function Translated({ state }: CardPartProps) {
  const text = state.answer !== null && 'text' in state.answer ? state.answer.text : ''
  // Words still coming are the answer already; those a change is to replace step back.
  return (
    <p className="lx-write-text" data-past={state.wish !== '' || undefined}>
      {text}
    </p>
  )
}

/**
 * Whether the pointer has moved since the rows were there or a key chose one: a card that comes
 * under a resting pointer keeps the first row, and the arrows are not undone by it.
 */
function usePointerMoved(rest: unknown) {
  const last = useRef<string | null>(null)
  const moved = useRef(false)
  useEffect(() => {
    last.current = null
    moved.current = false
  }, [rest])
  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const at = `${event.screenX} ${event.screenY}`
      moved.current ||= last.current !== null && last.current !== at
      last.current = at
    }
    window.addEventListener('pointermove', onMove, true)
    return () => window.removeEventListener('pointermove', onMove, true)
  }, [])
  return moved
}

function Rows({ state, act }: CardPartProps) {
  const moved = usePointerMoved(state.turn)
  const rows = rowsOf(state).map((text, at) => ({
    id: String(at),
    label: text.trim(),
    // The agent puts the one it would take first.
    note: at === 0 ? 'Recommended' : null,
  }))
  return (
    <div className="lx-write-rows" data-past={state.wish !== '' || undefined}>
      <AnswerRows
        label={MODE_WORDS[state.mode].title}
        rows={rows}
        role="button"
        picked={[]}
        // With words in the field Return asks for the change: no row is the one it gives.
        marked={wished(state) === '' ? state.row : -1}
        setMarked={(row) => (moved.current ? act({ kind: 'choose', row }) : undefined)}
        pick={(id) => act({ kind: 'pick', row: Number(id) })}
      />
    </div>
  )
}

function Trouble({ state, act }: CardPartProps) {
  if (state.problem === null) return null
  const { why, localixd } = state.problem
  return (
    <div className="lx-write-trouble">
      <p role="alert">{why}</p>
      {localixd ? (
        <Button small icon="open" onClick={() => act({ kind: 'chat' })}>
          Open Localix Code
        </Button>
      ) : null}
    </div>
  )
}

const ANSWERS: { readonly [M in WriteMode]: (props: CardPartProps) => React.ReactNode } = {
  correct: Corrected,
  translate: Translated,
  continue: Rows,
  reply: Rows,
}
/** What stands over an answer, whether it is there yet or not. */
const HEADS: Partial<Record<WriteMode, (props: CardPartProps) => React.ReactNode>> = {
  translate: Into,
}

export function Answer({ state, act }: CardPartProps) {
  const Body = ANSWERS[state.mode]
  const Head = HEADS[state.mode]
  const { answer, problem, note } = state
  return (
    <div className="lx-write-answer">
      {Head ? (
        <div className="lx-write-head">
          <Head state={state} act={act} />
        </div>
      ) : null}
      {problem === null ? null : <Trouble state={state} act={act} />}
      {problem === null && answer === null ? (
        <div className="lx-write-said">
          <Doing state={state} />
        </div>
      ) : null}
      {problem === null && answer !== null ? (
        <div className="lx-write-roll">
          <Body state={state} act={act} />
        </div>
      ) : null}
      {note === null ? null : (
        <p className="lx-write-note" role="status">
          {note}
        </p>
      )}
    </div>
  )
}
