/**
 * What tells two chips apart, when the editor's own steps aside, and the order of the `@` rows.
 * The draft's own order is `draft-text.test.ts`.
 */
import { expect, test } from 'bun:test'

import type { ContextRef, DraftPart, Suggestion } from '@localix-code/contracts'

import { attachedAlready, draftParts, newTo, refKey } from '../src/composer/draft-parts.ts'
import { MARK } from '../src/composer/draft-text.ts'
import { byGroup } from '../src/composer/use-mentions.ts'

const ref = (r: ContextRef): DraftPart => ({ kind: 'ref', ref: r })
const file: ContextRef = { kind: 'file', path: '/w/a.ts', lines: null }
const range: ContextRef = { kind: 'file', path: '/w/a.ts', lines: { start: 1, end: 4 } }
const selection: ContextRef = { kind: 'selection', path: '/w/a.ts', lines: { start: 1, end: 4 } }

test('what is attached already is not new, by whatever name it comes again', () => {
  const held = { text: MARK, parts: [ref(range)] }
  expect(newTo(held, [ref(file), ref(selection), ref(file), { kind: 'text', text: 'x' }])).toEqual([
    ref(file) as never,
  ])
})

test('a selection and a file range over the same lines are one ref', () => {
  expect(refKey(selection)).toBe(refKey(range))
  expect(refKey(file)).not.toBe(refKey(range))
})

test('the implicit ref is sent once when it is attached already, and never alone', () => {
  expect(draftParts({ text: `a ${MARK}`, parts: [ref(range)] }, selection)).toEqual([
    { kind: 'text', text: 'a ' },
    ref(range),
  ])
  expect(draftParts({ text: '   ', parts: [] }, selection)).toEqual([])
})

const row = (path: string, group: Suggestion['group']): Suggestion => ({
  ref: { kind: 'file', path, lines: null },
  scope: null,
  label: path,
  detail: '',
  group,
  icon: 'file',
})

const shown = (rows: readonly Suggestion[]) => byGroup(rows).map((r) => `${r.group}:${r.label}`)

test('the @ rows keep the host order of groups, each group together, each ref once', () => {
  expect(shown([row('/b', 'files'), row('/a', 'editors'), row('/a', 'files')])).toEqual([
    'files:/b',
    'editors:/a',
  ])
  expect(
    shown([row('/a', 'editors'), row('/c', 'context'), row('/r', 'files'), row('/b', 'editors')]),
  ).toEqual(['editors:/a', 'editors:/b', 'context:/c', 'files:/r'])
})

test('the editor chip steps aside when the same lines are attached already', () => {
  const lines = { start: 14, end: 22 }
  const editor: ContextRef = { kind: 'selection', path: '/shop/src/cart.ts', lines }
  const same: DraftPart = {
    kind: 'ref',
    ref: { kind: 'selection', path: '/shop/src/cart.ts', lines },
  }
  const other: DraftPart = {
    kind: 'ref',
    ref: { kind: 'selection', path: '/shop/src/cart.ts', lines: { start: 1, end: 3 } },
  }
  expect(attachedAlready(editor, [same])).toBe(true)
  expect(attachedAlready(editor, [other])).toBe(false)
  expect(attachedAlready(editor, [{ kind: 'text', text: 'x' }])).toBe(false)
  expect(attachedAlready(null, [same])).toBe(false)
})
