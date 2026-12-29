/**
 * The window over another app (docs/ui.md "Over other apps"), the whole page of a small window of
 * its own: what can be done where the person is, over the same composer a chat has, the app
 * attached to it as an open file is (`spot-open.tsx`); or why there is nothing to do there. Folded
 * (`spot-stack.tsx`) it is its button and what goes on in other apps. It is always in the same corner of the screen and grows up from its foot. The shell shows
 * the window at just the size it is drawn, so nothing here is laid out by the window's.
 */
import type { ViewState } from '@localix-code/contracts'
import type { MouseEvent } from 'react'
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react'

import { Button } from '../controls/button.tsx'
import { SpotFold } from './spot-fold.tsx'
import { SpotOpen } from './spot-open.tsx'
import type { SpotPort, SpotRefusal } from './spot-port.ts'
import type { SpotState } from './spot-state.ts'
import type { SpotTalk } from './spot-talk.ts'
import { atRest } from './spot-state.ts'
import { SpotFolded, SpotStack, StackAsk, useStack } from './spot-stack.tsx'

const REFUSED: { readonly [W in SpotRefusal]: string } = {
  reads: 'Localix Wing may not read other apps yet',
  closed: 'Localix Wing does not look into this app',
  silent: 'This app does not answer',
}

/** Tells the shell the size the window is drawn at, each time it changes: the shell shows it by that.
 *  Nothing while a text is put in, which it is out of sight for, and its size anew after. */
function useSize(port: SpotPort, state: SpotState) {
  const corner = state.stage === 'gone'
  const quiet = atRest(state.works).length === 0
  const none = corner && quiet && state.away
  const box = useRef<HTMLDivElement>(null)
  const { turn, stage, putting } = state
  useLayoutEffect(() => {
    const node = box.current
    if (node === null || none || putting) return undefined
    let told = ''
    const tell = () => {
      const { width, height } = node.getBoundingClientRect()
      const size = {
        width: Math.ceil(width),
        height: Math.ceil(height),
        keys: stage === 'open',
        corner,
        quiet,
      }
      const said = JSON.stringify(size)
      if (said === told || size.width === 0) return
      told = said
      port.size(size)
    }
    tell()
    const watch = new ResizeObserver(tell)
    watch.observe(node)
    return () => watch.disconnect()
  }, [port, turn, stage, corner, quiet, none, putting])
  return box
}

function Refused(props: {
  readonly why: SpotRefusal
  readonly port: SpotPort
  readonly talk: SpotTalk
}) {
  const { why, port, talk } = props
  const allow = () => {
    port.allow('reads')
    talk.leave()
  }
  return (
    <div className="lx-spot-refused lx-arrive">
      <span role="status">{REFUSED[why]}</span>
      {why === 'reads' ? (
        <Button small onClick={allow}>
          Allow…
        </Button>
      ) : null}
      <SpotFold talk={talk} />
    </div>
  )
}

/** A press keeps the keys in the field; a text is still selected by the pointer. */
const keepKeys = (event: MouseEvent) => {
  if (event.target instanceof Element && event.target.closest('button, [role="button"]'))
    event.preventDefault()
}

export function SpotWindow(props: {
  readonly talk: SpotTalk
  readonly port: SpotPort
  readonly view: ViewState
}) {
  const { talk, port, view } = props
  const state = useSyncExternalStore(talk.subscribe, talk.state)
  const box = useSize(port, state)
  const gone = state.stage === 'gone'
  const works = gone ? atRest(state.works) : state.works
  const { asks, rest, fold, unfold } = useStack(works, view)
  if (gone && works.length === 0 && state.away) return null
  const stack = { all: rest, talk, port, unfold }
  return (
    <div ref={box} className="lx-spot-room">
      <div className="lx-ground lx-spot" data-rest={gone || undefined} onMouseDown={keepKeys}>
        {state.stage === 'refused' ? (
          <Refused why={state.why ?? 'silent'} port={port} talk={talk} />
        ) : (
          <>
            {asks === undefined ? null : (
              <StackAsk stood={asks} fold={fold} talk={talk} port={port} />
            )}
            {gone ? (
              // A question alone is enough to look at.
              asks === undefined || rest.length > 0 ? (
                <SpotFolded {...stack} lines={state.pointed || state.news} />
              ) : null
            ) : (
              <SpotOpen
                key={state.turn}
                state={state}
                talk={talk}
                port={port}
                view={view}
                others={<SpotStack {...stack} lines={false} />}
              />
            )}
          </>
        )}
      </div>
    </div>
  )
}
