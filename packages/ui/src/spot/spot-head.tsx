/**
 * The first line of the window over other apps: the app it is of and what of it a message takes
 * (`spot-scope.ts`), as a line chosen there; then the stack's other apps, a new session, and the way
 * out. An agent at work is not stopped by that: the window folds into the stack.
 */
import type { ReactNode } from 'react'

import { IconButton } from '../controls/button.tsx'
import { onMac } from '../workspace/key-table.ts'
import { keyLabel } from '../workspace/keys.ts'
import { AppIcon } from './app-icon.tsx'
import type { SpotPort } from './spot-port.ts'
import { scopeOf } from './spot-scope.ts'
import type { SpotState } from './spot-state.ts'
import type { SpotTalk } from './spot-talk.ts'

export function SpotHead(props: {
  readonly state: SpotState
  readonly talk: SpotTalk
  readonly port: SpotPort
  readonly busy: boolean
  /** Something was asked in it: a new session is another one. */
  readonly begun: boolean
  readonly others: ReactNode
}) {
  const { state, talk, port, busy, begun, others } = props
  const { look, desk } = state
  if (look === null || desk === null) return null
  const { app } = look.spot
  const { says, chosen } = scopeOf(look)
  return (
    <div className="lx-spot-head">
      <AppIcon app={app} desk={desk} port={port} />
      <span className="lx-spot-app">{app.name}</span>
      <span className="lx-spot-note" data-chosen={chosen || undefined} title={says}>
        {says}
      </span>
      <span className="lx-spot-gap" />
      {others}
      {begun && !busy ? (
        <IconButton
          icon="plus"
          size="sm"
          label="New Session"
          title={`New Session ${keyLabel('cmd+n', onMac())}`}
          onClick={talk.anew}
        />
      ) : null}
      <IconButton
        icon={busy ? 'chevron-down' : 'cross'}
        size="sm"
        label={busy ? 'Fold' : 'Close'}
        onClick={talk.leave}
      />
    </div>
  )
}
