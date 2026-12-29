/**
 * The first line of the window over other apps, where there is something to say in it: what the person
 * has chosen in the app (`spot-scope.ts`), as a line chosen in a file is, or what they asked, whose
 * press lists the sessions; then what goes on in others, all of this one, a new one, Localix Code's window with it, and Fold.
 */
import type { ReactNode } from 'react'

import { IconButton } from '../controls/button.tsx'
import type { MenuAsk } from '../controls/menu.tsx'
import { onMac } from '../workspace/key-table.ts'
import { keyLabel, withKeys } from '../workspace/keys.ts'
import { SpotFold } from './spot-fold.tsx'
import type { SpotPort } from './spot-port.ts'
import { scopeOf } from './spot-scope.ts'
import type { Session } from './spot-sessions.tsx'
import { SpotSessions } from './spot-sessions.tsx'
import type { SpotState } from './spot-state.ts'
import type { SpotTalk } from './spot-talk.ts'

/** What was asked last, and all of the talk behind it: its steps, and what was said before. */
export interface Talked {
  readonly asked: string
  readonly whole: boolean
  readonly turn: () => void
}

/** All of the talk, its steps and what was said before; and back to the answer alone. */
const Whole = ({ whole, turn }: Talked) => (
  <IconButton
    icon="chat"
    size="sm"
    label="Whole Session"
    aria-pressed={whole}
    title={whole ? 'Show the answer alone' : 'Show the whole session'}
    onClick={turn}
  />
)

export function SpotHead(props: {
  readonly state: SpotState
  readonly talk: SpotTalk
  readonly port: SpotPort
  readonly busy: boolean
  /** Something was asked in it; null, the line says what a question would be of. */
  readonly talked: Talked | null
  readonly sessions: readonly Session[]
  readonly others: ReactNode
  readonly ask: MenuAsk | null
}) {
  const { state, talk, port, busy, talked, sessions, others, ask } = props
  const { look, desk } = state
  if (look === null || desk === null) return null
  const { app } = look.spot
  const { says, chosen } = scopeOf(look)
  return (
    <div className="lx-spot-head">
      <SpotSessions
        all={sessions}
        pick={talk.pick}
        port={port}
        mark={busy ? 'spinner' : null}
        title={talked?.asked ?? app.name}
        ask={ask}
      />
      {talked === null ? (
        <span className="lx-spot-note" data-chosen={chosen || undefined} title={says}>
          {says}
        </span>
      ) : null}
      <span className="lx-spot-gap" />
      {others}
      {talked === null ? null : <Whole {...talked} />}
      {talked !== null ? (
        <IconButton
          icon="plus"
          size="sm"
          label="New Session"
          title={`New Session ${keyLabel('cmd+n', onMac())}`}
          onClick={talk.anew}
        />
      ) : null}
      <IconButton
        icon="fill"
        size="sm"
        label="Open in Localix Code"
        title={withKeys('Open in Localix Code', 'open-code')}
        onClick={talk.goesHome}
      />
      <SpotFold talk={talk} />
    </div>
  )
}
