/**
 * The draft as one line of thought: its words with what is attached standing among them. In the
 * text an attachment is one character, `MARK`, and the marks and `parts` go in step: the first mark
 * is the first part. So a place in the draft is a place in a string, whatever stands before it, and
 * the `@` and `/` lists, the caret and an edit all count alike. This file keeps the two in step and
 * puts attachments in and takes them out with the spaces a person would type. Pure.
 */
import type { DraftPart } from '@localix-code/contracts'

import type { Draft } from '../host.tsx'

/** What stands in the text where a part is: Unicode's own sign for an object among words. */
export const MARK = '\uFFFC'

/** A draft an edit left, and where the caret goes in it. */
export type Placed = Draft & { readonly caret: number }

/** A part that stands in the text: anything but words. */
export type Standing = Exclude<DraftPart, { readonly kind: 'text' }>
export const stands = (part: DraftPart): part is Standing => !('text' in part)

/** The words alone, with no sign of what stands among them. */
export const unmarked = (text: string): string => text.replaceAll(MARK, '')

/** How many parts stand in `text`. */
export const marksIn = (text: string): number => text.split(MARK).length - 1

const SPACE_BEFORE = /(?:^|\s)$/
/** What needs no space between an attachment and itself: a space, or what closes a sentence. */
const CLOSES = /^[\s.,;:!?)\]}…]/

/** The marks of `count` parts as they go between `before` and `after`: a space on either side of
 *  words, one between two of them, and one at the end for the word typed next. */
function marksBetween(before: string, after: string, count: number): string {
  const lead = SPACE_BEFORE.test(before) ? '' : ' '
  const tail = CLOSES.test(after) ? '' : ' '
  return lead + Array.from({ length: count }, () => MARK).join(' ') + tail
}

/** `parts` put into the draft in the place of `from…to`, and the caret after them. */
export function placeAt(
  draft: Draft,
  range: { readonly from: number; readonly to: number },
  parts: readonly Standing[],
): Placed {
  const before = draft.text.slice(0, range.from)
  const after = draft.text.slice(range.to)
  if (parts.length === 0) return { ...draft, text: before + after, caret: before.length }
  const marks = marksBetween(before, after, parts.length)
  // A space already there is the one the next word goes after.
  const past = after.startsWith(' ') ? 1 : 0
  return {
    ...draft,
    text: before + marks + after,
    parts: [
      ...draft.parts.slice(0, marksIn(before)),
      ...parts,
      ...draft.parts.slice(marksIn(draft.text.slice(0, range.to))),
    ],
    caret: before.length + marks.length + past,
  }
}

/** `parts` after everything the draft holds. */
export const placeLast = (draft: Draft, parts: readonly Standing[]): Placed =>
  placeAt(draft, { from: draft.text.length, to: draft.text.length }, parts)

/** The draft without the parts `gone` says, each with the space it was given. */
export function withoutParts(draft: Draft, gone: (part: DraftPart) => boolean): Draft {
  if (!draft.parts.some(gone)) return draft
  let text = ''
  draft.text.split(MARK).forEach((words, index) => {
    const part = draft.parts[index - 1]
    if (part === undefined) text += words
    else if (!gone(part)) text += MARK + words
    else text += SPACE_BEFORE.test(text) && words.startsWith(' ') ? words.slice(1) : words
  })
  return { ...draft, text, parts: draft.parts.filter((part) => !gone(part)) }
}

/**
 * A draft whose marks and parts are in step. One kept by an older page has its parts beside the
 * words, with no mark: they go after them, as such a message was sent. A mark with no part is
 * nothing a person can see, and is dropped.
 */
export function inStep(draft: Draft): Draft {
  const marks = marksIn(draft.text)
  const { length } = draft.parts
  if (marks === length) return draft
  if (marks > length) {
    let left = length
    const text = draft.text.replaceAll(MARK, () => (left-- > 0 ? MARK : ''))
    return { ...draft, text }
  }
  const late = draft.parts.slice(marks).filter(stands)
  const { caret: _, ...next } = placeLast({ ...draft, parts: draft.parts.slice(0, marks) }, late)
  return next
}

/** The draft piece by piece, in the order it is read: words, and what stands among them. */
export function piecesOf(draft: Draft): DraftPart[] {
  return draft.text.split(MARK).flatMap((words, index): DraftPart[] => {
    const part = draft.parts[index - 1]
    const said: DraftPart[] = words === '' ? [] : [{ kind: 'text', text: words }]
    return part === undefined ? said : [part, ...said]
  })
}
