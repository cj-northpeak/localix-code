/**
 * The window over another app while it is open, by its face (`spot-face.ts`): the composer a chat has
 * with one line under its field (`spot-foot.tsx`); one line while the agent works (`spot-line.tsx`),
 * its question under it; and with an answer that alone, under what was asked (`spot-head.tsx`): a text
 * for the app as one (`spot-result.tsx`), all else as the chat it is. It is as tall as what it holds.
 */
import type { SessionView, ViewState } from '@localix-code/contracts'
import type { ReactNode } from 'react'
import { useEffect, useMemo, useState } from 'react'
import { flushSync } from 'react-dom'

import { PanelPage } from '../controls/in-page.tsx'
import type { MenuAsk } from '../controls/menu.tsx'
import { useHost } from '../host.tsx'
import { SessionScreen } from '../session/session-screen.tsx'
import type { Small } from '../slots.tsx'
import { SlotsProvider, useSlots } from '../slots.tsx'
import { onMac } from '../workspace/key-table.ts'
import { keyWords } from '../workspace/keys.ts'
import { dropHandsAsk, handsAskNow, useHandsAsks } from './hands-ask.ts'
import type { Offers } from './offers.ts'
import { givesText } from './result.ts'
import { Beside, First, hasHead, Tells } from './spot-first.tsx'
import { SpotFold } from './spot-fold.tsx'
import { SpotFoot, useOffers } from './spot-foot.tsx'
import { HandsAsked } from './hands-asked.tsx'
import type { AnswerNow } from './spot-answer.ts'
import { answeredOf, givesOf, useAnswer, useRead } from './spot-answer.ts'
import type { Face } from './spot-face.ts'
import { answerOf, faceOf } from './spot-face.ts'
import { spotKeys } from './spot-keys.ts'
import type { SpotPort } from './spot-port.ts'
import { SpotProject } from './spot-project.tsx'
import { SpotResult } from './spot-result.tsx'
import { namesIn, scopeOf } from './spot-scope.ts'
import { useSessions } from './spot-sessions.tsx'
import { shownSession } from './spot-shown.ts'
import type { SpotState } from './spot-state.ts'
import type { SpotTalk } from './spot-talk.ts'
import { readyWords } from './spot-voice.ts'
import type { SpokenCommand } from '../voice/spoken-words.ts'

interface OpenProps {
  readonly state: SpotState
  readonly talk: SpotTalk
  readonly port: SpotPort
  readonly view: ViewState
  /** What goes on in other sessions, while it is small. */
  readonly others: ReactNode
}

/** What the keys bring into the window. */
interface Shows {
  /** The field, in a window that is one line; null, it is there. */
  readonly write: (() => void) | null
  /** The sessions there were. */
  readonly list: () => void
}

/** Return, the arrows and the buttons' numbers while the window is open. */
function useKeys(
  { state, talk }: OpenProps,
  offers: Offers,
  { put }: AnswerNow,
  { write, list }: Shows,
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
      refuse: () => {
        if (session === null || handsAskNow(session) === null) return false
        dropHandsAsk(session)
        return true
      },
      voice: talk.voice.now,
      write,
      anew: talk.anew,
      list,
      leave: talk.leave,
    }),
  )
}

/** The view with the window's chat as it is read: `whole`, or its last answer alone. */
function useShown(view: ViewState, session: SessionView | undefined, whole: boolean): ViewState {
  const shown = useMemo(() => {
    if (session === undefined) return null
    const all = shownSession(session)
    return whole ? all : { ...all, items: answerOf(all.items) }
  }, [session, whole])
  return useMemo(
    () => (shown === null ? view : { ...view, open: { ...view.open, [shown.id]: shown } }),
    [view, shown],
  )
}

function NotYet({ ready, talk }: { readonly ready: boolean; readonly talk: SpotTalk }) {
  return (
    <div className="lx-spot-said">
      <span className="lx-spinner" aria-hidden="true" />
      <span className="lx-spot-doing" role="status">
        {ready ? 'Starting' : 'Waiting for localixd'}
      </span>
      <span className="lx-spot-gap" />
      <SpotFold talk={talk} />
    </div>
  )
}

/** More of a title than the field's one line has room for. */
const TITLE_MOST = 36

/** What a question would be of: what the window shows, by its name; a chosen part is in the line above. */
function invites(look: SpotState['look']): string {
  if (look === null) return 'Ask about this app'
  const { says, chosen } = scopeOf(look)
  if (chosen) return 'Ask about this'
  const of = says === '' ? look.spot.app.name : says
  return `Ask about ${of.length > TITLE_MOST ? `${of.slice(0, TITLE_MOST).trimEnd()}…` : of}`
}

/** What the field asks for: a question, what to change in a text, or the next words of a chat. */
function asksOf({ asked, look }: SpotState, { result, busy }: AnswerNow): string {
  if (asked === null) return invites(look)
  if (busy) return 'Say more…'
  return result === null ? 'Reply…' : 'Say what to change'
}

