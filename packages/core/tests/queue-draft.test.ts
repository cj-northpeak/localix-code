/**
 * A queued prompt taken back into the field: words, files, folders, snippets and images come
 * back as the draft's, and context the editor gathered at send with its text.
 */
import { expect, test } from 'bun:test'

import { draftOf } from '../src/queue-draft.ts'

test('words and what has a chip come back', () => {
  expect(
    draftOf([
      { kind: 'text', text: 'fix it' },
      { kind: 'file', path: '/w/a.ts', lines: null },
      { kind: 'folder', path: '/w/src' },
      {
        kind: 'snippet',
        path: '/w/b.ts',
        lines: { start: 3, end: 9 },
        text: 'x',
        label: 'b.ts:3-9',
      },
      { kind: 'image', mime: 'image/png', data: 'AAA', name: null },
    ]),
  ).toEqual([
    { kind: 'text', text: 'fix it' },
    { kind: 'ref', ref: { kind: 'file', path: '/w/a.ts', lines: null } },
    { kind: 'ref', ref: { kind: 'folder', path: '/w/src' } },
    { kind: 'ref', ref: { kind: 'selection', path: '/w/b.ts', lines: { start: 3, end: 9 } } },
    { kind: 'image', mime: 'image/png', data: 'AAA', name: null },
  ])
})

test('gathered context comes back with its text', () => {
  expect(
    draftOf([
      { kind: 'text', text: 'why?' },
      { kind: 'context', source: 'problems', label: 'Problems', text: 'a.ts:1:1 error', ref: null },
    ]),
  ).toEqual([
    { kind: 'text', text: 'why?' },
    {
      kind: 'ref',
      ref: {
        kind: 'kept',
        source: 'problems',
        label: 'Problems',
        text: 'a.ts:1:1 error',
        ref: null,
      },
    },
  ])
})
