/**
 * What is typed while a voice is heard. One that opened by itself and only waits gives way to any
 * key that does something, and to words that come with no key: a paste, a drop, an input method; and over a question, whose card has the keys, Return and Escape are the
 * voice's own for as long as somebody speaks: they end it or drop it, and answer nothing.
 */
import { useEffect, useRef } from 'react'

import type { Dictate } from './dictation.ts'

/** Held for another key, or a way to another window. */
const HOLDS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Fn'])

/** Words that go into a field with no key told, or one that tells nothing of them. */
const WORDS = ['paste', 'drop', 'compositionstart', 'beforeinput'] as const

export const isTyped = ({ key, metaKey, ctrlKey }: KeyboardEvent): boolean =>
  !HOLDS.has(key) && !metaKey && !ctrlKey

export function useByHand(voice: Dictate, covered: boolean): void {
  const now = useRef(voice)
  now.current = voice
  const isHeard = voice.phase !== 'idle'
  useEffect(() => {
    if (!isHeard) return undefined
    const pressed = (event: KeyboardEvent) => {
      const { waits, cancel, key } = now.current
      if (waits()) {
        if (isTyped(event) && event.key !== 'Escape') cancel()
      } else if (covered && key(event)) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    const written = () => {
      if (now.current.waits()) now.current.cancel()
    }
    // Before the card, which has keys of its own.
    document.addEventListener('keydown', pressed, true)
    for (const how of WORDS) document.addEventListener(how, written, true)
    return () => {
      document.removeEventListener('keydown', pressed, true)
      for (const how of WORDS) document.removeEventListener(how, written, true)
    }
  }, [isHeard, covered])
}
