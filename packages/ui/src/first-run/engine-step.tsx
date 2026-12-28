/**
 * The computer's own engine set up, and mended, by the host's app (TERM-182, TERM-200): one page for
 * the first start and for every later day it does not run. The app brings and starts localixd by itself
 * (`home/keeper.ts`), with nobody signed in; the page says how far it has come, part by part, and why it
 * does not go, with the one button that mends whatever it is: a copy that is gone or damaged, one behind
 * its own data, one that did not start. An older one still in its place is renewed, and where it runs
 * somebody's work the page asks before that ends. Where the host keeps no engine, or the window is on
 * another computer, there is no such page.
 */
import type { ConnectionView } from '@localix-code/contracts'
import type { ReactNode } from 'react'
import { useRef, useState } from 'react'

import { Button } from '../controls/button.tsx'
import type { Keeper, KeeperTold } from '../home/keeper.ts'
import { useKeeper } from '../home/use-keeper.ts'
import { useHost } from '../host.tsx'
import { useSlots } from '../slots.tsx'
import { useStopped } from './agent-coming.tsx'
import { ENGINE_COMES, EnginePage } from './engine-page.tsx'
import type { EngineAt } from './engine-parts.ts'
import { engineAt, engineParts } from './engine-parts.ts'

interface Words {
  readonly title: string
  readonly lead: string
  /** The button that mends it, and whether it ends what the older one runs. */
  readonly act: { readonly label: string; readonly force: boolean } | null
}

const COMING: Words = { ...ENGINE_COMES, act: null }

const WORKS: Words = {
  title: 'An Older Version Is Still at Work',
  lead: 'An agent or a terminal may be running in it. Restarting stops that; your chats stay.',
  act: { label: 'Restart', force: true },
}

const words = (at: EngineAt, told: KeeperTold, works: boolean): Words => {
  if (works) return WORKS
  if (at === 'older')
    return {
      title: 'An Older Version Is Running',
      lead: 'Localix Code brings the new one and starts it in its place. Your chats stay.',
      act: { label: 'Update', force: false },
    }
  if (at !== 'down') return COMING
  return {
    title: told.used === null ? 'Not Set Up Yet' : 'Localix Did Not Start',
    lead: told.down ?? '',
    act: { label: 'Try Again', force: false },
  }
}

/** The engine mended by one press, and the connection made at once after it. */
function useMend(keeper: Keeper) {
  const host = useHost()
  const [asked, setAsked] = useState(false)
  const [works, setWorks] = useState(false)
  const run = (force: boolean): void => {
    setAsked(true)
    keeper
      .mend(force)
      .then((left) => {
        setWorks(left)
        if (!left) host.post({ type: 'daemon', action: 'retry' })
      })
      // Why is the keeper's next word (`down`).
      .catch(() => setWorks(false))
      .finally(() => setAsked(false))
  }
  return { asked, works, run }
}

function Engine(props: {
  readonly at: EngineAt
  readonly told: KeeperTold
  readonly keeper: Keeper
}) {
  const { at, told } = props
  const { asked, works, run } = useMend(props.keeper)
  const { title, lead, act } = asked ? COMING : words(at, told, works)
  const goes = act === null
  // An older one to renew is nothing gone wrong.
  const stopped = !goes && at !== 'older'
  useStopped(stopped ? lead : null)
  return (
    <EnginePage
      {...{ title, lead, stopped }}
      parts={goes ? engineParts(told) : null}
      foot={
        act === null ? null : (
          <Button look="ink" block onClick={() => run(act.force)}>
            {act.label}
          </Button>
        )
      }
    />
  )
}

const RUNS: { readonly [A in EngineAt]: boolean } = {
  here: true,
  coming: false,
  down: false,
  older: false,
}

/** The page while the engine is not there to speak to; null where it is, or is none of the host's. */
export function useEngineDown(connection: ConnectionView): ReactNode {
  const kept = useKeeper()
  const { keepsThis } = useSlots()
  if (kept === null || keepsThis !== true) return null
  const at = engineAt(kept.told, connection)
  return RUNS[at] ? null : <Engine at={at} {...kept} />
}

/** The step of a first start while it stands; null where there is none. `settled`: the computer
 *  answers, and whether it has an agent is known, so what comes next can take the place at once. */
export function useEngineStep(connection: ConnectionView, settled: boolean): ReactNode {
  const kept = useKeeper()
  const { keepsThis } = useSlots()
  const stood = useRef(false)
  if (kept === null || keepsThis !== true) return null
  const { told } = kept
  const at = engineAt(told, connection)
  // A copy found at once is no first start: only one that was brought in is seen to its end.
  const looks = told.looking && told.installing === null && told.down === null
  if (!RUNS[at] && !looks) stood.current = true
  if (connection.phase === 'ready' && settled) stood.current = false
  return stood.current ? <Engine at={at} {...kept} /> : null
}
