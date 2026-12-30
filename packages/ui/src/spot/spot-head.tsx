/**
 * The first line of the window over other apps, where there is something to say in it: what the person
 * has chosen in the app (`spot-scope.ts`), as a line chosen in a file is, or what they asked, whose
 * press lists the sessions; then what goes on in others, a new one, Localix Code's window with it, and Fold.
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

export function SpotHead(props: {
  readonly state: SpotState
  readonly talk: SpotTalk
  readonly port: SpotPort
  readonly busy: boolean
  /** What was asked in it last; null, nothing yet, and the line says what a question would be of. */
  readonly asked: string | null
  readonly sessions: readonly Session[]
  readonly others: ReactNode
  readonly ask: MenuAsk | null
}) {
  const { state, talk, port, busy, asked, sessions, others, ask } = props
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
        title={asked ?? app.name}
        ask={ask}
      />
      {asked === null ? (
        <span className="lx-spot-note" data-chosen={chosen || undefined} title={says}>
          {says}
        </span>
      ) : null}
      <span className="lx-spot-gap" />
      {others}
      {asked !== null ? (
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
