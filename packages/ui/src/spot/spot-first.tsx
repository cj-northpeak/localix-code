/**
 * What stands round the window's field and its answer: the first line, by what the window is at
 * (`spot-face.ts`), the app in the field's own line where it has none, and what there is to say of an answer.
 */
import type { SessionView } from '@localix-code/contracts'
import type { ReactNode } from 'react'

import type { MenuAsk } from '../controls/menu.tsx'
import { useHost } from '../host.tsx'
import { stopWords } from '../lib/session-facts.ts'
import type { AnswerNow, useRead } from './spot-answer.ts'
import type { Face } from './spot-face.ts'
import { SpotFold } from './spot-fold.tsx'
import { SpotSays } from './spot-foot.tsx'
import { SpotHead } from './spot-head.tsx'
import { SpotLine } from './spot-line.tsx'
import type { Look, SpotPort } from './spot-port.ts'
import { scopeOf } from './spot-scope.ts'
import type { Session } from './spot-sessions.tsx'
import { SpotSessions } from './spot-sessions.tsx'
import { titleOf } from './spot-shown.ts'
import type { SpotState } from './spot-state.ts'
import type { SpotTalk } from './spot-talk.ts'

interface RoundProps {
  readonly state: SpotState
  readonly talk: SpotTalk
  readonly port: SpotPort
  /** What goes on in other sessions, while it is small. */
  readonly others: ReactNode
  readonly sessions: readonly Session[]
  /** The list of them is asked for by the keys. */
  readonly ask: MenuAsk | null
}

/** The window's first line. At work and asking it is all there is of the talk; over an answer, or what
 *  is chosen in the app, it is the head; and none, the app stands in the field's own line (`Beside`). */
export function First(props: {
  readonly open: Omit<RoundProps, 'sessions' | 'ask'>
  readonly session: SessionView
  readonly answer: AnswerNow
  readonly read: ReturnType<typeof useRead>
  readonly face: Face
  readonly sessions: readonly Session[]
  readonly ask: MenuAsk | null
}) {
  const { open, session, answer, read, face, sessions, ask } = props
  const { state, talk, port, others } = open
  const host = useHost()
  const { look, desk } = state
  if (look === null || desk === null) return null
  if (face === 'works' || face === 'asks')
    return (
      <SpotLine
        sessions={sessions}
        port={port}
        mark={face === 'asks' ? 'warn' : 'spinner'}
        says={answer.says}
        others={others}
        talk={talk}
        unfold={read.unfold}
        session={session.id}
        ask={ask}
        stop={() => host.post({ type: 'cancel', session: session.id })}
      />
    )
  if (!hasHead(face, look)) return null
  // A question the agent did not take is in none of its turns, and still waits over the field.
  const words = titleOf(session) || look.spot.app.name
  const talked = { asked: words, whole: read.whole, turn: read.turn }
  return (
    <SpotHead
      state={state}
      talk={talk}
      port={port}
      busy={answer.busy}
      talked={face === 'fresh' ? null : talked}
      sessions={sessions}
      others={others}
      ask={ask}
    />
  )
}

export const hasHead = (face: Face, look: Look): boolean => face !== 'fresh' || scopeOf(look).chosen

/** The app in the field's own line, and at its end what goes on in other sessions and Fold. */
export function Beside({ state, talk, port, others, sessions, ask }: RoundProps) {
  const { look, desk } = state
  if (look === null || desk === null) return null
  return (
    <div className="lx-spot-beside">
      <SpotSessions all={sessions} pick={talk.pick} port={port} ask={ask} />
      <span className="lx-spot-gap" />
      {others}
      <SpotFold talk={talk} />
    </div>
  )
}

/** What there is to say of an answer that is read. */
export function Tells(props: {
  readonly face: Face
  readonly note: string | null
  readonly session: SessionView
}) {
  const says = props.note ?? stopWords(props.session.turn.stopReason)
  return props.face !== 'answer' || says === null ? null : <SpotSays says={says} />
}
