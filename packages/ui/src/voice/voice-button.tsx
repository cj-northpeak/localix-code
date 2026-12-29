/**
 * The composer's microphone, the same in every host: a press begins to listen. Held, it listens for
 * as long as it is held. While the computer knows no language yet it asks which to bring first; where
 * a message cannot be spoken at all, it is not there.
 */
import { useRef, useState } from 'react'

import { IconButton } from '../controls/button.tsx'
import { VoiceDialog } from './voice-step.tsx'
import { useVoice } from './voice-context.tsx'

/** Held longer than this, it is held on purpose. */
const HOLD_MS = 350

export function VoiceButton(props: { readonly start: () => void; readonly finish: () => void }) {
  const { start, finish } = props
  const voice = useVoice()
  const [asks, setAsks] = useState(false)
  const down = useRef<number | null>(null)
  if (voice === null) return null
  const knows = voice.view.languages.length > 0
  return (
    <>
      <IconButton
        icon="mic"
        label="Speak"
        onPointerDown={(event) => {
          if (!knows || event.button !== 0) return
          down.current = event.timeStamp
          // The button gives its place to the wave: the hand's leaving is heard by the window.
          const up = (left: PointerEvent): void => {
            const held = down.current !== null && left.timeStamp - down.current > HOLD_MS
            down.current = null
            if (held) finish()
          }
          window.addEventListener('pointerup', up, { once: true })
          start()
        }}
        onClick={(event) => {
          if (!knows) setAsks(true)
          // From the keyboard or an assistive tool: no pointer began it.
          else if (event.detail === 0) start()
        }}
      />
      <VoiceDialog open={asks} close={() => setAsks(false)} />
    </>
  )
}
