/**
 * The sessions of the window over other apps and the way from one to another. In front stands the app under
 * the window, with how its session stands, and behind it, peeking out, the apps the sessions before were
 * in last; then, where there is something to say of it, what the session is about, and an arrow down: a
 * press lists them all, the last one first, each by its app's picture, what was asked in it last and
 * when. One that is picked goes on there and then. With one alone there is nothing to press.
 */
import type { ViewState } from '@localix-code/contracts'
import type { CSSProperties } from 'react'
import { useMemo } from 'react'

import type { MenuAsk } from '../controls/menu.tsx'
import { Menu } from '../controls/menu.tsx'
import { useHost } from '../host.tsx'
import { Icon } from '../icons/icon.tsx'
import { basename } from '../lib/paths.ts'
import { timeLabel } from '../lib/time.ts'
import { keyLabel } from '../workspace/keys.ts'
import { onMac } from '../workspace/key-table.ts'
import type { Mark } from './app-icon.tsx'
import { AppIcon } from './app-icon.tsx'
import type { SpotPort } from './spot-port.ts'
import { titleOf } from './spot-shown.ts'
import type { SpotState } from './spot-state.ts'
import type { SpotTalk } from './spot-talk.ts'
import type { Spot } from './spot.ts'

/** The keys that list them, as they search the sessions of Localix Code. */
export const SESSIONS_KEYS = 'cmd+shift+a'

/** One of them, by the app it was in last. */
export interface Session {
  readonly id: string
  readonly app: Spot['app']
  /** The hold on that app's window; null, there is none now. */
  readonly desk: number | null
  /** What was asked in it last; empty, nothing yet. */
  readonly asked: string
  /** Its project, where it is another one than the window's; null, the same. */
  readonly project: string | null
  /** When it was left; null, it is the window's own. */
  readonly left: number | null
  readonly mark: Mark | null
}

/** All there are, the window's own first. */
export function useSessions(state: SpotState, talk: SpotTalk, view: ViewState): readonly Session[] {
  return useMemo(() => {
    const { session: own, look, desk, now, works } = state
    if (look === null || desk === null) return []
    const askedOf = (id: string): string =>
      titleOf(Object.values(view.open).find((each) => each.id === id))
    const markOf = (id: string): Mark | null => {
      const work = works.find(({ session }) => session === id)
      if (work === undefined || (work.ended && work.seen)) return null
      return work.ended ? 'check' : 'spinner'
    }
    const { app } = look.spot
    const first: Session = {
      id: own ?? '',
      app,
      desk,
      asked: askedOf(own ?? ''),
      project: null,
      left: null,
      mark: null,
    }
    const before = talk.history.all().flatMap((kept): Session[] => {
      const { session, title, of, left } = kept
      const asked = askedOf(session) || title
      if (session === own || asked === '') return []
      const at = talk.places.under(session).at(-1) ?? { app: kept.app, desk: null }
      const project = of.folder === now?.folder ? null : basename(of.folder)
      return [
        { id: session, app: at.app, desk: at.desk, asked, project, left, mark: markOf(session) },
      ]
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

function SessionStack({ all, port, mark = null }: StackProps) {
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

interface SwitchProps extends StackProps {
  readonly pick: (session: string) => void
  /** What the window's session is about; none, the line it stands in says something else. */
  readonly title?: string | undefined
  /** The list is asked for by the keys. */
  readonly ask?: MenuAsk | null
}

/** Where one was, and when. */
const detailOf = ({ project, left }: Session, now: number): string =>
  [project, left === null ? null : timeLabel(left, now)].filter((each) => each !== null).join(' · ')

export function SpotSessions(props: SwitchProps) {
  const { all, port, pick, mark = null, title, ask = null } = props
  const host = useHost()
  const now = Date.now()
  const words = title === undefined ? null : <span className="lx-spot-note">{title}</span>
  const stack = <SessionStack all={all} port={port} mark={mark} />
  if (all.length < 2)
    return (
      <span className="lx-spot-switch" title={title}>
        {stack}
        {words}
      </span>
    )
  return (
    <Menu
      label="Sessions"
      className="lx-spot-sessions"
      filter="Find a session"
      restore={() => host.signal({ type: 'focus' })}
      openAsk={ask}
      entries={all.map((session, at) => ({
        id: session.id,
        label: session.asked === '' ? 'New Session' : session.asked,
        lead: <AppIcon app={session.app} desk={session.desk} port={port} mark={session.mark} />,
        checked: at === 0,
        detail: detailOf(session, now),
      }))}
      pick={({ id }) => pick(id)}
      trigger={(trigger) => (
        <button
          {...trigger}
          type="button"
          className="lx-spot-switch"
          aria-label={`Sessions: ${all.length}`}
          title={`Sessions ${keyLabel(SESSIONS_KEYS, onMac())}`}
        >
          {stack}
          {words}
          <Icon name="chevron-down" size={12} />
        </button>
      )}
    />
  )
}
