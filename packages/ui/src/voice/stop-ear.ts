/**
 * While an agent works, who talks by voice is heard for one thing: "stop". The microphone is one of its own, apart
 * from the message's: nothing it hears comes into the field, what is typed does not shut it, and
 * whatever else is said in the room is let go.
 */
import type { SessionId } from '@localix-code/contracts'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

import type { MessageField } from '../composer/field/message-field.ts'
import { usePause } from './pause.ts'
import { STOPS, stopIn } from './spoken-words.ts'
import type { Said } from './use-dictation.ts'
import { useDictation } from './use-dictation.ts'
import { STOP_PACE } from './utterance.ts'

const NOTHING = () => undefined
const NO_NAMES = () => []

/** The sessions listened to now, for the places that say so. */
const heard = new Set<SessionId>()
const places = new Set<() => void>()
const follow = (place: () => void) => {
  places.add(place)
  return () => places.delete(place)
}
function put(session: SessionId, on: boolean): void {
  if (on) heard.add(session)
  else heard.delete(session)
  for (const place of places) place()
}

/** Whether "stop" is heard there now: a microphone that is open is always told of. */
export const useHearsStop = (session: SessionId): boolean =>
  useSyncExternalStore(follow, () => heard.has(session))

/** `stop`: what was said after the word goes with it, the next message. */
export function useStopEar(session: SessionId, on: boolean, stop: (rest: string) => void): void {
  // Each time something was said, or nothing for long, it listens anew.
  const [turn, setTurn] = useState(0)
  const again = () => setTurn((value) => value + 1)
  const said: Said = useRef(() => 'taken')
  said.current = (text) => {
    const asked = stopIn(text)
    if (asked !== null) stop(asked.rest)
    again()
    return 'taken'
  }
  const ear = useDictation(useRef<MessageField>(null), NOTHING, NO_NAMES, said)
  ear.expects.current = STOPS
  const now = useRef(ear)
  now.current = ear
  const renew = () => {
    now.current.cancel()
    again()
  }
  usePause({ ...ear, cancel: renew }, on, STOP_PACE)
  useEffect(() => {
    if (!on) return undefined
    now.current.start(true, true)
    return () => now.current.cancel()
  }, [on, turn])
  const open = on && ear.phase !== 'idle'
  useEffect(() => {
    if (!open) return undefined
    put(session, true)
    return () => put(session, false)
  }, [session, open])
}
