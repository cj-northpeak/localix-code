/**
 * A question that can be answered aloud: the card that asks says what to say and does with what it
 * hears, and the composer it stands in listens for it (`hands-free.ts`). By hand it is answered as ever.
 */
import { createContext, useContext, useEffect, useId, useRef } from 'react'

import { answerIn, EXPECTED } from './spoken-words.ts'

/** What an utterance was to the question: its answer; a part of it, with more to come; nothing. */
type Heard = 'answer' | 'more' | 'none'

export interface VoiceAnswer {
  /** Which part of the question stands, where it has several: what was said to one is no answer to another. */
  readonly step?: string
  /** What to say, to a person; the first is enough alone. */
  readonly hints: readonly string[]
  /** The answers it may have, which are then heard the surer. */
  readonly expects: readonly string[]
  readonly hears: (text: string) => Heard
  /** Shows which answer it would be, while it is still being said. */
  readonly leans?: (text: string) => void
}

/** The question as its composer has it; `id`: another one is listened to anew. */
export interface VoiceAsks extends VoiceAnswer {
  readonly id: string
}

const AnswerContext = createContext<((asks: VoiceAsks | null) => void) | null>(null)

export const VoiceAnswerProvider = AnswerContext.Provider

/** For as long as the question stands; null, it takes no spoken answer. */
export function useVoiceAnswer(answer: VoiceAnswer | null): void {
  const put = useContext(AnswerContext)
  const id = useId()
  const latest = useRef(answer)
  latest.current = answer
  const step = answer?.step ?? ''
  const hints = answer?.hints.join('\n') ?? null
  const expects = answer?.expects.join('\n') ?? ''
  useEffect(() => {
    if (put === null || hints === null) return
    const isOn = () => latest.current !== null && (latest.current.step ?? '') === step
    put({
      id,
      step,
      hints: hints.split('\n'),
      expects: expects.split('\n'),
      hears: (text) => (isOn() ? latest.current?.hears(text) : null) ?? 'none',
      leans: (text) => (isOn() ? latest.current?.leans?.(text) : undefined),
    })
  }, [put, id, step, hints, expects])
  useEffect(() => {
    if (put === null || hints === null) return undefined
    return () => put(null)
    // Not at each step of one question: what stands then is that same question.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [put, hints === null])
}

/** One that a yes or a no is enough for. */
export const yesOrNo = (yes: () => void, no: () => void): VoiceAnswer => ({
  hints: ['Say “yes” or “no”'],
  expects: EXPECTED.yesOrNo,
  hears: (text) => {
    const said = answerIn(text)
    if (said === null) return 'none'
    if (said) yes()
    else no()
    return 'answer'
  },
})
