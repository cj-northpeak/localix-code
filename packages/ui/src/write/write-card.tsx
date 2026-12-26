/**
 * The card over another app (docs/ui.md "Over other apps"), the whole page of a small window of
 * its own: a line while the agent is asked, a line that goes by itself, or the card with the
 * answer. What it is at is a pure reducer's (`card-step.ts`); here what it asks goes to the shell
 * (`write-port.ts`), its keys are heard, and its drawn size is told: the shell shows the window at
 * just that size, so nothing here is laid out by the window's.
 */
import type { MouseEvent } from 'react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

import { Button, IconButton } from '../controls/button.tsx'
import { preferences, setPreference } from '../lib/preferences.ts'
import { onMac } from '../workspace/key-table.ts'
import type { CardPartProps } from './card-answer.tsx'
import { Doing, Right } from './card-answer.tsx'
import { cardKey } from './card-keys.ts'
import { Opened } from './card-open.tsx'
import type { CardAct, CardAsk, CardStage, CardState } from './card-state.ts'
import { NO_CARD } from './card-state.ts'
import { stepCard } from './card-step.ts'
import { spoken } from './card-words.ts'
import type { WriteCardPort, WriteTold } from './write-port.ts'

const OPEN: CardStage = 'open'
const GONE: CardStage = 'gone'

/** How long a line stays: read at a glance, and longer where it can be pressed. */
const LINE_MS = 4000
const OFFER_MS = 10_000

type Asks = {
  readonly [K in CardAsk['kind']]: (
    port: WriteCardPort,
    ask: Extract<CardAsk, { kind: K }>,
    act: (act: CardAct) => void,
  ) => void
}

const ASKS: Asks = {
  ask: (port, { work, text, picture }) => port.ask(work, text, picture),
  change: (port, { work, wish }) => port.change(work, wish),
  stop: (port) => port.stop(),
  leave: (port) => port.leave(),
  put: (port, { text, how }, act) =>
    void port.put(text, how).then(
      (put) => act({ kind: 'landed', put }),
      () => act({ kind: 'undone', why: 'Not put in. Copy it instead.' }),
    ),
  chat: (port, { text }) => port.chat(text),
  allow: (port, { what }) => port.allow(what),
  copy: (_, { text }, act) =>
    void navigator.clipboard.writeText(text).then(
      () => act({ kind: 'landed', put: { kind: 'done' } }),
      () => act({ kind: 'undone', why: 'Not copied' }),
    ),
  into: (_, { tag }) => setPreference('translateInto', tag),
}

/** What the shell tells, as an act: a new text comes with the person's languages. */
const toldAct = (told: WriteTold): CardAct =>
  'app' in told
    ? {
        ...told,
        languages: { chosen: preferences().translateInto, own: [...navigator.languages] },
      }
    : told

/** The card's state, moved by `act`, with what each act asks done as it is made. */
function useCard(port: WriteCardPort) {
  const [state, setState] = useState(NO_CARD)
  const now = useRef(state)
  const act = useCallback(
    (next: CardAct) => {
      const { state: after, asks } = stepCard(now.current, next)
      now.current = after
      setState(after)
      for (const ask of asks) {
        const run = ASKS[ask.kind] as (
          port: WriteCardPort,
          ask: CardAsk,
          act: (act: CardAct) => void,
        ) => void
        run(port, ask, act)
      }
    },
    [port],
  )
  useEffect(() => port.hear((told) => act(toldAct(told))), [port, act])
  return { state, now, act }
}

/** The field, wherever the focus is. */
const fieldOf = () => document.querySelector<HTMLTextAreaElement>('.lx-write-field')

/** Whether some text is selected on the card, in its field or in the answer. */
function selected(): boolean {
  const field = fieldOf()
  const typed = field !== null && field.selectionStart !== field.selectionEnd
  return typed || String(document.getSelection()) !== ''
}

/** Whether a key is of what has the focus: an open menu's, or a control's press of itself. */
function isTaken(event: KeyboardEvent): boolean {
  const target = event.target instanceof Element ? event.target : null
  if (event.defaultPrevented || target?.closest('.lx-menu-panel')) return true
  return Boolean(target?.closest('button')) && [' ', 'Enter'].includes(event.key)
}

