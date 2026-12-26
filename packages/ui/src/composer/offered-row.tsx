/**
 * What the composer offers over the field: the focused editor as implicit context, in a row of its
 * own since it is no word of the message (`use-implicit.ts`). It steps aside when the same lines
 * are attached already, so one thing is one chip; with nothing to offer there is no row.
 */
import type { DraftPart, Intent } from '@localix-code/contracts'
import { memo } from 'react'

import { ChipRow } from './chip-row.tsx'
import { attachedAlready } from './draft-parts.ts'
import { ImplicitChip } from './ref-chip.tsx'
import type { Implicit } from './use-implicit.ts'

export const OfferedRow = memo(function OfferedRow({
  implicit,
  parts,
  post,
}: {
  readonly implicit: Implicit
  readonly parts: readonly DraftPart[]
  readonly post: (intent: Intent) => void
}) {
  if (implicit.ref === null || attachedAlready(implicit.ref, parts)) return null
  return (
    <ChipRow>
      <ImplicitChip
        target={implicit.ref}
        included={implicit.included}
        toggle={implicit.toggle}
        post={post}
      />
    </ChipRow>
  )
})
