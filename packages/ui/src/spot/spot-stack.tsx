/**
 * The stack in the corner of the screen: the talks of the other apps, one for each. Small, it is a row
 * of the apps' pictures, each with how its talk stands; unfolded, a line for each with what its agent
 * is at and the way to stop it or put it away. Which of the two is the person's choice, and kept. A
 * press brings that app in front with its talk. A question unfolds by itself over the rest, to be
 * answered from any app, folds back where it can wait, and unfolds again by a press. The stack takes no key.
 */
import type { SessionView, ViewState } from '@localix-code/contracts'
import { useState, useSyncExternalStore } from 'react'

import { Button, IconButton } from '../controls/button.tsx'
import { Asks } from '../dock/asks.tsx'
import { useHost } from '../host.tsx'
import { keptSetting } from '../lib/preferences.ts'
import { stopWords } from '../lib/session-facts.ts'
import type { Mark } from './app-icon.tsx'
import { AppIcon } from './app-icon.tsx'
import type { HandsAsk } from './hands-ask.ts'
import { useHandsAsks } from './hands-ask.ts'
import { HandsAsked } from './hands-asked.tsx'
import { turnedOf } from './result.ts'
import type { SpotPort } from './spot-port.ts'
import type { Work } from './spot-state.ts'
import type { SpotTalk } from './spot-talk.ts'

const UNFOLDED = 'lines'
const unfolded = keptSetting<boolean>(
  'lx-spot-stack',
  (raw) => raw === UNFOLDED,
  (is) => (is ? UNFOLDED : 'icons'),
)

/** Whether the stack is lines and not pictures. */
export const useUnfolded = (): boolean => useSyncExternalStore(unfolded.watch, unfolded.read)

/** One of the stack, with what its line needs of its session. */
export interface Stood {
  readonly work: Work
  readonly session: SessionView | undefined
  readonly hands: HandsAsk | null
  readonly mark: Mark | null
  readonly says: string
}

/** How a talk stands: a question first, since the agent waits for it. */
function stoodOf(work: Work, session: SessionView | undefined, hands: HandsAsk | null): Stood {
  const all = { work, session, hands }
  if (hands !== null || (session?.asks.length ?? 0) > 0)
    return { ...all, mark: 'warn', says: 'Asks you' }
  if (work.ended) {
    const says = stopWords(session?.turn.stopReason ?? null) ?? 'Done'
    return { ...all, mark: work.seen ? null : 'check', says }
  }
  const does = session === undefined ? null : turnedOf(session, null, '').does
  return { ...all, mark: 'spinner', says: does ?? 'Working' }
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

/** The rest of the stack, in the form the person has it, and the button to the other form. */
export function SpotStack({
  all,
  lines,
  ...props
}: RestProps & { readonly all: readonly Stood[]; readonly lines: boolean }) {
  return (
    <div
      className="lx-spot-stack"
      data-lines={lines || undefined}
      role="group"
      aria-label="Sessions in other apps"
    >
      {lines ? (
        <div className="lx-spot-works">
          {all.map((stood) => (
            <StackLine key={stood.work.session} stood={stood} {...props} />
          ))}
        </div>
      ) : (
        all.map((stood) => (
          <button
            key={stood.work.session}
            type="button"
            className="lx-spot-small"
            aria-label={`${stood.work.app.name}: ${stood.says}`}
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
        ))
      )}
      <IconButton
        icon={lines ? 'chevron-right' : 'chevron-left'}
        size="sm"
        label={lines ? 'Fold' : 'Unfold'}
        onClick={() => unfolded.write(!lines)}
      />
    </div>
  )
}

/** A question from another app: a press or a permission is answered here; one that is to be written
 *  to is answered in its own window, which has the keys. */
export function StackAsk({
  stood,
  fold,
  talk,
  port,
}: StackProps & { readonly stood: Stood; readonly fold: () => void }) {
  const { work, session, hands } = stood
  const [ask] = session?.asks ?? []
  const open = () => talk.bring(work)
  return (
    <section className="lx-spot-ask lx-arrive" aria-label={`${work.app.name} asks you`}>
      <div className="lx-spot-work">
        <button type="button" className="lx-spot-work-open" onClick={open}>
          <Name stood={stood} port={port} />
        </button>
        <IconButton icon="chevron-right" size="sm" label="Fold" onClick={fold} />
      </div>
      {hands !== null ? (
        <HandsAsked ask={hands} />
      ) : session !== undefined && ask !== undefined && 'options' in ask ? (
        <Asks session={session} />
      ) : (
        <div className="lx-hands-asked">
          <span className="lx-spot-words">
            {ask !== undefined && 'message' in ask ? ask.message : 'A question'}
          </span>
          <Button small look="ink" onClick={open}>
            Answer
          </Button>
        </div>
      )}
    </section>
  )
}
