/**
 * The one line under the field of the window over other apps: what matters now and nothing else.
 * What can be done here and in which project, while nothing is asked; what to do with an answer; Stop,
 * while one is read as it comes. While the person writes the composer's own tools stand in the
 * same place (`slots.tsx` `Small`), so the window keeps its height.
 */
import type { ReactNode } from 'react'
import { useMemo } from 'react'

import { Button, IconButton } from '../controls/button.tsx'
import { Menu } from '../controls/menu.tsx'
import { Icon } from '../icons/icon.tsx'
import { onMac } from '../workspace/key-table.ts'
import { keyLabel } from '../workspace/keys.ts'
import type { DeedId } from './deeds.ts'
import { DEEDS } from './deeds.ts'
import type { Offers } from './offers.ts'
import { offersOf } from './offers.ts'
import type { Look } from './spot-port.ts'
import type { SpotState } from './spot-state.ts'
import type { SpotTalk } from './spot-talk.ts'

const NO_OFFERS: Offers = { atHand: [], all: [] }

export const useOffers = (look: Look | null): Offers =>
  useMemo(() => (look === null ? NO_OFFERS : offersOf(look.spot)), [look])

/** The menu's last row: the session's model, which its own buttons would else hide. */
const MODEL = { id: ':model', label: 'Model…' }

/** The first row once there is a talk: it goes on as a chat in the project. */
const CHAT = { id: ':chat', label: 'Open in Localix Code' }

/** All that is not at hand, the way to a chat, and the model. */
function More(props: {
  readonly deeds: readonly DeedId[]
  readonly press: (id: DeedId) => void
  /** Null: nothing was asked yet. */
  readonly chat: (() => void) | null
  readonly model: () => void
  readonly restore: () => void
}) {
  const { deeds, press, chat, model, restore } = props
  const own = new Map([
    ...(chat === null ? [] : [[CHAT.id, chat] as const]),
    [MODEL.id, model] as const,
  ])
  return (
    <Menu
      label="More to Do Here"
      filter="Find"
      restore={restore}
      entries={[
        ...(chat === null ? [] : [CHAT]),
        ...deeds.map((id) => ({ id, label: DEEDS[id].label })),
        MODEL,
      ]}
      pick={({ id }) => (own.get(id) ?? (() => press(id as DeedId)))()}
      trigger={(trigger) => <IconButton {...trigger} icon="dots" size="sm" label="More" />}
    />
  )
}

function Row({ children, name }: { readonly children: ReactNode; readonly name: string }) {
  return (
    <div className="lx-composer-foot lx-spot-foot" role="group" aria-label={name}>
      {children}
    </div>
  )
}

const AtWork = ({ stop }: { readonly stop: () => void }) => (
  <Row name="The agent is at work">
    <span className="lx-spot-gap" />
    <IconButton icon="stop" size="sm" label="Stop" onClick={stop} />
  </Row>
)

/** The buttons at hand, the first one Return's, and the rest in a menu. */
function Fresh(props: {
  readonly offers: Offers
  readonly press: (id: DeedId) => void
  readonly chat: (() => void) | null
  readonly model: () => void
  readonly restore: () => void
  readonly project: ReactNode
}) {
  const { offers, press, chat, model, restore, project } = props
  const mac = onMac()
  return (
    <Row name="What to do here">
      {offers.atHand.map((id, at) => (
        <Button
          key={id}
          small
          title={keyLabel(`cmd+${at + 1}`, mac)}
          hint={at === 0 ? '⏎' : undefined}
          onClick={() => press(id)}
        >
          {DEEDS[id].label}
        </Button>
      ))}
      <More
        deeds={offers.all.filter((id) => !offers.atHand.includes(id))}
        press={press}
        chat={chat}
        model={model}
        restore={restore}
      />
      <span className="lx-spot-gap" />
      {project}
    </Row>
  )
}

/** What the answer came to, where it is no text to read: nothing wrong, copied, an idea kept. */
function Note(props: {
  readonly state: SpotState
  readonly answer: Answered
  readonly undo: () => void
}) {
  const { state, answer, undo } = props
  const says = state.note ?? answer.ended
  if (says !== null)
    return (
      <span className="lx-spot-note" role="status" title={says}>
        {says}
      </span>
    )
  if (state.kept !== null)
    return (
      <>
        <span className="lx-spot-note" role="status" title={state.kept.title}>
          Idea saved
        </span>
        <Button small onClick={undo}>
          Undo
        </Button>
      </>
    )
  if (!answer.clean) return null
  return (
    <>
      <Icon name="check" className="lx-spot-check" />
      <span className="lx-spot-note" role="status">
        No mistakes found
      </span>
    </>
  )
}

/** What the window's answer is, as far as its line needs. */
export interface Answered {
  readonly busy: boolean
  /** What Copy takes; null, there is nothing. */
  readonly copies: string | null
  /** Puts the text in; null, there is none to put in, or a row of several is pressed. */
  readonly put: (() => void) | null
  /** The text had no mistakes. */
  readonly clean: boolean
  /** Why it ended before it was done; null, it did not. */
  readonly ended: string | null
}

export function SpotFoot(props: {
  readonly state: SpotState
  readonly talk: SpotTalk
  readonly offers: Offers
  readonly answer: Answered
  /** Something was asked in this talk. */
  readonly begun: boolean
  /** A question stands in the field's place, and the window's first line has Stop. */
  readonly asks: boolean
  /** The project a new session is of, and the way to another. */
  readonly project: (restore: () => void) => ReactNode
  readonly stop: () => void
  readonly model: () => void
  /** The keys go back to the field. */
  readonly restore: () => void
}) {
  const { state, talk, offers, answer, begun, asks, project, stop, model, restore } = props
  const chat = begun ? talk.chat : null
  const { copies, put } = answer
  if (asks) return null
  if (answer.busy) return <AtWork stop={stop} />
  if (state.asked === null)
    return (
      <Fresh
        offers={offers}
        press={talk.press}
        chat={chat}
        model={model}
        restore={restore}
        project={project(restore)}
      />
    )
  return (
    <Row name="What to do next">
      <More deeds={offers.all} press={talk.press} chat={chat} model={model} restore={restore} />
      <Note state={state} answer={answer} undo={talk.undo} />
      <span className="lx-spot-gap" />
      {copies === null ? null : (
        <IconButton
          icon="copy"
          size="sm"
          label="Copy"
          onClick={() => void navigator.clipboard.writeText(copies)}
        />
      )}
      {put === null ? null : (
        <Button small look="ink" hint="⏎" onClick={put}>
          Insert
        </Button>
      )}
    </Row>
  )
}
