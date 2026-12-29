/**
 * Under a question that is answered aloud: what is heard, or, until something is, what to say, with
 * the microphone that is open and a press that shuts it. Nothing while nobody is listened to.
 */
import { useSyncExternalStore } from 'react'

import type { Dictate } from './dictation.ts'
import { VoiceDone } from './voice-done.tsx'
import { textOf } from './words.ts'

export function VoiceAsked({ voice }: { readonly voice: Dictate }) {
  const { dictation, phase } = voice
  const heard = useSyncExternalStore(dictation.subscribe, () => textOf(dictation.now().words))
  if (phase === 'idle') return null
  return (
    <div className="lx-voice-asked">
      <span className="lx-voice-hint">{heard === '' ? 'Say “yes” or “no”' : heard}</span>
      <VoiceDone voice={voice} sent={0} />
    </div>
  )
}
