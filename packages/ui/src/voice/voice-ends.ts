/**
 * Why a voice ended by itself, said to the person: one toast, for every host but the small window
 * over another app, which has no room for one and says it in its own line (`Small.fell`).
 */
import type { VoiceEnd } from '@localix-code/contracts'

import { showToast } from '../toast/store.ts'

/** Why it ended, to a person. */
const SAYS: { readonly [E in VoiceEnd]: readonly [text: string, detail: string] } = {
  offline: ['The computer went away', 'What was heard until then is in the message.'],
  damaged: ['The language did not load', 'Remove it in Settings, Voice, and add it again.'],
  space: ['No room on the computer', 'Free some space there and try again.'],
  unsupported: ['This computer cannot hear speech', 'Its system is not supported yet.'],
  broken: ['Listening stopped', 'What was heard until then is in the message.'],
  silent: ['Nothing was heard', 'Check which microphone the system uses.'],
  'microphone-refused': [
    'The microphone is not allowed',
    'Allow it in the system’s privacy settings and try again.',
  ],
  'no-microphone': ['No microphone found', 'Connect one and try again.'],
  'too-long': ['Ten minutes is the most at once', 'What was heard is in the message.'],
}

export const wordsOf = (why: VoiceEnd): readonly [text: string, detail: string] => SAYS[why]

export function sayEnd(why: VoiceEnd): void {
  const [text, detail] = wordsOf(why)
  showToast(text, 'error', { detail })
}
