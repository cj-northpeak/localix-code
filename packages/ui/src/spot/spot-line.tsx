/**
 * The window's one line while its agent works or waits for a word: the app, what the agent is at in
 * its own words, the other apps' pictures, Stop and Fold, always at the same end. A press on the words
 * unfolds the talk, to read along or to say more.
 */
import type { ReactNode } from 'react'

import { IconButton } from '../controls/button.tsx'
import type { Mark } from './app-icon.tsx'
import { SpotFold } from './spot-fold.tsx'
import type { SpotPort } from './spot-port.ts'
import type { Session } from './spot-sessions.tsx'
import { SessionStack } from './spot-sessions.tsx'
import type { SpotTalk } from './spot-talk.ts'

export function SpotLine(props: {
  readonly sessions: readonly Session[]
  readonly port: SpotPort
  readonly mark: Mark
  readonly says: string
  readonly others: ReactNode
  readonly talk: SpotTalk
  readonly unfold: () => void
  readonly stop: () => void
}) {
  const { sessions, port, mark, says, others, talk, unfold, stop } = props
  return (
    <div className="lx-spot-line" role="group" aria-label="The agent is at work">
      <button
        type="button"
        className="lx-spot-line-open"
        aria-expanded={false}
        title="Show the session"
        onClick={unfold}
      >
        <SessionStack all={sessions} port={port} mark={mark} />
        <span className="lx-spot-says" role="status">
          {says}
        </span>
      </button>
      {others}
      <IconButton icon="stop" size="sm" label="Stop" onClick={stop} />
      <SpotFold talk={talk} />
    </div>
  )
}
