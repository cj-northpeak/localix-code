/**
 * The person's turn to speak: as the microphone opens by itself a light runs once round the edge of the
 * place that listens, the composer's or, over other apps, the whole small window's. It is over in a moment
 * and never comes back while the same silence lasts.
 */
import { createPortal } from 'react-dom'

import type { Dictate } from './dictation.ts'
import { useWaits } from './dictation.ts'

export function VoiceEdge(props: { readonly voice: Dictate; readonly place: Element | null }) {
  const waits = useWaits(props.voice)
  if (!waits || props.place === null) return null
  return createPortal(
    <span className="lx-voice-edge" aria-hidden="true">
      <i />
    </span>,
    props.place.closest('.lx-spot') ?? props.place,
  )
}
