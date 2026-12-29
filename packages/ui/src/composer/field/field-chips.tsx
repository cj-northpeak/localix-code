/**
 * What stands in the composer's field, drawn: each thing attached as its chip and each file on its
 * way with its progress, put by React into the node the field keeps at its place (`chips.ts`,
 * `way.ts`). So a chip in the words is the same component it is everywhere else.
 */
import type { DraftPart, Intent } from '@localix-code/contracts'
import { memo } from 'react'
import { createPortal } from 'react-dom'

import { AttachingChip } from '../attaching-chip.tsx'
import { commentNumber, isComment } from '../draft-parts.ts'
import { pictureNames } from '../part-name.ts'
import { RefChip } from '../ref-chip.tsx'
import type { OnTheirWay } from '../use-attaching.ts'
import type { Dictation } from '../../voice/dictation.ts'
import { LiveWords } from '../../voice/live-words.tsx'
import type { Chip } from './chips.ts'
import { hostOf } from './chips.ts'
import type { Awaited } from './way.ts'

/** What stands in the field now, in the order it stands. */
export interface Standing {
  readonly chips: readonly Chip[]
  readonly awaited: readonly Awaited[]
  readonly spoken: SpokenWords | null
}

/** A voice's words: the node they are drawn into, and whether a word stands right before them. */
export interface SpokenWords {
  readonly key: object
  readonly after: boolean
  /** Nothing else is in the field. */
  readonly first: boolean
}

export const NOTHING: Standing = { chips: [], awaited: [], spoken: null }

/** A key of its own for each chip, the same one while it stands: an undo brings the same back. */
const keys = new WeakMap<object, string>()
let made = 0
function keyOf(chip: object): string {
  const known = keys.get(chip)
  if (known !== undefined) return known
  made += 1
  const key = `chip-${made}`
  keys.set(chip, key)
  return key
}

export const FieldChips = memo(function FieldChips(props: {
  readonly standing: Standing
  readonly way: OnTheirWay
  readonly dictation: Dictation
  /** The comments are lit as this grows, and each as it comes. */
  readonly lit: number
  readonly remove: (chip: Chip) => void
  readonly post: (intent: Intent) => void
}) {
  const { standing, way, dictation, lit, remove, post } = props
  const { spoken } = standing
  const parts: readonly DraftPart[] = standing.chips.map((chip) => chip.part)
  const names = pictureNames(parts)
  return (
    <>
      {spoken === null
        ? null
        : createPortal(
            <LiveWords dictation={dictation} after={spoken.after} first={spoken.first} />,
            hostOf(spoken.key),
            keyOf(spoken.key),
          )}
      {standing.chips.map((chip, index) =>
        createPortal(
          <RefChip
            key={isComment(chip.part) ? lit : undefined}
            part={chip.part}
            n={commentNumber(parts, index)}
            name={names[index] ?? null}
            post={post}
            remove={() => remove(chip)}
          />,
          hostOf(chip),
          keyOf(chip),
        ),
      )}
      {standing.awaited.map(({ id, key }) => {
        const file = way.files.find((each) => each.id === id)
        return file === undefined
          ? null
          : createPortal(
              <AttachingChip file={file} cancel={() => way.cancel(id)} />,
              hostOf(key),
              keyOf(key),
            )
      })}
    </>
  )
})
