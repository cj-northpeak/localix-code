/** The lines a selection covers: none for a caret; one that ends at a line's start leaves it out. */
import { expect, test } from 'bun:test'

import { linesOf } from '../src/lines.ts'

const TEXT = 'one\ntwo\nthree\n'

/** The line holding `offset` of TEXT, as the editor's document gives it. */
function lineAt(offset: number) {
  const starts = TEXT.split('\n').reduce<number[]>(
    (all, line) => [...all, (all.at(-1) ?? 0) + line.length + 1],
    [0],
  )
  const index = starts.findLastIndex((start) => start <= offset)
  return { number: index + 1, from: starts[index] ?? 0 }
}

test('a caret selects no lines; a selection its lines, the one it ends at the start of left out', () => {
  expect(linesOf(5, 5, lineAt)).toBeNull()
  expect(linesOf(1, 2, lineAt)).toEqual({ start: 1, end: 1 })
  expect(linesOf(0, 9, lineAt)).toEqual({ start: 1, end: 3 })
  expect(linesOf(0, 8, lineAt)).toEqual({ start: 1, end: 2 })
})
