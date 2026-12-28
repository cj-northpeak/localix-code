/**
 * What the last answer of the window's session comes to: a text to put into the app, by what was
 * asked for (`Gives`), or none, and then the chat itself is shown. What a person asks in words of
 * their own is answered as a chat is; a text meant for the app stands in it between fences
 * (`PUT_FENCE`), so a wish about the last text gives the next one. Pure.
 */
import type { SessionView, Item } from '@localix-code/contracts'

import { BUSY } from '../lib/session-facts.ts'
import type { Gives } from './deed.ts'
import type { Idea } from './idea.ts'
import { ideaIn } from './idea.ts'
import { mended } from './mend.ts'
import type { Piece } from './pieces.ts'

/** How a text for the app is marked in an answer of many words. */
export const PUT_FENCE = 'insert'
/** What stands between texts to choose from. */
export const BETWEEN = '---'

export type Result =
  | { readonly kind: 'mended'; readonly pieces: readonly Piece[] }
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'choices'; readonly texts: readonly string[] }

export interface Turned {
  /** Null: there is no text for the app in it. */
  readonly result: Result | null
  readonly idea: Idea | null
  readonly busy: boolean
  /** What the agent is at, in its own words; null, it says nothing of it. */
  readonly does: string | null
  /** Its words as they are read, for Copy. */
  readonly said: string
}

/** The items after the person's last message. */
function lastTurn(items: readonly Item[]): readonly Item[] {
  return items.slice(items.findLastIndex((item) => 'echo' in item) + 1)
}

/** Said to the person: a thought is timed, and is not. */
const said = (item: Item): readonly string[] =>
  'markdown' in item && !('startedAt' in item) && item.subagent === null ? [item.markdown] : []

/** The agent's words of these items: an answer broken by a tool's run is its last part. */
const wordsOf = (items: readonly Item[]): string =>
  items
    .slice(items.findLastIndex((item) => 'tool' in item) + 1)
    .flatMap(said)
    .join('')

const FENCE = new RegExp(`\`\`\`${PUT_FENCE}\\n([\\s\\S]*?)(?:\\n\`\`\`|$)`)
const fenced = (answer: string): string | null => FENCE.exec(answer)?.[1] ?? null

const partsBy = (answer: string, between: RegExp): readonly string[] =>
  answer
    .split(between)
    .map((part) => part.trim())
    .filter((part) => part !== '')

/** Three were asked for: a quick model may part them by an empty line alone. */
const choicesOf = (answer: string, whole: boolean): readonly string[] => {
  const marked = partsBy(answer, new RegExp(`^\\s*${BETWEEN}\\s*$`, 'm'))
  const loose = partsBy(answer, /\n\s*\n/)
  return whole && marked.length === 1 && loose.length === 3 ? loose : marked
}

type Read = (answer: string, typed: string, whole: boolean) => Result | null

const text = (put: string): Result | null => (put === '' ? null : { kind: 'text', text: put })

const READ: { readonly [G in Gives]: Read | null } = {
  says: null,
  does: null,
  keeps: null,
  mends: (answer, typed, whole) => {
    const right = mended(typed, answer, whole)
    return right === null ? text(answer.trim()) : { kind: 'mended', pieces: right.pieces }
  },
  instead: (answer) => text((fenced(answer) ?? answer).trim()),
  after: (answer) => text(fenced(answer) ?? answer),
  choices: (answer, _typed, whole) => {
    const texts = choicesOf(answer, whole)
    return texts.length === 0 ? null : { kind: 'choices', texts }
  },
}

/** Whether what was asked for is a text for the app, and no chat to read. */
export const givesText = (gives: Gives): boolean => READ[gives] !== null

/** `gives`: what was asked for; null, the person's own words. `typed`: the text it was asked of. */
export function turnedOf(
  { items, turn }: Pick<SessionView, 'items' | 'turn'>,
  gives: Gives | null,
  typed: string,
): Turned {
  const last = lastTurn(items)
  const busy = BUSY[turn.state]
  const { text: answer, idea } = ideaIn(wordsOf(last), !busy)
  const does = busy ? (last.findLast((item) => 'tool' in item)?.title ?? null) : null
  const turned = { idea, busy, does, said: answer.trim() }
  if (gives === null) {
    const put = fenced(answer)
    return { ...turned, result: put === null ? null : text(put) }
  }
  const read = READ[gives]
  return {
    ...turned,
    result: read === null || answer === '' ? null : read(answer, typed, !busy),
  }
}

/** Whether an agent has begun on what it was asked when the talk held that many items. One that is
 *  quick is done by the time the page hears of it: its answer says so. */
export function hasBegun(session: SessionView | undefined, held: number): boolean {
  if (session === undefined) return false
  const last = session.items.at(-1)
  const isAnswered = session.items.length > held && last !== undefined && !('echo' in last)
  return BUSY[session.turn.state] || isAnswered
}
