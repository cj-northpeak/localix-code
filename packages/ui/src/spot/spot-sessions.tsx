/**
 * The sessions of the window over other apps as one small stack: the app under the window in front, with
 * how its session stands, and behind it, peeking out, the apps the sessions before were in last. A
 * press lists them all, the last one first, each by that app's picture and what was asked in it last;
 * one that is picked goes on there and then.
 */
import type { ViewState } from '@localix-code/contracts'
import type { CSSProperties } from 'react'
import { useMemo } from 'react'

import { Menu } from '../controls/menu.tsx'
import { useHost } from '../host.tsx'
import { basename } from '../lib/paths.ts'
import type { Mark } from './app-icon.tsx'
import { AppIcon } from './app-icon.tsx'
import { askedIn } from './spot-face.ts'
import type { Hold } from './spot-holds.ts'
import type { SpotPort } from './spot-port.ts'
import { shownSession } from './spot-shown.ts'
import type { SpotState } from './spot-state.ts'
import type { SpotTalk } from './spot-talk.ts'

/** One of them, by the app it was in last. */
export interface Session extends Hold {
  readonly id: string
  /** What was asked in it last; empty, nothing yet. */
  readonly asked: string
  /** Its project, where it is another one than the window's; null, the same. */
  readonly project: string | null
  readonly mark: Mark | null
}

/** All there are, the window's own first. */
export function useSessions(state: SpotState, talk: SpotTalk, view: ViewState): readonly Session[] {
  return useMemo(() => {
    const { session: own, look, desk, now, works } = state
    if (look === null || desk === null) return []
    const askedOf = (id: string): string => {
      const session = Object.values(view.open).find((each) => each.id === id)
      return session === undefined ? '' : askedIn(shownSession(session).items)
    }
    const markOf = (id: string): Mark | null => {
      const work = works.find(({ session }) => session === id)
      if (work === undefined || (work.ended && work.seen)) return null
      return work.ended ? 'check' : 'spinner'
    }
    const { app } = look.spot
    const first = { id: own ?? '', app, desk, asked: askedOf(own ?? ''), project: null, mark: null }
    const before = talk.history.all().flatMap(({ session, look: last, of }): Session[] => {
      if (session === own) return []
      const at = talk.places.under(session).at(-1) ?? { app: last.spot.app, desk }
      const project = of.folder === now?.folder ? null : basename(of.folder)
      return [{ ...at, id: session, asked: askedOf(session), project, mark: markOf(session) }]
    })
    return [first, ...before]
  }, [state, talk, view.open])
}

/** More than two behind say no more than two do. */
const BEHIND_MOST = 2

interface StackProps {
  readonly all: readonly Session[]
  readonly port: SpotPort
  readonly mark?: Mark | null
}

export function SessionStack({ all, port, mark = null }: StackProps) {
  const [front, ...before] = all
  const behind = before.slice(0, BEHIND_MOST)
  if (front === undefined) return null
  return (
    <span className="lx-app-stack" data-behind={behind.length || undefined}>
      {/* Drawn from the back, the front one last. */}
      {behind.toReversed().map(({ id, app, desk }, at) => (
        <span key={id} style={{ '--lx-at': behind.length - at } as CSSProperties}>
          <AppIcon app={app} desk={desk} port={port} />
        </span>
      ))}
      <AppIcon app={front.app} desk={front.desk} port={port} mark={mark} />
    </span>
  )
}

/** The same, and the way back to any of them; with one alone there is nothing to press. */
export function SpotSessions(props: StackProps & { readonly pick: (session: string) => void }) {
  const { all, port, pick } = props
  const host = useHost()
  if (all.length < 2) return <SessionStack {...props} />
  return (
    <Menu
      label="Sessions"
      className="lx-spot-sessions"
      filter="Find a session"
      restore={() => host.signal({ type: 'focus' })}
      entries={all.map(({ id, app, desk, asked, project, mark }, at) => ({
        id,
        label: asked === '' ? 'New Session' : asked,
        lead: <AppIcon app={app} desk={desk} port={port} mark={mark} />,
        checked: at === 0,
        ...(project === null ? {} : { detail: project }),
      }))}
      pick={({ id }) => pick(id)}
      trigger={(trigger) => (
        <button
          {...trigger}
          type="button"
          className="lx-app-stack-open"
          aria-label={`Sessions: ${all.length}`}
          title="Sessions"
        >
          <SessionStack {...props} />
        </button>
      )}
    />
  )
}
