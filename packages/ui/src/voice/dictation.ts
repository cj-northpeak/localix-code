/**
 * One composer's voice as a small store beside React: the words and the loudness change many times
 * a second, and only what draws them hears of it, never the whole composer.
 */
import type { HeardWords } from './words.ts'
import { heard, NO_WORDS } from './words.ts'

/** `opening`: the microphone is asked for; `finishing`: the last words are worked out. */
export type VoicePhase = 'idle' | 'opening' | 'listening' | 'finishing'

interface Dictating {
  readonly phase: VoicePhase
  readonly words: HeardWords
  /** When the microphone opened. */
  readonly since: number | null
}

const REST: Dictating = { phase: 'idle', words: NO_WORDS, since: null }

export interface Dictation {
  readonly now: () => Dictating
  readonly subscribe: (heard: () => void) => () => void
  readonly put: (change: Partial<Dictating>) => void
  readonly hear: (settled: string, open: string) => void
  readonly rest: () => void
  /** The loudness as it comes, 0 to 1: for the wave alone. */
  readonly loud: (level: number) => void
  readonly onLoud: (heard: (level: number) => void) => () => void
}

export function createDictation(): Dictation {
  let state = REST
  const listeners = new Set<() => void>()
  const ears = new Set<(level: number) => void>()
  const put = (change: Partial<Dictating>): void => {
    state = { ...state, ...change }
    for (const listener of listeners) listener()
  }
  return {
    now: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    put,
    hear: (settled, open) => put({ words: heard(state.words, settled, open) }),
    rest: () => put(REST),
    loud: (level) => {
      for (const ear of ears) ear(level)
    },
    onLoud: (ear) => {
      ears.add(ear)
      return () => ears.delete(ear)
    },
  }
}
