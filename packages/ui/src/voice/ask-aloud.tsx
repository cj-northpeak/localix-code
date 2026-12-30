/**
 * A question that stands with no composer around it, in the stack over other apps, answered aloud as
 * it is in a chat (`hands-free.ts`): a microphone of its own, whose words are an answer and never a message.
 */
import type { SessionId } from '@localix-code/contracts'
import type { ReactNode } from 'react'
import { useRef } from 'react'

import type { MessageField } from '../composer/field/message-field.ts'
import { useHandsFree } from './hands-free.ts'
import type { Said } from './use-dictation.ts'
import { useDictation } from './use-dictation.ts'
import { VoiceAnswerProvider } from './voice-answer.ts'
import { VoiceAsked } from './voice-asked.tsx'

const NOTHING = () => undefined
const NO_NAMES = () => []
const NO_ITEMS = [] as const

export function AskAloud(props: { readonly session: SessionId; readonly children: ReactNode }) {
  const said: Said = useRef(() => 'taken')
  const voice = useDictation(useRef<MessageField>(null), NOTHING, NO_NAMES, { said })
  const free = useHandsFree({
    session: props.session,
    items: NO_ITEMS,
    voice,
    said,
    busy: false,
    written: false,
    covered: true,
    sent: 0,
    send: NOTHING,
    restore: NOTHING,
    place: 'over',
  })
  return (
    <>
      <VoiceAnswerProvider value={free.setAsks}>{props.children}</VoiceAnswerProvider>
      <VoiceAsked {...free} voice={voice} foot={false} />
    </>
  )
}
