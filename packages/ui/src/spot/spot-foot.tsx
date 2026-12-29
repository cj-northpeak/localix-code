/**
 * The one line under the field of the window over other apps: what matters now and nothing else.
 * What can be done here and in which project, while nothing is asked; what to do with an answer; Stop,
 * while one is read as it comes. While the person writes the composer's own tools stand in the
 * same place (`slots.tsx` `Small`), so the window keeps its height.
 */
import type { VoiceEnd } from '@localix-code/contracts'
import type { ReactNode } from 'react'
import { useMemo } from 'react'

import { Button, IconButton } from '../controls/button.tsx'
import { Menu } from '../controls/menu.tsx'
import { Icon } from '../icons/icon.tsx'
import { onMac } from '../workspace/key-table.ts'
import { keyLabel, keyWords } from '../workspace/keys.ts'
import type { Dictate } from '../voice/dictation.ts'
import { usePreferences } from '../lib/preferences.ts'
import { useVoice } from '../voice/voice-context.tsx'
import { VoiceButton } from '../voice/voice-button.tsx'
import { VoiceDone } from '../voice/voice-done.tsx'
import { wordsOf } from '../voice/voice-ends.ts'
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

/** How the person talks to it, and everywhere in Localix Code; there where a voice can be heard. */
const TALK = { id: ':talk', label: 'Talk by Voice' }

/** The last of all: the folded button goes too. */
const HIDE = { id: ':hide', label: 'Hide Wing' }

/** All that is not at hand, the way to a chat, and the model. */
function More(props: {
  readonly deeds: readonly DeedId[]
  readonly press: (id: DeedId) => void
  /** Null: nothing was asked yet. */
  readonly chat: (() => void) | null
  readonly model: () => void
  readonly hide: () => void
  readonly talkBy: () => void
  readonly restore: () => void
}) {
  const { deeds, press, chat, model, hide, talkBy, restore } = props
  const canSpeak = useVoice() !== null
  const byVoice = usePreferences().talksBy === 'voice'
  const own = new Map([
    ...(chat === null ? [] : [[CHAT.id, chat] as const]),
    [MODEL.id, model] as const,
    [TALK.id, talkBy] as const,
    [HIDE.id, hide] as const,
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
        ...(canSpeak ? [{ ...TALK, checked: byVoice }] : []),
        HIDE,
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

const AtWork = ({ stop, speak }: { readonly stop: () => void; readonly speak: ReactNode }) => (
  <Row name="The agent is at work">
    <span className="lx-spot-gap" />
    {speak}
    <IconButton icon="stop" label="Stop" onClick={stop} />
  </Row>
)

/** The microphone, where Send is once something is written: the last of the line. */
const Speak = ({ voice }: { readonly voice: Dictate }) =>
  voice.phase === 'idle' ? (
    <VoiceButton voice={voice} title={speakTitle(keyWords('open-wing'))} />
  ) : (
    <VoiceDone voice={voice} sent={0} />
  )

const speakTitle = (keys: string): string => (keys === '' ? 'Speak' : `Speak (or hold ${keys})`)

/** Why a voice ended by itself, and what lets the next one be heard; `short`, beside a field, that alone. */
function Fell(props: {
  readonly why: VoiceEnd
  readonly allow: () => void
  readonly short?: true
}) {
  const { why, allow, short } = props
  const [text, detail] = wordsOf(why)
  const mends = why === 'microphone-refused'
  return (
    <>
      {mends && short ? null : (
        <span className="lx-spot-note" role="status" title={detail}>
          {text}
        </span>
      )}
      {mends ? (
        <Button small title={detail} onClick={allow}>
          {short ? 'Allow Microphone…' : 'Allow…'}
        </Button>
      ) : null}
    </>
  )
}

/** The buttons at hand, the first one Return's, and the rest in a menu. */
function Fresh(props: {
  readonly offers: Offers
  readonly press: (id: DeedId) => void
  readonly chat: (() => void) | null
  readonly model: () => void
  readonly hide: () => void
  readonly talkBy: () => void
  readonly restore: () => void
  readonly project: ReactNode
  readonly speak: ReactNode
}) {
  const { offers, press, chat, model, hide, talkBy, restore, project, speak } = props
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
        hide={hide}
        talkBy={talkBy}
        restore={restore}
      />
      <span className="lx-spot-gap" />
      {project}
      {speak}
    </Row>
  )
}

/** What the answer came to, where it is no text to read: nothing wrong, an idea kept. What takes a
 *  sentence to say has a line of its own (`SpotSays`). */
function Note(props: {
  readonly state: SpotState
  readonly answer: Answered
  readonly undo: () => void
  readonly allow: () => void
}) {
  const { state, answer, undo, allow } = props
  if (state.fell !== null) return <Fell why={state.fell} allow={allow} short />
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

/** What became of the answer, under the field and as wide as the window: why its text is not in, or
 *  why it ended before it was done. In the buttons' row it would take the field's room. */
export function SpotSays({ says }: { readonly says: string }) {
  return (
    <p className="lx-spot-tells" role="status">
      {says}
    </p>
  )
}

/** What the window's answer is, as far as its line needs. */
export interface Answered {
  readonly busy: boolean
  /** What Copy takes; null, there is nothing. */
  readonly copies: string | null
  /** Puts the text in; null, there is none to put in. */
  readonly put: (() => void) | null
  /** The text had no mistakes. */
  readonly clean: boolean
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
  /** The field's microphone. */
  readonly voice: Dictate
  /** Has the system let the microphone be heard. */
  readonly allow: () => void
}) {
  const { state, talk, offers, answer, begun, asks, project, stop, model, restore, allow } = props
  const chat = begun ? talk.chat : null
  const { copies, put } = answer
  if (asks) return null
  const hasFallen = state.fell !== null
  const speak = <Speak voice={props.voice} />
  if (answer.busy) return <AtWork stop={stop} speak={speak} />
  if (state.asked === null && hasFallen)
    return (
      <Row name="Why the voice ended">
        <Fell why={state.fell} allow={allow} />
        <span className="lx-spot-gap" />
        {speak}
      </Row>
    )
  if (state.asked === null)
    return (
      <Fresh
        offers={offers}
        press={talk.press}
        chat={chat}
        model={model}
        hide={talk.hide}
        talkBy={talk.talkBy}
        restore={restore}
        project={project(restore)}
        speak={speak}
      />
    )
  return (
    <Row name="What to do next">
      {hasFallen ? null : (
        <More
          deeds={offers.all}
          press={talk.press}
          chat={chat}
          model={model}
          hide={talk.hide}
          talkBy={talk.talkBy}
          restore={restore}
        />
      )}
      <Note state={state} answer={answer} undo={talk.puts.undo} allow={allow} />
      <span className="lx-spot-gap" />
      {copies === null || hasFallen ? null : (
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
      {speak}
    </Row>
  )
}
