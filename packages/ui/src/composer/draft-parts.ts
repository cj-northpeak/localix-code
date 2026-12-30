/**
 * What goes into the composer's draft and what comes out of it: chips told apart, the host's
 * inserts folded in, and what a prompt sends, `DraftPart[]` in the order the person sees them
 * (`draft-text.ts`), so what is said beside a file or a picture is read beside it. The implicit
 * editor chip is no word of the person's: it goes last, when they kept it. Pure, so the whole
 * model is tested without a page.
 */
import type { ContextRef, DraftPart, Lines, PageTarget } from '@localix-code/contracts'

import type { Draft, Signal } from '../host.tsx'
import type { Placed, Standing } from './draft-text.ts'
import { piecesOf, placeLast, stands } from './draft-text.ts'

/** What of an insert is kept in a draft. */
export type Insert = Pick<Extract<Signal, { type: 'insert' }>, 'parts' | 'back'>

const range = (lines: Lines | null): string => (lines ? `:${lines.start}-${lines.end}` : '')

/** A live page as a key: the window's page by its id, a Chrome tab by its number. */
const TARGET_KEYS: {
  readonly [K in PageTarget['kind']]: (target: Extract<PageTarget, { kind: K }>) => string
} = {
  internal: (target) => `internal:${target.id}`,
  chrome: (target) => `chrome:${target.tab}`,
}

const targetKey = (target: PageTarget | null): string =>
  target === null ? 'none' : (TARGET_KEYS[target.kind] as (target: PageTarget) => string)(target)

const REF_KEYS: {
  readonly [K in ContextRef['kind']]: (ref: Extract<ContextRef, { kind: K }>) => string
} = {
  file: (ref) => `file:${ref.path}${range(ref.lines)}`,
  folder: (ref) => `folder:${ref.path}`,
  selection: (ref) => `file:${ref.path}${range(ref.lines)}`,
  symbol: (ref) => `symbol:${ref.path}:${ref.name}${range(ref.lines)}`,
  problems: (ref) => `problems:${ref.path ?? ''}`,
  terminal: (ref) => `terminal:${ref.terminal}`,
  changes: (ref) => `changes:${ref.folder}:${ref.scope}`,
  commit: (ref) => `commit:${ref.folder}:${ref.hash}`,
  branch: (ref) => `branch:${ref.folder}:${ref.base}:${ref.label}`,
  session: (ref) => `session:${ref.session}`,
  issue: (ref) => `issue:${ref.repo}#${ref.number}`,
  pull: (ref) => `pull:${ref.repo}#${ref.number}`,
  page: (ref) => `page:${targetKey(ref.target)}:${ref.url}`,
  element: (ref) => `element:${ref.id}`,
  card: (ref) => `card:${ref.card}`,
  view: (ref) => `view:${ref.at}`,
  kept: (ref) => `kept:${ref.source}:${ref.label}:${ref.text}`,
}

/** What tells two refs apart: a selection and a file range over the same lines are one. */
export function refKey(ref: ContextRef): string {
  const key = REF_KEYS[ref.kind] as (ref: ContextRef) => string
  return key(ref)
}

const PART_KEYS: {
  readonly [K in DraftPart['kind']]: (part: Extract<DraftPart, { kind: K }>) => string
} = {
  text: (part) => `text:${part.text}`,
  ref: (part) => refKey(part.ref),
  image: (part) => `image:${part.name ?? ''}:${part.data.length}:${part.data.slice(0, 32)}`,
}

function partKey(part: DraftPart): string {
  const key = PART_KEYS[part.kind] as (part: DraftPart) => string
  return key(part)
}

/** What of `more` the draft does not hold yet, each once; words are no part of it. */
export function newTo(draft: Draft, more: readonly DraftPart[]): readonly Standing[] {
  const seen = new Set(draft.parts.map(partKey))
  return more.filter(stands).filter((part) => {
    const key = partKey(part)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** Whether `more` is a message, words and what stands among them, or only things to attach. */
export const hasWords = (more: readonly DraftPart[]): boolean => more.some((part) => !stands(part))

/** Two pieces of a message side by side, with the space or the line that keeps them apart. */
function joined(before: string, words: string, afterWords: boolean): string {
  if (before === '') return words
  if (afterWords) return `${before}\n${words}`
  return /^[\p{L}\p{N}]/u.test(words) ? `${before.trimEnd()} ${words}` : before.trimEnd() + words
}

/**
 * The host's insert after what the draft holds: things to attach, each once; a message on a line
 * of its own, whole, each of its attachments where it stood among its words.
 */
export function insertParts(draft: Draft, parts: readonly DraftPart[]): Placed {
  if (!hasWords(parts)) {
    const fresh = newTo(draft, parts)
    return fresh.length === 0 ? { ...draft, caret: draft.text.length } : placeLast(draft, fresh)
  }
  const kept = draft.text.trimEnd()
  let message: Draft = { text: '', parts: [] }
  let afterWords = false
  for (const part of parts) {
    if (stands(part)) message = placeLast(message, [part])
    else message = { ...message, text: joined(message.text, part.text, afterWords) }
    afterWords = !stands(part)
  }
  const text = kept === '' ? message.text : `${kept}\n${message.text}`
  return { ...draft, text, parts: [...draft.parts, ...message.parts], caret: text.length }
}

/** The insert `signal` in the draft, with why its words came back when they say it. */
export function inserted(draft: Draft, { parts, back }: Insert): Placed {
  const next = insertParts(draft, parts)
  return back && back.said !== null ? { ...next, said: back.said } : next
}

/** Whether the editor's chip names what an attached chip already does: then only that one shows. */
export function attachedAlready(implicit: ContextRef | null, parts: readonly DraftPart[]): boolean {
  if (implicit === null) return false
  const key = refKey(implicit)
  return parts.some((part) => 'ref' in part && refKey(part.ref) === key)
}

/**
 * What a prompt sends: the draft piece by piece as it is read, the blank at its ends let go, then
 * the implicit ref, when kept and not attached already, a space from the last word. Empty when
 * there is nothing.
 */
export function draftParts(draft: Draft, implicit: ContextRef | null): DraftPart[] {
  const pieces = piecesOf({ ...draft, text: draft.text.trim() })
  if (pieces.length === 0) return []
  const extra = implicit !== null && !attachedAlready(implicit, draft.parts)
  if (!extra) return pieces
  const last = pieces.at(-1)
  const words = last !== undefined && !stands(last) ? [{ ...last, text: `${last.text} ` }] : null
  return [
    ...(words === null ? pieces : [...pieces.slice(0, -1), ...words]),
    { kind: 'ref', ref: implicit },
  ]
}

/** Whether `part` is a comment on an element of a page. */
export const isComment = (
  part: DraftPart,
): part is Extract<DraftPart, { kind: 'ref' }> & {
  readonly ref: Extract<ContextRef, { kind: 'element' }>
} => 'ref' in part && 'element' in part.ref

/** The number the comment at `index` has on its page, as the page shows it; null for any other. */
export function commentNumber(parts: readonly DraftPart[], index: number): number | null {
  const own = parts[index]
  if (own === undefined || !isComment(own)) return null
  const page = targetKey(own.ref.page.target)
  return parts
    .slice(0, index + 1)
    .filter((part) => isComment(part) && targetKey(part.ref.page.target) === page).length
}
