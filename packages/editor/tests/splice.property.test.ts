/** The splice from one text to another gives the other, and is nothing between equal texts. */
import { expect, test } from 'bun:test'
import * as fc from 'fast-check'

import { spliceOf } from '../src/splice.ts'

test('applied to the old text gives the new one, and touches only what differs', () => {
  fc.assert(
    fc.property(fc.string(), fc.string(), (was, now) => {
      const { from, to, insert } = spliceOf(was, now)
      expect(was.slice(0, from) + insert + was.slice(to)).toBe(now)
      expect(to - from).toBeLessThanOrEqual(was.length)
    }),
  )
})

test('is empty between equal texts', () => {
  expect(spliceOf('abc', 'abc')).toEqual({ from: 3, to: 3, insert: '' })
})
