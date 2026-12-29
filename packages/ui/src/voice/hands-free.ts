/**
 * Speaking with no hands, for who talks to their agents by voice (`Preferences.talksBy`), in every
 * composer alike: a pause ends what was said and sends it, and once it is answered the microphone opens again
 * by itself, until nobody says a word for a while. A question that stands is answered by a yes or a
 * no. It opens by itself only after a message that was spoken, or in a small window the person has just
 * opened (`Small.listens`); it is shut while the agent works, and what is done by hand comes first.
 */
import type { Item, SessionId } from '@localix-code/contracts'
import type { RefObject } from 'react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { usePreferences } from '../lib/preferences.ts'
import type { Small } from '../slots.tsx'
import { useSlots } from '../slots.tsx'
import type { Dictate } from './dictation.ts'
import type { Said } from './use-dictation.ts'
import { answerIn, commandIn } from './spoken-words.ts'
import { Utterance } from './utterance.ts'
import { useVoice } from './voice-context.tsx'
import type { VoiceAnswer } from './voice-answer.ts'
import { textOf } from './words.ts'

/** The sessions whose last message was spoken: an answer there is listened after. */
const spoken = new Set<SessionId>()

/** The composer the voice is of. */
interface Free {
  readonly session: SessionId
  /** All that was said in it. */
  readonly items: readonly Item[]
  readonly voice: Dictate
  readonly said: Said
  /** Its agent is at work. */
  readonly busy: boolean
  /** Something is written that was not sent. */
  readonly written: boolean
  /** Something stands in the field's place. */
  readonly covered: boolean
  /** Bumped at each message that goes. */
  readonly sent: number
  readonly send: () => void
}

/** Ends a voice that nobody ends: by a pause, or as nobody speaks. */
function usePause({ dictation, phase, finish, cancel }: Dictate, on: boolean): void {
  const acts = useRef({ finish, cancel })
  acts.current = { finish, cancel }
  useEffect(() => {
    if (!on || phase !== 'listening') return undefined
    const utterance = new Utterance(Date.now())
    let timer: ReturnType<typeof setTimeout> | undefined
    const waits = () => {
      clearTimeout(timer)
      const { does, within } = utterance.due(Date.now())
      timer = setTimeout(
        () => {
          // Louder since, it is not over.
          if (utterance.due(Date.now()).within > 0) waits()
          else if (does === 'done') acts.current.finish()
          else acts.current.cancel()
        },
        // Never at once: the words told last are drawn first.
        Math.max(within, 1),
      )
    }
    const hears = () => {
      utterance.heard(textOf(dictation.now().words), Date.now())
      waits()
    }
    const stops = [
      dictation.subscribe(hears),
      dictation.onLoud((level) => utterance.loud(level, Date.now())),
    ]
    hears()
    return () => {
      clearTimeout(timer)
      for (const stop of stops) stop()
    }
  }, [on, phase, dictation])
}

/** What makes it listen now, by itself; null, nothing. Another one is another reason. */
function reasonOf(
  { session, busy, written, covered }: Free,
  answer: VoiceAnswer | null,
  isOpened: boolean,
): VoiceAnswer | 'talk' | null {
  if (!isOpened && !spoken.has(session)) return null
  if (covered) return answer
  return busy || written ? null : 'talk'
}

/** Whether a message that went has no answer yet: the agent may not have begun, nor the page have heard of it. */
function useAwaits({ sent, items }: Free): boolean {
  const [asked, setAsked] = useState<{ sent: number; items: unknown }>({ sent, items: null })
  const now = asked.sent === sent ? asked : { sent, items }
  if (now !== asked) setAsked(now)
  const last = items.at(-1)
  return now.items === items || (last !== undefined && 'echo' in last)
}

/** Whether a voice is heard in this place at all, unasked. */
const isSeen = (small: Small | undefined): boolean => small !== undefined || document.hasFocus()

/** A message goes once the words are in it; one that was typed ends the talk by voice. */
function useSends({ session, sent, send }: Free, isOpened: RefObject<boolean>): () => void {
  const [count, setCount] = useState(0)
  const latest = useRef(send)
  latest.current = send
  const isSpoken = useRef(false)
  useLayoutEffect(() => {
    if (count === 0) return
    isSpoken.current = true
    latest.current()
  }, [count])
  const last = useRef(sent)
  useEffect(() => {
    if (last.current === sent) return
    last.current = sent
    if (isSpoken.current) spoken.add(session)
    else {
      spoken.delete(session)
      isOpened.current = false
    }
    isSpoken.current = false
  }, [sent, session, isOpened])
  return () => setCount((value) => value + 1)
}

/** Returned: takes how the question that stands is answered (`useVoiceAnswer`). */
export function useHandsFree(free: Free): (answer: VoiceAnswer | null) => void {
  const { voice, said, busy } = free
  const { small } = useSlots()
  const { talksBy } = usePreferences()
  const languages = useVoice()?.view.languages.length ?? 0
  const isOn = talksBy === 'voice' && languages > 0
  const [answer, setAnswer] = useState<VoiceAnswer | null>(null)
  // What was said was no answer: it is listened for again.
  const [again, setAgain] = useState(0)
  const isOpened = useRef(small?.listens === true)
  const sends = useSends(free, isOpened)
  usePause(voice, isOn && small?.held !== true)

  const takes = (text: string): 'message' | 'taken' => {
    if (!isOn || text.trim() === '') return 'message'
    if (free.covered) {
      const does = answerIn(text)
      if (answer === null || does === null) setAgain(again + 1)
      else if (does) answer.yes()
      else answer.no()
      return 'taken'
    }
    const command = small === undefined ? null : commandIn(text)
    if (command !== null) return (small?.told(command), 'taken')
    sends()
    return 'message'
  }
  useLayoutEffect(() => {
    said.current = takes
  })

  const awaits = useAwaits(free)
  const at = { ...free, busy: busy || awaits }
  const reason = isOn ? reasonOf(at, answer, isOpened.current) : null
  const now = useRef(voice)
  now.current = voice
  useEffect(() => {
    if (reason !== null && isSeen(small)) now.current.start(true)
    // One that only waits ends with what it was for: a button was pressed, something is typed.
    return () => {
      if (now.current.waits()) now.current.cancel()
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [reason, again, busy])
  return setAnswer
}
