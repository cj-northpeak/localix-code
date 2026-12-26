/**
 * The card opened (`card-state.ts`): what the agent has made of the text, under it the one field a
 * change is described in, and at the foot the modes, and what can be done with the answer: a chat
 * about it, its copy, and what Return does. Among rows Return's is on the row itself.
 */
import { useEffect, useRef } from 'react'

import { Button, IconButton } from '../controls/button.tsx'
import { Segmented } from '../controls/segmented.tsx'
import { onMac } from '../workspace/key-table.ts'
import { keyLabel } from '../workspace/keys.ts'
import type { CardPartProps } from './card-answer.tsx'
import { Answer } from './card-answer.tsx'
import { answerText, isReady, rowsOf, wished } from './card-state.ts'
import { MODE_WORDS } from './card-words.ts'

/** A control's name with the key that does the same, as its tooltip has it. */
const named = (words: string, keys: string): string => `${words} (${keyLabel(keys, onMac())})`

/** The field, as tall as its text up to the sheet's most: an unseen copy in its cell sizes it. */
function Field({ state, act }: CardPartProps) {
  const field = useRef<HTMLTextAreaElement>(null)
  const { words, turn, mode, into, away } = state
  // The keys are the field's as the card opens, and again after a menu or a press took them.
  useEffect(() => {
    if (!away) field.current?.focus({ preventScroll: true })
  }, [turn, mode, into, away])
  return (
    <div className="lx-write-grow">
      <span className="lx-write-sizer" aria-hidden="true">
        {`${words}\u200b`}
      </span>
      <textarea
        ref={field}
        rows={1}
        className="lx-write-field"
        value={words}
        aria-label="Describe a change"
        placeholder="Describe a change"
        onChange={(event) => act({ kind: 'words', text: event.target.value })}
      />
    </div>
  )
}

/** What Return does now, as the one button that says it; none where a row does. */
function Do({ state, act }: CardPartProps) {
  const press = () => act({ kind: 'enter' })
  if (state.problem !== null)
    return (
      <Button small hint="⏎" onClick={press}>
        Try Again
      </Button>
    )
  if (wished(state) !== '')
    return (
      <Button
        small

        hint="⏎"
        disabled={state.busy || state.answer === null}
        onClick={press}
      >
        Change
      </Button>
    )
  if (rowsOf(state).length > 0 || state.modes.length === 1) return null
  return (
    <Button small hint="⏎" disabled={!isReady(state)} onClick={press}>
      Insert
    </Button>
  )
}

/** What can be done with the answer: glyphs, and what Return does in words. */
function Acts(props: CardPartProps) {
  const { state, act } = props
  const { busy, answer } = state
  return (
    <span className="lx-write-acts">
      {busy && answer !== null ? <span className="lx-spinner" aria-hidden="true" /> : null}
      {busy ? (
        <IconButton
          icon="stop"
          size="sm"
          label="Stop"
          title={named('Stop', 'cmd+.')}
          onClick={() => act({ kind: 'stop' })}
        />
      ) : null}
      <IconButton
        icon="chat"
        size="sm"
        label="Open in a chat"
        title={named('Open in a chat', 'cmd+enter')}
        onClick={() => act({ kind: 'chat' })}
      />
      <IconButton
        icon="copy"
        size="sm"
        label="Copy"
        title={named('Copy', 'cmd+c')}
        disabled={answerText(state) === null}
        onClick={() => act({ kind: 'copy' })}
      />
      <Do {...props} />
    </span>
  )
}

/** The modes of a typed text, and beside them what is done with it. */
function Foot(props: CardPartProps) {
  const { modes, mode } = props.state
  return (
    <div className="lx-write-foot">
      <Segmented
        label="What to do with the text"
        choices={modes.map((value) => ({ value, label: MODE_WORDS[value].title }))}
        value={mode}
        pick={(value) => props.act({ kind: 'mode', mode: value })}
      />
      <Acts {...props} />
    </div>
  )
}

export function Opened(props: CardPartProps) {
  // With one mode there is no foot: what is done with the answer ends the field's own line.
  const footed = props.state.modes.length > 1
  return (
    <>
      <Answer {...props} />
      <div className="lx-write-ask">
        <Field {...props} />
        {footed ? null : <Acts {...props} />}
      </div>
      {footed ? <Foot {...props} /> : null}
    </>
  )
}
