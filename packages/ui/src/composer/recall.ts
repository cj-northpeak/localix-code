/**
 * ↑ and ↓ in the field go through what the person has sent, as a shell's do: this chat's own
 * messages first, from whatever device they came, then what was sent from this device in any
 * chat, each once and the newest first. ↑ starts in an empty field, or with the caret before the
 * first letter, so it never takes a line's own ↑ away; from there both keys step for as long as
 * the message brought back stands untouched with the caret at its end. ↓ past the newest puts back
 * what was being written. Pure but for the one place it remembers.
 */
import type { DraftPart, Item, PromptPart } from '@localix-code/contracts'

import type { Draft } from '../host.tsx'
import { EMPTY_DRAFT } from '../host.tsx'
import { insertParts } from './draft-parts.ts'
import type { Placed } from './draft-text.ts'

type Attached = {
  readonly [K in PromptPart['kind']]: (
    part: Extract<PromptPart, { kind: K }>,
  ) => readonly DraftPart[]
}

/** What of a message sent can be sent again: its words, files and folders; the rest was read as it
 *  stood then. */
const AGAIN: Attached = {
  text: ({ text }) => [{ kind: 'text', text }],
  file: ({ path, lines }) => [{ kind: 'ref', ref: { kind: 'file', path, lines } }],
  folder: ({ path }) => [{ kind: 'ref', ref: { kind: 'folder', path } }],
  snippet: () => [],
  context: () => [],
  image: () => [],
}

const again = (part: PromptPart): readonly DraftPart[] =>
  (AGAIN[part.kind] as (part: PromptPart) => readonly DraftPart[])(part)

/** The person's own messages of a chat as drafts, the newest first. */
export const sentIn = (items: readonly Item[]): readonly Draft[] =>
  items
    .flatMap((item) => {
      if (!('echo' in item) || item.subagent !== null) return []
      const { text, parts } = insertParts(EMPTY_DRAFT, item.parts.flatMap(again))
      return text.trim() === '' ? [] : [{ text: text.trim(), parts }]
    })
    .toReversed()

/** All there is to go through: a message kept whole stands for the same words of the transcript. */
export function pastOf(own: readonly Draft[], kept: readonly Draft[]): readonly Draft[] {
  const whole = new Map(kept.map((one) => [one.text, one]))
  const all = new Map<string, Draft>()
  for (const one of [...own, ...kept]) {
    if (!all.has(one.text)) all.set(one.text, whole.get(one.text) ?? one)
  }
  return [...all.values()]
}

interface Place {
  readonly past: readonly Draft[]
  readonly at: number
  /** What was being written when it began. */
  readonly own: Draft
}

const atEnd = ({ text, parts }: Draft): Placed => ({ text, parts, caret: text.length })

export class Recall {
  private place: Place | null = null

  /** `past` is asked only as ↑ starts. */
  constructor(private readonly past: () => readonly Draft[]) {}

  /** What a step from `draft`, the caret at `caret`, shows; null: the key is the field's own. */
  step(way: 'up' | 'down', draft: Draft, caret: { readonly from: number; readonly to: number }) {
    const { place } = this
    const stands = place !== null && this.isUntouched(place, draft, caret)
    if (way === 'down') return stands ? this.newer(place) : null
    if (stands) return this.show(place, place.at + 1)
    if (caret.from !== 0 || caret.to !== 0) return null
    return this.show({ past: this.others(draft), at: -1, own: draft }, 0)
  }

  /** A message has gone: the next ↑ starts from the newest again. */
  forget(): void {
    this.place = null
  }

  /** What has been written already is not brought back as something else. */
  private readonly others = ({ text }: Draft): readonly Draft[] =>
    this.past().filter((one) => one.text !== text.trim())

  private isUntouched(
    { past, at }: Place,
    { text }: Draft,
    { from, to }: { readonly from: number; readonly to: number },
  ): boolean {
    return past[at]?.text === text && from === to && to === text.length
  }

  /** The oldest stays where it is. */
  private show(place: Place, at: number): Placed | null {
    const one = place.past[at] ?? place.past[place.at]
    if (one === undefined) return null
    this.place = { ...place, at: Math.min(at, place.past.length - 1) }
    return atEnd(one)
  }

  private newer(place: Place): Placed {
    const { past, at, own } = place
    const next = past[at - 1]
    this.place = next === undefined ? null : { ...place, at: at - 1 }
    return atEnd(next ?? own)
  }
}