/** The card's keys, wherever in it the focus is. */
function useCardKeys(now: { readonly current: CardState }, act: (act: CardAct) => void) {
  useEffect(() => {
    const mac = onMac()
    const onKey = (event: KeyboardEvent) => {
      if (isTaken(event)) return
      const asked = cardKey(event, now.current, { mac, selected: selected() })
      if (asked !== null) {
        event.preventDefault()
        act(asked)
        return
      }
      // What is typed after a press elsewhere on the card is the field's.
      if (event.key.length === 1 && !event.metaKey && !event.ctrlKey) fieldOf()?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [now, act])
}

/** Tells the shell the size the card is drawn at, each time it or what it is at changes. */
function useSize(port: WriteCardPort, state: CardState) {
  const box = useRef<HTMLDivElement>(null)
  const told = useRef('')
  const { turn, stage, away } = state
  useLayoutEffect(() => {
    const node = box.current
    if (node === null || stage === GONE) return undefined
    const tell = () => {
      const { width, height } = node.getBoundingClientRect()
      const size = {
        width: Math.ceil(width),
        height: Math.ceil(height),
        keys: stage === OPEN && !away,
      }
      const said = JSON.stringify([turn, stage, size])
      if (said === told.current || size.width === 0) return
      told.current = said
      port.size(size)
    }
    tell()
    const watch = new ResizeObserver(tell)
    watch.observe(node)
    return () => watch.disconnect()
  }, [port, turn, stage, away])
  return box
}

/** A line goes after its time, which stands still while the pointer is over it. */
function usePassing({ turn, line }: CardState, held: boolean, act: (act: CardAct) => void) {
  useEffect(() => {
    if (line === null || held) return undefined
    const time = line.offers === null ? LINE_MS : OFFER_MS
    const timer = setTimeout(() => act({ kind: 'passed', turn }), time)
    return () => clearTimeout(timer)
  }, [turn, line, held, act])
}

function Told({ state, act }: CardPartProps) {
  if (state.line === null) return null
  const { words, done, offers } = state.line
  const offer = offers === null ? null : OFFERS[offers]
  return (
    <div
      className="lx-write-line lx-arrive"
      // Read, it goes at a click.
      onClick={offer === null ? () => act({ kind: 'leave' }) : undefined}
    >
      {done ? <Right /> : <span role="status">{words}</span>}
      {offer === null ? null : (
        <Button small onClick={() => act(offer.act)}>
          {offer.words}
        </Button>
      )}
    </div>
  )
}

const OFFERS = {
  translate: { words: 'Translate', act: { kind: 'mode', mode: 'translate' } },
  allow: { words: 'Allow…', act: { kind: 'allow' } },
} as const satisfies Record<string, { readonly words: string; readonly act: CardAct }>

const Waiting = ({ state, act }: CardPartProps) => (
  <div className="lx-write-line lx-arrive">
    <Doing state={state} />
    <IconButton icon="cross" size="sm" label="Cancel" onClick={() => act({ kind: 'leave' })} />
  </div>
)

const Open = (props: CardPartProps) => (
  <div className="lx-write-open lx-arrive">
    <Opened {...props} />
  </div>
)

const DRAWN: { readonly [S in CardStage]: (props: CardPartProps) => React.ReactNode } = {
  gone: () => null,
  waiting: Waiting,
  told: Told,
  open: Open,
}

/** A press keeps the keys in the field; a text is still selected by the pointer. */
const keepKeys = (event: MouseEvent) => {
  if (event.target instanceof Element && event.target.closest('button, [role="button"]'))
    event.preventDefault()
}

export function WriteCard({ port }: { readonly port: WriteCardPort }) {
  const { state, now, act } = useCard(port)
  const [held, setHeld] = useState(false)
  useCardKeys(now, act)
  usePassing(state, held, act)
  const box = useSize(port, state)
  const Drawn = DRAWN[state.stage]
  return (
    <div
      ref={box}
      className="lx-ground lx-write"
      data-stage={state.stage}
      onMouseDown={keepKeys}
      // Moved over it, not come under a pointer at rest.
      onMouseMove={({ movementX, movementY }) =>
        movementX === 0 && movementY === 0 ? undefined : setHeld(true)
      }
      onMouseLeave={() => setHeld(false)}
    >
      <Drawn key={`${state.turn} ${state.stage}`} state={state} act={act} />
      <p className="lx-sr" aria-live="polite">
        {state.stage === OPEN ? spoken(state) : ''}
      </p>
    </div>
  )
}
