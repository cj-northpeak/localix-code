/** A composer's voice while nobody speaks, for a toolbar drawn alone. */
import { createDictation } from '../../src/voice/dictation.ts'
import type { Dictate } from '../../src/voice/use-dictation.ts'

const nothing = (): void => undefined

export const QUIET: Dictate = {
  dictation: createDictation(),
  phase: 'idle',
  start: nothing,
  finish: nothing,
  cancel: nothing,
  key: () => false,
}
