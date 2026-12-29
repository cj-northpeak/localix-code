/**
 * The chats, as the window over other apps has them, and the way from one to another. In front stands the
 * app under the window, with how its chat stands, and behind it, peeking out, the apps others are in now;
 * then, where there is something to say of it, what the chat is called, and an arrow down: a press lists
 * Localix Code's chats, the last one first, each by its title, its project and when something was said in
 * it. One that is picked goes on there and then. With one alone there is nothing to press.
 */
import type { TurnState, ViewState } from '@localix-code/contracts'
import type { CSSProperties, ReactNode } from 'react'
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

/** One of them. */
export interface Session {
  readonly id: string
  /** The app it is in, where it is in one now. */
  readonly at: { readonly app: Spot['app']; readonly desk: number } | null
  /** What it is called; empty, nothing was said yet. */
  readonly title: string
  /** Its project, where it is another one than the window's; null, the same. */
  readonly project: string | null
  /** When something was last said in it; null, it is the window's own. */
  readonly last: number | null
  readonly mark: Mark | null
}

/** So many are told apart in a menu; the rest are found in Localix Code. */
const LISTED_MOST = 40

const MARKS: { readonly [S in TurnState]: Mark | null } = {
  idle: null,
  running: 'spinner',
  waiting: 'warn',
}

/** All there are, the window's own first, then as Localix Code lists them. */
export function useSessions(state: SpotState, talk: SpotTalk, view: ViewState): readonly Session[] {
  return useMemo(() => {
    const { session: own, look, desk, now, works } = state
    if (look === null || desk === null) return []
    const doneIn = (id: string): boolean =>
      works.some(({ session, ended, seen }) => session === id && ended && !seen)
    const mine = Object.values(view.open).find(({ id }) => id === own)
    const named = view.sessions.find(({ id }) => id === own)?.title ?? ''
    const first: Session = {
      id: own ?? '',
      at: { app: look.spot.app, desk },
      title: named || titleOf(mine),
      project: null,
      last: null,
      mark: null,
    }
    const others = view.sessions
      .filter(({ id, title }) => id !== own && title !== '')
      .toSorted((a, b) => b.orderAt - a.orderAt)
      .slice(0, LISTED_MOST)
      .map(({ id, title, cwd, updatedAt, turn }): Session => ({
        id,
        at: talk.places.under(id).at(-1) ?? null,
        title,
        project: cwd === now?.folder ? null : basename(cwd),
        last: updatedAt,
        mark: doneIn(id) ? 'check' : MARKS[turn],
      }))
    return [first, ...others]
  }, [state, talk, view.open, view.sessions])
}

/** More than two behind say no more than two do. */
const BEHIND_MOST = 2

interface StackProps {
  readonly all: readonly Session[]
  readonly port: SpotPort
  readonly mark?: Mark | null
}

function SessionStack({ all, port, mark = null }: StackProps) {
  const [front, ...others] = all
  const behind = others.flatMap(({ id, at }) => (at === null ? [] : [{ id, ...at }]))
  const seen = behind.slice(0, BEHIND_MOST)
  if (front === undefined || front.at === null) return null
  return (
    <span className="lx-app-stack" data-behind={seen.length || undefined}>
      {/* Drawn from the back, the front one last. */}
      {seen.toReversed().map(({ id, app, desk }, at) => (
        <span key={id} style={{ '--lx-at': seen.length - at } as CSSProperties}>
          <AppIcon app={app} desk={desk} port={port} />
        </span>
      ))}
      <AppIcon {...front.at} port={port} mark={mark} />
    </span>
  )
}

/** How one stands in the list: by its app's picture, or as Localix Code's list has a chat. */
const leadOf = ({ at, mark }: Session, port: SpotPort): ReactNode =>
  at === null ? (
    <span className="lx-app-icon" aria-hidden="true">
      {mark === 'spinner' ? <span className="lx-spinner" /> : <Icon name={mark ?? 'chat'} />}
    </span>
  ) : (
    <AppIcon {...at} port={port} mark={mark} />
  )

interface SwitchProps extends StackProps {
  readonly pick: (session: string) => void
  /** What the window's session is about; none, the line it stands in says something else. */
  readonly title?: string | undefined
  /** The list is asked for by the keys. */
  readonly ask?: MenuAsk | null
}

/** Where one was, and when. */
const detailOf = ({ project, last }: Session, now: number): string =>
  [project, last === null ? null : timeLabel(last, now)].filter((each) => each !== null).join(' · ')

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
      filter="Find a session"
      restore={() => host.signal({ type: 'focus' })}
      openAsk={ask}
      entries={all.map((session, at) => ({
        id: session.id,
        label: session.title === '' ? 'New Session' : session.title,
        lead: leadOf(session, port),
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
