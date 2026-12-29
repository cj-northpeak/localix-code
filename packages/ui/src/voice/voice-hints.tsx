/**
 * What a person may say, told while they are waited for and have said nothing yet: a line at a time, a light
 * passing over it, and the next one rising into its place as the light has gone by. The first is
 * enough alone: under Reduce Motion it stands. The light is the clock, so nothing else keeps the time.
 */
import type { AnimationEvent } from 'react'
import { useState } from 'react'

import { RollingWords } from '../motion/rolling-words.tsx'

/** The light's pass, as the sheet names it (`motion.css`); what it uncovers moves back by another. */
const PASS = 'lx-band'

export function VoiceHints({ hints }: { readonly hints: readonly string[] }) {
  const all = hints.join('\n')
  const [turn, setTurn] = useState({ all, at: 0 })
  const at = turn.all === all ? turn.at : 0
  const passed = ({ animationName }: AnimationEvent) => {
    if (animationName === PASS) setTurn({ all, at: at + 1 })
  }
  return (
    <span className="lx-voice-hints" onAnimationIteration={passed}>
      <RollingWords shimmers>{hints[at % hints.length] ?? ''}</RollingWords>
    </span>
  )
}
