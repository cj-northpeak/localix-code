/**
 * The words of a voice as they are drawn while it is heard: each keeps its identity for as long as
 * it is the same word, so one that comes plays its arrival once, one the computer thinks better of
 * is exchanged in its place, and one that only gets a comma stays as it is. Pure.
 */

interface HeardWord {
  /** Stays with the word while it is the same one. */
  readonly id: number
  readonly text: string
  /** It will not change any more, or has stood long enough to read as sure. */
  readonly settled: boolean
  /** How many times in a row the computer has said it. */
  readonly stood: number
  /** It took the place of another word, rather than coming after the last. */
  readonly instead: boolean
  /** Its turn among those that came with it. */
  readonly turn: number
}

export interface HeardWords {
  /** Words long settled, as plain text: a long message is not a node a word. */
  readonly past: string
  readonly words: readonly HeardWord[]
  readonly next: number
}

export const NO_WORDS: HeardWords = { past: '', words: [], next: 0 }

/** How many words stay nodes of their own: more than a glance holds, and than ever change. */
const KEPT = 40

/** Said this many times in a row, a word is drawn as sure: the computer fixes words only as a
 *  sentence ends, and a line all in the soft ink until then reads as if nothing were heard. */
const SURE = 4

const split = (text: string): string[] => (text === '' ? [] : text.split(' '))

/** The word itself, without its case and the signs around it. */
const bare = (word: string): string => word.toLowerCase().replaceAll(/[^\p{L}\p{N}]/gu, '')

/** `before` after the computer said `fixed` and, after it, `open`. */
export function heard(before: HeardWords, fixed: string, open: string): HeardWords {
  const sure = split(fixed)
  const all = [...sure, ...split(open)]
  const gone = split(before.past).length
  let { next } = before
  let turn = 0
  const words = all.slice(gone).map((text, at): HeardWord => {
    const was = before.words[at]
    const same = was !== undefined && bare(was.text) === bare(text)
    const stood = same ? was.stood + 1 : 1
    const settled = gone + at < sure.length || stood >= SURE
    if (same) return { ...was, text, settled, stood }
    const word = { id: next, text, settled, stood, instead: was !== undefined, turn }
    next += 1
    if (was === undefined) turn += 1
    return word
  })
  const old = Math.max(0, Math.min(words.length - KEPT, sure.length - gone))
  if (old === 0) return { past: before.past, words, next }
  const past = [...split(before.past), ...words.slice(0, old).map((word) => word.text)].join(' ')
  return { past, words: words.slice(old), next }
}

/** The whole text as it stands. */
export const textOf = ({ past, words }: HeardWords): string =>
  [...split(past), ...words.map((word) => word.text)].join(' ')

/** `said` as it goes between `before` and `after`: a space where a person would type one. */
export function spaced(said: string, before: string, after: string): string {
  if (said === '') return ''
  const lead = /(?:^|\s)$/.test(before) ? '' : ' '
  const tail = after === '' || /^[\s.,;:!?)\]}…]/.test(after) ? '' : ' '
  return lead + said + tail
}

/** What a voice may be told ahead: so many names, each so long. */
const LIKELY = 64

/** `names` as the computer takes them, the first ones where there are too many. */
export const likelyOf = (names: readonly string[]): readonly string[] =>
  [...new Set(names.map((name) => Array.from(name.trim()).slice(0, LIKELY).join('').trim()))]
    .filter((name) => name !== '')
    .slice(0, LIKELY)
