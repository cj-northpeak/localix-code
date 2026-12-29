/**
 * What the talk of the window over other apps has come to, as its parts draw it (`spot-open.tsx`):
 * the answer with what the person chose of it, what the agent is at, and whether there is more to
 * read than one line holds.
 */
import type { SessionView } from '@localix-code/contracts'
import { useEffect, useMemo, useState } from 'react'

import { stopWords } from '../lib/session-facts.ts'
import { DEEDS } from './deeds.ts'
import type { Turned } from './result.ts'
import { givesText, turnedOf } from './result.ts'
import { askedIn, isLong, saysOf } from './spot-face.ts'
import type { Answered } from './spot-foot.tsx'
import type { SpotHow } from './spot-port.ts'
import type { Picked } from './spot-result.tsx'
import { isClean, NONE_PICKED, textOf } from './spot-result.tsx'
import { shownSession } from './spot-shown.ts'
import type { SpotState } from './spot-state.ts'
import type { SpotTalk } from './spot-talk.ts'

const NO_TURN: Turned = { result: null, idea: null, busy: false, said: '' }

export const givesOf = (asked: SpotState['asked']) =>
  asked === null || asked === 'own' ? null : DEEDS[asked].gives

const howOf = (asked: SpotState['asked']): SpotHow =>
  givesOf(asked) === 'after' ? 'after' : 'instead'

export type AnswerNow = ReturnType<typeof useAnswer>

/** What the session has come to since it was asked. */
function useTurned(session: SessionView | undefined, { asked, look }: SpotState): Turned {
  const typed = look?.text ?? ''
  return useMemo(
    () =>
      session === undefined || asked === null ? NO_TURN : turnedOf(session, givesOf(asked), typed),
    [session, asked, typed],
  )
}

/** The answer, what of it is chosen, and putting it in; its idea is kept as it comes. */
export function useAnswer(session: SessionView | undefined, state: SpotState, talk: SpotTalk) {
  const { asked, turn } = state
  const { idea, said, ...turned } = useTurned(session, state)
  const busy = turned.busy || state.starting
  const clean = !busy && isClean(turned.result)
  const result = clean ? null : turned.result
  const [picked, pick] = useState<Picked>(NONE_PICKED)
  const messages = messagesOf(session)
  // Another question's answer starts with nothing chosen.
  useEffect(() => pick(NONE_PICKED), [messages, turn])
  useEffect(() => {
    if (idea !== null) talk.idea(idea)
    // Once for an answer: it is parsed again at each draw.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [idea?.title, messages])
  const put = (text = textOf(result, picked) ?? undefined) => {
    if (text !== undefined && !busy) talk.put(text, howOf(asked))
  }
  const says = session === undefined ? '' : saysNow(shownSession(session).items)
  return { result, clean, busy, says, said, picked, pick, put }
}

/** What the agent is at; until it says, what it was asked. */
const saysNow = (items: SessionView['items']): string =>
  saysOf(items) ?? (askedIn(items) || 'Thinking')

const messagesOf = (session: SessionView | undefined): number =>
  session?.items.filter((item) => 'echo' in item).length ?? 0

/** Whether there is more to read than the line holds: words that are long, once they are, till the
 *  next question; a text for the app; all of the talk, by a press of the person's (`whole`). */
export function useRead(
  session: SessionView | undefined,
  { turn, asked }: SpotState,
  { result, said }: AnswerNow,
) {
  const at = `${turn} ${messagesOf(session)}`
  const [read, setRead] = useState({ at, long: false, whole: false })
  const now = read.at === at ? read : { at, long: false, whole: false }
  const gives = givesOf(asked)
  const long = now.long || isLong(said) || (gives !== null && givesText(gives) && result !== null)
  useEffect(() => {
    if (long) setRead((last) => (last.at === at ? { ...last, long } : { at, long, whole: false }))
  }, [at, long])
  return {
    whole: now.whole,
    open: now.whole || long,
    turn: () => setRead({ ...now, long, whole: !now.whole }),
    unfold: () => setRead({ ...now, long, whole: true }),
  }
}

/** The answer as the line under the field needs it. */
export function answeredOf(answer: AnswerNow, session: SessionView): Answered {
  const { result, clean, busy, said, picked, put } = answer
  const text = textOf(result, picked)
  const chat = said === '' || clean ? null : said
  return {
    busy,
    clean,
    copies: result === null ? chat : text,
    // A row of several puts itself in as it is pressed.
    put: text === null || result === null || 'texts' in result ? null : () => put(),
    ended: stopWords(session.turn.stopReason),
  }
}
