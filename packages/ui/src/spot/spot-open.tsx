/**
 * The window over another app while it is open: its first line (`spot-head.tsx`), the composer a chat
 * has with one line under its field (`spot-foot.tsx`), and between them the app's talk: a text for
 * the app as one (`spot-result.tsx`), all else as the chat it is. It is as tall as what it holds.
 */
import type { SessionView, ViewState } from '@localix-code/contracts'
import type { ReactNode } from 'react'
import { useEffect, useMemo, useState } from 'react'

import { PanelPage } from '../controls/in-page.tsx'
import { useHost } from '../host.tsx'
import { stopWords } from '../lib/session-facts.ts'
import { SessionScreen } from '../session/session-screen.tsx'
import type { Small } from '../slots.tsx'
import { SlotsProvider, useSlots } from '../slots.tsx'
import { onMac } from '../workspace/key-table.ts'
import { DEEDS } from './deeds.ts'
import { dropHandsAsk, handsAskNow, useHandsAsks } from './hands-ask.ts'
import type { Offers } from './offers.ts'
import type { Turned } from './result.ts'
import { givesText, turnedOf } from './result.ts'
import type { Answered } from './spot-foot.tsx'
import { SpotFoot, useOffers } from './spot-foot.tsx'
import { HandsAsked } from './hands-asked.tsx'
import { SpotHead } from './spot-head.tsx'
import { spotKeys } from './spot-keys.ts'
import type { SpotHow, SpotPort } from './spot-port.ts'
import type { Picked } from './spot-result.tsx'
import { isClean, NONE_PICKED, SpotResult, textOf } from './spot-result.tsx'
import { shownSession } from './spot-shown.ts'
import type { SpotState } from './spot-state.ts'
import type { SpotTalk } from './spot-talk.ts'

const NO_TURN: Turned = { result: null, idea: null, busy: false, does: null, said: '' }

interface OpenProps {
  readonly state: SpotState
  readonly talk: SpotTalk
  readonly port: SpotPort
  readonly view: ViewState
  /** The stack's other apps, while it is small. */
  readonly others: ReactNode
}

const givesOf = (asked: SpotState['asked']) =>
  asked === null || asked === 'own' ? null : DEEDS[asked].gives

const howOf = (asked: SpotState['asked']): SpotHow =>
  givesOf(asked) === 'after' ? 'after' : 'instead'

/** What the session has come to since it was asked. */
function useTurned(session: SessionView | undefined, { asked, look }: SpotState): Turned {
  const typed = look?.text ?? ''
  return useMemo(
    () =>
      session === undefined || asked === null ? NO_TURN : turnedOf(session, givesOf(asked), typed),
    [session, asked, typed],
  )
}

