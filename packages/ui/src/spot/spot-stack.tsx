/**
 * The window folded into the corner of the screen, and the talks that go on in it.
 * It is always there and small: its own button, and before it the pictures of the apps something goes on
 * in, each with how its talk stands. The pointer that rests on it unfolds the window (`spot-coming.ts`). For a moment
 * as a talk ends they are a line each, with what was said and the way to put it away. A press brings that app
 * in front with its talk. A question unfolds by itself over the rest, to be answered from any app,
 * folds back where it can wait, and unfolds again by a press. None of it takes a key.
 */
import type { SessionView, ViewState } from '@localix-code/contracts'
import { useState } from 'react'

import { Button, IconButton } from '../controls/button.tsx'
import { Asks } from '../dock/asks.tsx'
import { useHost } from '../host.tsx'
import { stopWords } from '../lib/session-facts.ts'
import { AskAloud } from '../voice/ask-aloud.tsx'
import { useVoiceAnswer, yesOrNo } from '../voice/voice-answer.ts'
import { withKeys } from '../workspace/keys.ts'
import type { Mark } from './app-icon.tsx'
import { AppIcon } from './app-icon.tsx'
import type { HandsAsk } from './hands-ask.ts'
import { useHandsAsks } from './hands-ask.ts'
import { HandsAsked } from './hands-asked.tsx'
import { saysOf } from './spot-face.ts'
import type { SpotPort } from './spot-port.ts'
import { shownSession } from './spot-shown.ts'
import type { Work } from './spot-state.ts'
import type { SpotTalk } from './spot-talk.ts'

/** One of the stack, with what its line needs of its session. */
export interface Stood {
  readonly work: Work
  readonly session: SessionView | undefined
  readonly hands: HandsAsk | null
  readonly mark: Mark | null
  /** How it stands, in a word or two. */
  readonly is: string
  /** What its agent said last; until it does, how it stands. */
  readonly says: string
}

/** How a talk stands: a question first, since the agent waits for it. */
function stoodOf(work: Work, session: SessionView | undefined, hands: HandsAsk | null): Stood {
  const all = { work, session, hands }
  if (hands !== null || (session?.asks.length ?? 0) > 0)
    return { ...all, mark: 'warn', is: 'Asks you', says: 'Asks you' }
  const last = session === undefined ? null : saysOf(shownSession(session).items)
  if (work.ended) {
    const is = stopWords(session?.turn.stopReason ?? null) ?? 'Done'
    return {
      ...all,
      mark: work.seen ? null : 'check',
      is,
      says: is === 'Done' ? (last ?? is) : is,
    }
  }
  return { ...all, mark: 'spinner', is: 'Working', says: last ?? 'Working' }
}

/** The question itself: the next one is another, though it says the same. */
const askOf = ({ session, hands }: Stood): unknown => hands ?? session?.asks[0]?.id ?? null

/** The stack as it is drawn: the question that stands unfolded, and the rest. */
export function useStack(works: readonly Work[], view: ViewState) {
  const hands = useHandsAsks()
  const [folded, setFolded] = useState<readonly unknown[]>([])
  const [picked, setPicked] = useState<unknown>(null)
  const all = works.map((work) =>
    stoodOf(work, view.open[work.session], hands.get(work.session) ?? null),
  )
  const standing = all.filter((each) => each.mark === 'warn' && !folded.includes(askOf(each)))
  const asks = standing.find((each) => askOf(each) === picked) ?? standing[0]
  return {
    asks,
    rest: all.filter((each) => each !== asks),
    fold: () => {
      if (asks !== undefined) setFolded([...folded, askOf(asks)])
    },
    unfold: (stood: Stood) => {
      setFolded(folded.filter((each) => each !== askOf(stood)))
      setPicked(askOf(stood))
    },
  }
}

interface StackProps {
  readonly talk: SpotTalk
  readonly port: SpotPort
}

interface RestProps extends StackProps {
  /** Shows a question that was folded. */
  readonly unfold: (stood: Stood) => void
}

/** A press on one of the stack: its question, to be answered from here, else its app with its talk. */
const opens =
  ({ talk, unfold }: RestProps, stood: Stood) =>
  (): void =>
    stood.mark === 'warn' ? unfold(stood) : talk.bring(stood.work)

