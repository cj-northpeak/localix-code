/**
 * The composer's microphone, the same in every host: a press begins to listen. Held, it listens for
 * as long as it is held. While the computer knows no language yet it asks which to bring first; where
 * a message cannot be spoken at all, it is not there.
 */
import { useRef } from 'react'

import { IconButton } from '../controls/button.tsx'
import { VoiceDialog } from './voice-step.tsx'
import type { Dictate } from './dictation.ts'
import { useVoice } from './voice-context.tsx'

/** Held longer than this, it is held on purpose. */
const HOLD_MS = 350

export function VoiceButton(props: {
  readonly voice: Dictate
  /** What it says when pointed at, where there is more to say than its name. */
  readonly title?: string | undefined
}) {
  const { start, finish, asks, asked } = props.voice
  const here = useVoice()
  const down = useRef<number | null>(null)
  if (here === null) return null
  const knows = here.view.languages.length > 0
  return (
    <>
      <IconButton
        icon="mic"
        label="Speak"
        {...(props.title === undefined ? {} : { title: props.title })}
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
          // From the keyboard or an assistive tool no pointer began it.
          if (!knows || event.detail === 0) start()
        }}
      />
      <VoiceDialog open={asks} close={asked} />
    </>
  )
}