/** The answer, what of it is chosen, and putting it in; its idea is kept as it comes. */
function useAnswer(session: SessionView | undefined, state: SpotState, talk: SpotTalk) {
  const { asked, turn } = state
  const { idea, does, said, ...turned } = useTurned(session, state)
  const busy = turned.busy || state.starting
  const clean = !busy && isClean(turned.result)
  const result = clean ? null : turned.result
  const [picked, pick] = useState<Picked>(NONE_PICKED)
  const messages = session?.items.filter((item) => 'echo' in item).length ?? 0
  // Another question's answer starts with nothing chosen.
  useEffect(() => pick(NONE_PICKED), [messages, turn])
  useEffect(() => {
    if (idea !== null) talk.idea(idea)
    // Once for an answer: it is parsed again at each draw.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [idea?.title, messages])
  const put = (text = textOf(result, picked) ?? undefined) => {
    if (text !== undefined && !busy) talk.put(text, howOf(asked))
  }
  return { result, clean, busy, does, said, picked, pick, put }
}

/** Return, the arrows and the buttons' numbers while the window is open. */
function useKeys(
  { state, talk }: OpenProps,
  offers: Offers,
  { result, pick, put }: ReturnType<typeof useAnswer>,
) {
  const host = useHost()
  const { session, asked } = state
  const press = (at: number) => {
    const deed = offers.atHand[at]
    if (deed !== undefined) talk.press(deed)
  }
  useEffect(() =>
    spotKeys(onMac(), {
      empty: () => {
        if (session === null) return true
        const { text, parts } = host.readDraft(session)
        return text.trim() === '' && parts.length === 0
      },
      enter: () => (asked === null ? press(0) : put()),
      deed: press,
      row: (by) => {
        if (result === null || !('texts' in result)) return false
        const most = result.texts.length
        pick((now) => ({ ...now, row: (now.row + by + most) % most }))
        return true
      },
      refuse: () => {
        if (session === null || handsAskNow(session) === null) return false
        dropHandsAsk(session)
        return true
      },
      anew: talk.anew,
      leave: talk.leave,
    }),
  )
}

/** The view with the window's chat as it is read. */
function useShown(view: ViewState, session: SessionView | undefined): ViewState {
  const shown = useMemo(() => (session === undefined ? null : shownSession(session)), [session])
  return useMemo(
    () => (shown === null ? view : { ...view, open: { ...view.open, [shown.id]: shown } }),
    [view, shown],
  )
}

function NotYet({ ready }: { readonly ready: boolean }) {
  return (
    <div className="lx-spot-said">
      <span className="lx-spinner" aria-hidden="true" />
      <span className="lx-spot-doing" role="status">
        {ready ? 'Starting' : 'Waiting for localixd'}
      </span>
    </div>
  )
}

type AnswerNow = ReturnType<typeof useAnswer>

/** The answer as the line under the field needs it. */
function answeredOf(answer: AnswerNow, session: SessionView): Answered {
  const { result, clean, busy, does, said, picked, put } = answer
  const text = textOf(result, picked)
  const chat = said === '' || clean ? null : said
  return {
    busy,
    does,
    clean,
    copies: result === null ? chat : text,
    // A row of several puts itself in as it is pressed.
    put: text === null || result === null || 'texts' in result ? null : () => put(),
    ended: stopWords(session.turn.stopReason),
  }
}

/** What the field asks for: a question, what to change in a text, or the next words of a chat. */
function asksOf({ asked, look }: SpotState, { result }: AnswerNow): string {
  if (asked === null) return `Ask about ${look?.spot.app.name ?? 'this app'}`
  return result === null ? 'Reply…' : 'Say what to change'
}

/** The composer's place in this window: what its field asks for, and the line under it. */
function Under(props: {
  readonly open: OpenProps
  readonly session: SessionView
  readonly offers: Offers
  readonly answer: AnswerNow
  readonly children: ReactNode
}) {
  const { open, session, offers, answer, children } = props
  const { state, talk } = open
  const host = useHost()
  const slots = useSlots()
  const ask = useHandsAsks().get(session.id) ?? null
  const small: Small = {
    asks: asksOf(state, answer),
    ask: ask === null ? null : <HandsAsked ask={ask} />,
    foot: (model, restore) => (
      <SpotFoot
        state={state}
        talk={talk}
        offers={offers}
        answer={answeredOf(answer, session)}
        begun={session.items.length > 0}
        asks={ask !== null || session.asks.length > 0}
        stop={() => host.post({ type: 'cancel', session: session.id })}
        model={model}
        restore={restore}
      />
    ),
  }
  return <SlotsProvider value={{ ...slots, small }}>{children}</SlotsProvider>
}

export function SpotOpen(props: OpenProps) {
  const { state, talk, port, view, others } = props
  const host = useHost()
  const { look, asked, session: id, turn } = state
  // The composer's panels are pages of this window (`in-page.tsx`).
  const [page, setPage] = useState<HTMLElement | null>(null)
  const session = id === null ? undefined : view.open[id]
  const offers = useOffers(look)
  const answer = useAnswer(session, state, talk)
  useKeys(props, offers, answer)
  const { busy } = answer
  const shown = useShown(view, session)
  const there = session !== undefined
  useEffect(() => {
    if (!there) return undefined
    const focus = () => host.signal({ type: 'focus' })
    focus()
    // The keys come to the window after it is drawn, and its web view then takes its first button.
    window.addEventListener('focus', focus)
    return () => window.removeEventListener('focus', focus)
  }, [host, id, turn, there])

  const head = (
    <SpotHead
      state={state}
      talk={talk}
      port={port}
      busy={busy}
      begun={(session?.items.length ?? 0) > 0}
      others={others}
    />
  )
  if (session === undefined)
    return (
      <div className="lx-spot-open lx-arrive">
        {head}
        <NotYet ready={view.connection.phase === 'ready'} />
      </div>
    )
  const { result, clean } = answer
  const gives = givesOf(asked)
  // Until a text for the app comes, the line under the field says all there is.
  const coming = gives !== null && busy && givesText(gives)
  const bare = session.items.length === 0 || clean || (coming && result === null)
  const text =
    result === null || session.asks.length > 0 ? undefined : (
      <SpotResult {...answer} result={result} />
    )
  return (
    <div className="lx-spot-open lx-arrive">
      {head}
      <PanelPage value={page}>
        <Under open={props} session={session} offers={offers} answer={answer}>
          <SessionScreen state={shown} id={session.id} body={bare ? null : text} />
        </Under>
      </PanelPage>
      <div ref={setPage} className="lx-spot-page" />
    </div>
  )
}
