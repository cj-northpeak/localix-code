/**
 * The one look of a computer's engine on its way to running (TERM-182, TERM-200), whoever brings it:
 * the Mac's own app (`engine-step.tsx`), or an extension in its editor or browser
 * (`home/setup-progress.tsx`). The computer in its ring, what goes on or why it does not, the parts
 * with their bytes, and at the foot what mends it.
 */
import type { ReactNode } from 'react'

import { Icon } from '../icons/icon.tsx'
import { Parts } from './agent-coming.tsx'
import type { StartPart } from './start-parts.ts'
import { shareOf } from './start-parts.ts'
import { StartRing } from './start-ring.tsx'
import { StartScreen } from './start-screen.tsx'

/** What is said while it comes. */
export const ENGINE_COMES = {
  title: 'Getting This Computer Ready',
  lead: 'The part of Localix your agents run on. It takes a minute, only this once.',
} as const

export function EnginePage(props: {
  readonly title: string
  readonly lead: string
  /** On its way, by these parts; null where it does not go on by itself. */
  readonly parts: readonly StartPart[] | null
  /** It does not go on because something went wrong. */
  readonly stopped?: boolean
  readonly foot?: ReactNode
}) {
  const { title, lead, parts, stopped = false } = props
  return (
    <StartScreen
      at="engine"
      order={0}
      head={{}}
      moment
      mark={
        <StartRing
          share={parts === null ? (stopped ? null : 0) : shareOf(parts)}
          label={title}
          stopped={stopped}
          waits={parts !== null && !parts.some((part) => part.runs)}
        >
          <Icon name="computer" size={40} />
        </StartRing>
      }
      title={title}
      lead={lead}
      foot={props.foot}
    >
      {parts === null ? null : <Parts parts={parts} />}
    </StartScreen>
  )
}
