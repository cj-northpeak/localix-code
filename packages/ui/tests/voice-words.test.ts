/**
 * The words of a voice: each keeps its identity while it is the same word, whatever the computer
 * changes around it, and the text is always what was said last, on a real engine's own second
 * thoughts and on made-up ones.
 */
import { expect, test } from 'bun:test'
import * as fc from 'fast-check'

import { heard, NO_WORDS, spaced, textOf } from '../src/voice/words.ts'

const ids = (words: ReturnType<typeof heard>) => words.words.map(({ id }) => id)

test('a comma or a capital leaves a word itself, and another word takes its place', () => {
  const first = heard(NO_WORDS, '', 'the sync Q drops')
  const second = heard(first, '', 'The sync queue drops, items')
  expect(ids(second).slice(0, 2)).toEqual(ids(first).slice(0, 2))
  expect(ids(second)[3]).toBe(ids(first)[3])
  expect(second.words[2]).toMatchObject({ text: 'queue', instead: true })
  expect(second.words[4]).toMatchObject({ text: 'items', instead: false, turn: 0 })
})

test('a word reads as sure once it is fixed, or once it has stood', () => {
  let words = heard(NO_WORDS, 'Fixed.', 'maybe')
  expect(words.words.map(({ settled }) => settled)).toEqual([true, false])
  for (let time = 0; time < 3; time += 1) words = heard(words, 'Fixed.', 'maybe')
  expect(words.words.map(({ settled }) => settled)).toEqual([true, true])
})

test('the text is what was said last, however long and however often it changed', () => {
  const word = fc.constantFrom('a', 'b,', 'C', 'queue.', 'привет')
  const step = fc.record({ more: fc.array(word, { maxLength: 30 }), open: fc.array(word) })
  fc.assert(
    fc.property(fc.array(step, { maxLength: 12 }), (steps) => {
      let words = NO_WORDS
      let fixed: string[] = []
      for (const { more, open } of steps) {
        fixed = [...fixed, ...more]
        words = heard(words, fixed.join(' '), open.join(' '))
        expect(textOf(words)).toBe([...fixed, ...open].join(' '))
        expect(new Set(ids(words)).size).toBe(words.words.length)
      }
    }),
  )
})

test('spoken words take the spaces a person would type', () => {
  expect(spaced('two', 'one', '')).toBe(' two')
  expect(spaced('two', 'one ', 'three')).toBe('two ')
  expect(spaced('two', '', ', three')).toBe('two')
  expect(spaced('', 'one', 'two')).toBe('')
})
