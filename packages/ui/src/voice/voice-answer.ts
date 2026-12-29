/**
 * A question that can be answered aloud: the card that asks says what a yes and a no do, and the
 * composer it stands in hears them (`hands-free.ts`). Anywhere else it is answered by hand alone.
 */
import { createContext, useContext, useEffect, useRef } from 'react'

export interface VoiceAnswer {
  readonly yes: () => void
  readonly no: () => void
}

const AnswerContext = createContext<((answer: VoiceAnswer | null) => void) | null>(null)

export const VoiceAnswerProvider = AnswerContext.Provider

/** For as long as the question stands; null, a yes would not be enough of an answer to it. */
export function useVoiceAnswer(answer: VoiceAnswer | null): void {
  const put = useContext(AnswerContext)
  const latest = useRef(answer)
  latest.current = answer
  const isAnswerable = answer !== null
  useEffect(() => {
    if (put === null || !isAnswerable) return undefined
    put({ yes: () => latest.current?.yes(), no: () => latest.current?.no() })
    return () => put(null)
  }, [put, isAnswerable])
}
