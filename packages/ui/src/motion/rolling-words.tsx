/**
 * Words that roll when they change: the new words rise into the place of the old (a line's
 * height, in the soft ease, 0.3 s), as a button's label or a status does when it says its next
 * state (Add → Adding…, Waiting → Connected). Only a change rolls: the first words simply stand,
 * so a screen that opens is still. The old words go at once; the line keeps one cell, so nothing
 * beside it jumps. Reduced motion shows the new words without the rise (`motion.css`).
 */
import { useState } from 'react'

import { ShimmerText } from './shimmer-text.tsx'

export function RollingWords(props: {
  readonly children: string
  /** A light passes over the words while they stand (`shimmer-text.tsx`): somebody is waited for. */
  readonly shimmers?: boolean
}) {
  const { children } = props
  // How many times the words have changed since they were first drawn; derived while drawing,
  // as React lets a component keep what its props were.
  const [seen, setSeen] = useState({ words: children, turns: 0 })
  if (seen.words !== children) setSeen({ words: children, turns: seen.turns + 1 })
  return (
    <span className="lx-roll-words">
      <span key={children} className="lx-roll-word" data-rolled={seen.turns > 0 ? '' : undefined}>
        {props.shimmers ? <ShimmerText>{children}</ShimmerText> : children}
      </span>
    </span>
  )
}
