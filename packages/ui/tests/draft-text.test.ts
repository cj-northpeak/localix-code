/**
 * A message with things attached among its words: each stands where it was put, the words and the
 * things stay in step through every edit, and what a prompt sends is read in the order it is seen.
 */
import { expect, test } from 'bun:test'

import type { ContextRef, DraftPart } from '@localix-code/contracts'

import { draftParts, insertParts } from '../src/composer/draft-parts.ts'
import type { Standing } from '../src/composer/draft-text.ts'
import { inStep, MARK, placeAt, placeLast, withoutParts } from '../src/composer/draft-text.ts'
import type { Draft } from '../src/host.tsx'
import { EMPTY_DRAFT } from '../src/host.tsx'
import { savedState } from '../src/page/saved.ts'

const file = (path: string): Standing => ({ kind: 'ref', ref: { kind: 'file', path, lines: null } })
const picture = (name: string): Standing => ({
  kind: 'image',
  mime: 'image/png',
  data: `data of ${name}`,
  name,
})
const text = (words: string): DraftPart => ({ kind: 'text', text: words })
const cart = file('/w/cart.ts')
const before = picture('before.png')
const after = picture('after.png')

const name = (part: DraftPart | undefined): string => {
  if (part === undefined || 'text' in part) return '?'
  return 'data' in part ? (part.name ?? '') : ('path' in part.ref && part.ref.path) || '?'
}

/** The draft as it reads, each thing attached by its name in brackets. */
const read = (draft: Draft): string => {
  let at = 0
  return draft.text.replaceAll(MARK, () => `[${name(draft.parts[at++])}]`)
}

const type = (draft: Draft & { caret?: number }, words: string) => {
  const at = draft.caret ?? draft.text.length
  const now = draft.text.slice(0, at) + words + draft.text.slice(at)
  return { ...draft, text: now, caret: at + words.length }
}
const put = (draft: Draft & { caret?: number }, part: Standing) => {
  const at = draft.caret ?? draft.text.length
  return placeAt(draft, { from: at, to: at }, [part])
}

test('what is attached stands at the caret, and the agent reads it there', () => {
  let draft = type({ ...EMPTY_DRAFT }, 'Make')
  draft = type(put(draft, before), 'look like')
  draft = type(put(draft, after), 'in')
  draft = put(draft, cart)
  expect(read(draft)).toBe('Make [before.png] look like [after.png] in [/w/cart.ts] ')
  expect(draftParts(draft, null)).toEqual([
    text('Make '),
    before,
    text(' look like '),
    after,
    text(' in '),
    cart,
  ])
})

test('put into the middle it takes its place among the others', () => {
  const draft = type(placeLast({ text: 'Fix', parts: [] }, [cart]), 'soon')
  const next = placeAt(draft, { from: 3, to: 3 }, [before])
  expect(read(next)).toBe('Fix [before.png] [/w/cart.ts] soon')
  expect(next.parts).toEqual([before, cart])
  // The caret goes past the space that was there, to where the next word is typed.
  expect(next.text.slice(next.caret)).toBe(`${MARK} soon`)
})

test('a typed word is given up for what it named, and what a selection held goes with it', () => {
  const typed = { text: 'see @ca, please', parts: [] }
  expect(read(placeAt(typed, { from: 4, to: 7 }, [cart]))).toBe('see [/w/cart.ts], please')
  const both = placeLast(EMPTY_DRAFT, [before, after])
  expect(placeAt(both, { from: 0, to: both.text.length }, [cart]).parts).toEqual([cart])
})

test('one taken out leaves the words as they were before it', () => {
  const draft = type(placeLast({ text: 'See', parts: [] }, [cart]), 'now')
  const out = withoutParts(draft, (part) => part === cart)
  expect(read(out)).toBe('See now')
  expect(out.parts).toEqual([])
  expect(withoutParts(draft, () => false)).toBe(draft)
})

test('things alone are sent, a blank is not, and the editor goes last', () => {
  const editor: ContextRef = { kind: 'file', path: '/w/open.ts', lines: null }
  expect(draftParts(placeLast(EMPTY_DRAFT, [cart]), null)).toEqual([cart])
  expect(draftParts({ text: '  \n', parts: [] }, editor)).toEqual([])
  const draft = placeLast({ text: '/review', parts: [] }, [cart])
  expect(draftParts(draft, editor)).toEqual([text('/review '), cart, { kind: 'ref', ref: editor }])
  // What is open stands a space from the last word, not run into it.
  expect(draftParts({ text: 'why here?', parts: [] }, editor)).toEqual([
    text('why here? '),
    { kind: 'ref', ref: editor },
  ])
})

test('a message taken back stands on its own line as it was written, twice the same file too', () => {
  const sent = [text('Compare '), cart, text(' with '), before, text(', then read '), cart]
  const draft = insertParts({ text: 'half a thought ', parts: [] }, sent)
  expect(read(draft)).toBe(
    'half a thought\nCompare [/w/cart.ts] with [before.png], then read [/w/cart.ts] ',
  )
  expect(draft.caret).toBe(draft.text.length)
  // Sent again, it is the same message.
  expect(draftParts(insertParts(EMPTY_DRAFT, sent), null)).toEqual(sent)
})

test('what an app adds beside the words is attached once, after them', () => {
  const once = insertParts({ text: 'look', parts: [] }, [cart, cart])
  expect(read(once)).toBe('look [/w/cart.ts] ')
  expect(insertParts(once, [cart]).text).toBe(once.text)
})

test('a draft kept by an older page opens with what it held after its words', () => {
  const kept = savedState({
    route: null,
    drafts: { a: { text: 'why?', parts: [cart, { kind: 'text', text: 'no' }, before] } },
  })
  expect(read(kept?.drafts['a'] ?? EMPTY_DRAFT)).toBe('why? [/w/cart.ts] [before.png] ')
  const now = placeLast({ text: 'why?', parts: [] }, [cart])
  expect(inStep(now)).toBe(now)
  expect(inStep({ text: `a${MARK}b${MARK}`, parts: [cart] }).text).toBe(`a${MARK}b`)
})
