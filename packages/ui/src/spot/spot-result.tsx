/**
 * A text for the app as the agent has made it (`result.ts`), over the window's field: the corrected
 * text with what changed marked, each word given back by a click; a new text; or three to choose
 * from. What is done with it stands under the field (`spot-foot.tsx`).
 */
import { Fragment, useState } from 'react'
import type { ComponentType } from 'react'

import { AnswerRows } from '../dock/answer-rows.tsx'
import type { Piece } from './pieces.ts'
import type { Result } from './result.ts'

/** What is chosen of a result: the words given back, the row marked. */
export interface Picked {
  readonly back: ReadonlySet<number>
  readonly row: number
}
export const NONE_PICKED: Picked = { back: new Set(), row: 0 }

const changed = ({ typed, put }: Piece): boolean => typed !== put

type Kind = Result['kind']
type Of<K extends Kind> = Extract<Result, { kind: K }>

const TEXT: { readonly [K in Kind]: (result: Of<K>, picked: Picked) => string | null } = {
  mended: ({ pieces }, { back }) =>
    pieces.some(changed)
      ? pieces.map((piece, at) => (back.has(at) ? piece.typed : piece.put)).join('')
      : null,
  text: ({ text }) => text,
  choices: ({ texts }, { row }) => texts[row] ?? null,
}

/** The text was right as it was typed. */
export const isClean = (result: Result | null): boolean =>
  result !== null && 'pieces' in result && !result.pieces.some(changed)

/** The text to put in; null, there is none or nothing in it differs. */
export function textOf(result: Result | null, picked: Picked): string | null {
  if (result === null) return null
  return (TEXT[result.kind] as (result: Result, picked: Picked) => string | null)(result, picked)
}

const wordTitle = ({ typed, put }: Piece, back: boolean): string => {
  if (back)
    return put.trim() === '' ? 'Click to leave it out' : `Click to correct it to “${put.trim()}”`
  return typed.trim() === ''
    ? 'Added. Click to leave it out'
    : `You typed “${typed.trim()}”. Click to keep it`
}

/** One changed piece: its blanks as text around it, so a line breaks where the text's own would. */
function Word(props: { readonly piece: Piece; readonly back: boolean; readonly turn: () => void }) {
  const { piece, back, turn } = props
  const text = back ? piece.typed : piece.put
  const word = text.trim()
  const from = word === '' ? text.length : text.indexOf(word)
  const title = wordTitle(piece, back)
  return (
    <>
      {text.slice(0, from)}
      <span
        role="button"
        tabIndex={-1}
        className="lx-spot-word"
        data-kept={back || undefined}
        aria-label={`${word}. ${title}`}
        title={title}
        onClick={turn}
      >
        {word}
      </span>
      {text.slice(from + word.length)}
    </>
  )
}

interface BodyProps<R extends Result> {
  readonly result: R
  readonly busy: boolean
  readonly picked: Picked
  readonly pick: (next: Picked) => void
  /** Puts this text in; the marked one when none is given. */
  readonly put: (text?: string) => void
}

function Mended({ result, picked, pick, busy }: BodyProps<Of<'mended'>>) {
  const { pieces } = result
  const { back } = picked
  const turn = (at: number) => {
    const next = new Set(back)
    if (!next.delete(at)) next.add(at)
    pick({ ...picked, back: next })
  }
  return (
    <p className="lx-spot-text" data-past={busy || undefined}>
      {pieces.map((piece, at) => (
        <Fragment key={at}>
          {changed(piece) ? (
            <Word piece={piece} back={back.has(at)} turn={() => turn(at)} />
          ) : (
            piece.put
          )}
        </Fragment>
      ))}
    </p>
  )
}

const Text = ({ result }: BodyProps<Of<'text'>>) => <p className="lx-spot-text">{result.text}</p>

function Choices({ result, picked, pick, put }: BodyProps<Of<'choices'>>) {
  const [moved, setMoved] = useState(false)
  return (
    <div className="lx-spot-rows" onPointerMove={() => setMoved(true)}>
      <AnswerRows
        label="Choose one"
        rows={result.texts.map((label, at) => ({ id: String(at), label, note: null }))}
        role="button"
        picked={[]}
        marked={picked.row}
        // A window that comes under a resting pointer keeps the first row.
        setMarked={(row) => (moved ? pick({ ...picked, row }) : undefined)}
        pick={(id) => put(result.texts[Number(id)])}
      />
    </div>
  )
}

const BODY: { readonly [K in Kind]: ComponentType<BodyProps<Of<K>>> } = {
  mended: Mended,
  text: Text,
  choices: Choices,
}

export function SpotResult(props: BodyProps<Result>) {
  const Body = BODY[props.result.kind] as ComponentType<BodyProps<Result>>
  return (
    <div className="lx-spot-result">
      <Body {...props} />
    </div>
  )
}