function Name({ stood, port }: { readonly stood: Stood; readonly port: SpotPort }) {
  const { work, says, mark } = stood
  return (
    <>
      <AppIcon app={work.app} desk={work.desk} port={port} mark={mark} />
      <span className="lx-spot-app">{work.app.name}</span>
      <span className="lx-spot-note" title={says}>
        {says}
      </span>
    </>
  )
}

function StackLine({ stood, ...props }: RestProps & { readonly stood: Stood }) {
  const host = useHost()
  const { talk, port } = props
  const { work } = stood
  const end = () => {
    if (!work.ended) host.post({ type: 'cancel', session: work.session })
    talk.dismiss(work)
  }
  return (
    <div className="lx-spot-work">
      <button type="button" className="lx-spot-work-open" onClick={opens(props, stood)}>
        <Name stood={stood} port={port} />
      </button>
      <IconButton
        icon={work.ended ? 'cross' : 'stop'}
        size="sm"
        label={`${work.ended ? 'Close' : 'Stop'} ${work.app.name}`}
        onClick={end}
      />
    </div>
  )
}

/** The rest of the stack: the apps' pictures, or a line for each. */
export function SpotStack({
  all,
  lines,
  ...props
}: RestProps & { readonly all: readonly Stood[]; readonly lines: boolean }) {
  if (all.length === 0) return null
  return (
    <div
      className="lx-spot-stack"
      data-lines={lines || undefined}
      role="group"
      aria-label="Sessions in other apps"
    >
      {all.map((stood) =>
        lines ? (
          <StackLine key={stood.work.session} stood={stood} {...props} />
        ) : (
          <button
            key={stood.work.session}
            type="button"
            className="lx-spot-small"
            aria-label={`${stood.work.app.name}: ${stood.is}`}
            title={`${stood.work.app.name}: ${stood.says}`}
            onClick={opens(props, stood)}
          >
            <AppIcon
              app={stood.work.app}
              desk={stood.work.desk}
              port={props.port}
              mark={stood.mark}
            />
          </button>
        ),
      )}
    </div>
  )
}

/** The window folded into its corner: what goes on in other apps, and the button that opens it over
 *  the app in front, always the last one in the corner. `lines`: one of them has just ended. */
export function SpotFolded(
  props: RestProps & { readonly all: readonly Stood[]; readonly lines: boolean },
) {
  const { all, lines, port } = props
  return (
    <div className="lx-spot-folded" data-lines={(lines && all.length > 0) || undefined}>
      <SpotStack {...props} />
      <IconButton
        icon="wing"
        label="Open Wing"
        title={withKeys('Open Wing', 'open-wing')}
        onClick={() => port.open(null, true)}
      />
    </div>
  )
}

/** One that is to be written to: the way to its own window. */
function Elsewhere(props: {
  readonly says: string
  readonly open: () => void
  readonly fold: () => void
}) {
  const { says, open, fold } = props
  useVoiceAnswer(yesOrNo(open, fold))
  return (
    <div className="lx-hands-asked">
      <span className="lx-spot-words">{says === '' ? 'A question' : says}</span>
      <Button small look="ink" onClick={open}>
        Answer
      </Button>
    </div>
  )
}

/** A question from another app: a press or a permission is answered here; one that is to be written
 *  to is answered in its own window, which has the keys. */
export function StackAsk({
  stood,
  alone,
  fold,
  talk,
  port,
}: StackProps & {
  readonly stood: Stood
  /** No window is open under it. */
  readonly alone: boolean
  readonly fold: () => void
}) {
  const { work, session, hands } = stood
  const [ask] = session?.asks ?? []
  const open = () => talk.bring(work)
  const card =
    hands !== null ? (
      <HandsAsked ask={hands} />
    ) : session !== undefined && ask !== undefined && 'options' in ask ? (
      <Asks session={session} />
    ) : (
      <Elsewhere
        says={ask !== undefined && 'message' in ask ? ask.message : ''}
        open={open}
        fold={fold}
      />
    )
  return (
    <section className="lx-spot-ask lx-arrive" aria-label={`${work.app.name} asks you`}>
      <div className="lx-spot-work">
        <button type="button" className="lx-spot-work-open" onClick={open}>
          <Name stood={stood} port={port} />
        </button>
        <IconButton icon="minus" size="sm" label="Fold" onClick={fold} />
      </div>
      {/* An open window has the microphone for its own talk. */}
      {alone ? <AskAloud session={work.session}>{card}</AskAloud> : card}
    </section>
  )
}
