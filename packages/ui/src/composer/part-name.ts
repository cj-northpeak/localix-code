/**
 * What a thing attached is called where there is only room for its name: a file's or another ref's
 * label with its lines, a picture's name. Read by the message copied as words, the queue's row and
 * assistive tools. Pure.
 */
import type { DraftPart, PromptPart } from '@localix-code/contracts'

import { lineSuffix } from '../lib/linkify.ts'
import { basename } from '../lib/paths.ts'
import { refFace } from './ref-face.ts'

/** A picture that came with no name of its own. */
const PICTURE = 'Image'

const NAMES: {
  readonly [K in DraftPart['kind']]: (part: Extract<DraftPart, { kind: K }>) => string
} = {
  text: (part) => part.text,
  ref: (part) => {
    const face = refFace(part.ref)
    return face.open === null ? face.label : face.label + face.suffix
  },
  image: (part) => part.name ?? PICTURE,
}

export const nameOf = (part: DraftPart): string =>
  (NAMES[part.kind] as (part: DraftPart) => string)(part)

/**
 * What each picture among `parts` is called, by its place there; null for what is no picture.
 * Those with no name of their own are told apart by their number once there are two, so the words
 * can say "Image 2" and it is the second one the agent sees.
 */
export function pictureNames(
  parts: readonly (DraftPart | PromptPart)[],
): readonly (string | null)[] {
  const nameless = parts.filter((part) => 'data' in part && !part.name).length
  let n = 0
  return parts.map((part) => {
    if (!('data' in part)) return null
    if (part.name) return part.name
    n += 1
    return nameless > 1 ? `${PICTURE} ${n}` : PICTURE
  })
}

const SENT: {
  readonly [K in PromptPart['kind']]: (part: Extract<PromptPart, { kind: K }>) => string
} = {
  text: (part) => part.text,
  file: (part) => basename(part.path) + lineSuffix(part.lines),
  folder: (part) => basename(part.path),
  snippet: (part) => part.label,
  context: (part) => part.label,
  image: (part) => part.name ?? PICTURE,
}

/** The same for a part of a sent message. */
export const sentName = (part: PromptPart): string =>
  (SENT[part.kind] as (part: PromptPart) => string)(part)
