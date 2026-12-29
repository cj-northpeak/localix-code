/**
 * A composer's voice and what stands around its field: a question that takes the field's place ends
 * it, with what was heard kept in the message; and a small window over another app (`Small`) knows of it, and
 * has it listen for as long as the key that calls the window is held.
 */
import { useEffect, useRef } from 'react'

import { useSlots } from '../slots.tsx'
import type { Dictate } from './dictation.ts'

/** A microphone that has not opened for so long waits for the person: the system asks them whether it may. */
const ASKS_MS = 1000

/** The key was let go, held for `ms`. Before the microphone has opened nothing was said yet; but who let go to
 *  answer the system speaks after that, and ends it as any other voice. */
export function letGo({ phase, finish, cancel }: Dictate, ms: number): void {
  if (phase === 'listening') finish()
  else if (phase === 'opening' && ms < ASKS_MS) cancel()
}

export function useVoiceAround(voice: Dictate, covered: boolean): void {
  const { small } = useSlots()
  const now = useRef(voice)
  now.current = voice
  const speaks = voice.phase !== 'idle'
  const heard = small?.heard
  useEffect(() => {
    if (!speaks || heard === undefined) return undefined
    heard(now.current)
    return () => heard(null)
  }, [speaks, heard])
  useEffect(() => {
    if (covered) now.current.keep()
  }, [covered])
  const held = small?.held === true && !covered
  const holds = useRef<number | null>(null)
  useEffect(() => {
    if (held) now.current.start()
    else if (holds.current !== null) letGo(now.current, Date.now() - holds.current)
    holds.current = held ? Date.now() : null
  }, [held])
}
