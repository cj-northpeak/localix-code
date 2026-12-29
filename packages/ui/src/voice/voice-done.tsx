/**
 * The composer's one button while a voice is heard: a press ends it and leaves the words in the
 * message. A soft ring round it is as wide as the voice is loud, so a person sees they are heard;
 * nothing else on the line shows. Escape drops the voice.
 */
import { useEffect, useRef } from 'react'

import { SendButton } from '../composer/send-button.tsx'
import type { VoicePhase } from './dictation.ts'
import type { Dictate } from './use-dictation.ts'

const SAYS: { readonly [P in VoicePhase]: string } = {
  idle: '',
  opening: 'Opening the microphone',
  listening: 'Listening',
  finishing: 'Finishing',
}

export function VoiceDone({ voice, sent }: { readonly voice: Dictate; readonly sent: number }) {
  const { dictation, phase, finish } = voice
  const place = useRef<HTMLSpanElement>(null)
  useEffect(
    () => dictation.onLoud((level) => place.current?.style.setProperty('--loud', level.toFixed(2))),
    [dictation],
  )
  return (
    <span ref={place} className="lx-voice-done" data-phase={phase}>
      <span role="status" aria-label={SAYS[phase]} />
      <SendButton
        stop={false}
        queues={false}
        ready={phase === 'listening'}
        sent={sent}
        press={finish}
        says="Done (Enter)"
        face="check"
      />
    </span>
  )
}