/** The composer's place in this window: what its field asks for, and the line under it. */
function Under(props: {
  readonly open: OpenProps
  readonly session: SessionView
  readonly offers: Offers
  readonly answer: AnswerNow
  /** All of the talk is read, not its last answer alone. */
  readonly whole: boolean
  readonly children: ReactNode
}) {
  const { open, session, offers, answer, whole, children } = props
  const { state, talk, port, view } = open
  const host = useHost()
  const slots = useSlots()
  const ask = useHandsAsks().get(session.id) ?? null
  const stop = () => host.post({ type: 'cancel', session: session.id })
  const { put } = answeredOf(answer)
  const told: { readonly [C in SpokenCommand]: (() => void) | null } = {
    anew: talk.anew,
    fold: talk.leave,
    before: talk.before,
    insert: put,
    stop: answer.busy ? stop : talk.leave,
  }
  const small: Small = {
    asks: asksOf(state, answer),
    hints: [
      asksOf(state, answer),
      put === null ? 'Say “thanks” to close' : 'Say “insert” to put it in',
    ],
    reads: whole ? 'end' : 'top',
    ask: ask === null ? null : <HandsAsked ask={ask} />,
    held: state.held,
    listens: state.by === 'person',
    told: (command) => {
      const act = told[command]
      act?.()
      return act !== null
    },
    heard: talk.voice.heard,
    fell: talk.voice.fell,
    names: state.look === null ? [] : namesIn(state.look),
    ready: readyWords(keyWords('open-wing')),
    settings: port.voices,
    foot: (model, restore, voice) => (
      <SpotFoot
        state={state}
        talk={talk}
        offers={offers}
        answer={answeredOf(answer)}
        begun={session.items.length > 0}
        asks={ask !== null || session.asks.length > 0}
        project={(back) => (
          <SpotProject now={state.now} sessions={view.sessions} work={talk.work} restore={back} />
        )}
        stop={stop}
        model={model}
        restore={restore}
        voice={voice}
        allow={() => port.allow('hears')}
      />
    ),
  }
  return <SlotsProvider value={{ ...slots, small }}>{children}</SlotsProvider>
}

/** What stands between the first line and the field: nothing while there is nothing to read, a text
 *  for the app, or (undefined) the chat itself. */
function bodyOf(face: Face, { state }: OpenProps, answer: AnswerNow, begun: boolean) {
  const { result, clean, busy } = answer
  const gives = givesOf(state.asked)
  const isComing = gives !== null && busy && givesText(gives)
  if (face !== 'answer' || !begun || clean || (isComing && result === null)) return null
  return result === null ? undefined : <SpotResult {...answer} result={result} />
}

/** The keys go to the field as the window opens, and as the field comes back into it. */
function useFocus(turn: string, writes: boolean): void {
  const host = useHost()
  useEffect(() => {
    if (!writes) return undefined
    const focus = () => host.signal({ type: 'focus' })
    focus()
    // The keys come to the window after it is drawn, and its web view then takes its first button.
    window.addEventListener('focus', focus)
    return () => window.removeEventListener('focus', focus)
  }, [host, turn, writes])
}

export function SpotOpen(props: OpenProps) {
  const { state, talk, view } = props
  const { look, asked, session: id, turn } = state
  // The composer's panels are pages of this window (`in-page.tsx`).
  const [page, setPage] = useState<HTMLElement | null>(null)
  const session = id === null ? undefined : view.open[id]
  const offers = useOffers(look)
  const answer = useAnswer(session, state, talk)
  const read = useRead(session, state, answer)
  const [ask, setAsk] = useState<MenuAsk | null>(null)
  const hands = useHandsAsks().has(id ?? '')
  const face = faceOf({
    asks: hands || (session?.asks.length ?? 0) > 0,
    busy: answer.busy,
    asked: asked !== null,
    open: read.open,
  })
  useKeys(props, offers, answer, {
    write: face === 'works' ? () => flushSync(read.unfold) : null,
    list: () => setAsk({ asked: () => setAsk(null) }),
  })
  // The words are seen as they are heard: the line opens for them.
  const { unfold } = read
  const opens = state.speaks && face === 'works'
  useEffect(() => {
    if (opens) unfold()
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [opens])
  const shown = useShown(view, session, read.whole)
  const sessions = useSessions(state, talk, view)
  useFocus(`${id} ${turn}`, session !== undefined && (face === 'fresh' || face === 'answer'))
  if (look === null) return null
  return (
    <div className="lx-spot-open lx-arrive" data-face={face} data-whole={read.whole || undefined}>
      {session === undefined ? (
        <NotYet ready={view.connection.phase === 'ready'} talk={talk} />
      ) : (
        <>
          <First
            open={props}
            session={session}
            answer={answer}
            read={read}
            face={face}
            sessions={sessions}
            ask={ask}
          />
          <PanelPage value={page}>
            <Under
              open={props}
              session={session}
              offers={offers}
              answer={answer}
              whole={read.whole}
            >
              <SessionScreen
                state={shown}
                id={session.id}
                body={bodyOf(face, props, answer, session.items.length > 0)}
              />
            </Under>
          </PanelPage>
          <Tells face={face} note={state.note} session={session} />
          {hasHead(face, look) ? null : <Beside {...props} sessions={sessions} ask={ask} />}
        </>
      )}
      <div ref={setPage} className="lx-spot-page" />
    </div>
  )
}
