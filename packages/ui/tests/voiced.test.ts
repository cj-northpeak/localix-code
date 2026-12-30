/** What goes to the computer of a microphone that is open while an agent works: a voice, and no silence. */
import { expect, test } from 'bun:test'

import { Voiced } from '../src/voice/voiced.ts'

function hears(levels: readonly number[]): readonly string[] {
  const went: string[] = []
  const voiced = new Voiced((piece) => went.push(piece))
  for (const [at, level] of levels.entries()) voiced.piece(String(at), level)
  return went
}
const quiet = (count: number, level = 0.1): readonly number[] =>
  Array.from({ length: count }, () => level)

test('a quiet room sends nothing, and a word goes with what is round it, in order', () => {
  expect(hears(quiet(500))).toEqual([])
  const went = hears([...quiet(100), 0.6, 0.7, ...quiet(100)])
  expect([went[0], went.length]).toEqual(['90', 31])
  expect(went).toEqual(went.toSorted((a, b) => Number(a) - Number(b)))
})

test('a noisy room is a room after a while, and a voice in it is still one', () => {
  const noisy = quiet(600, 0.4)
  expect(hears([...quiet(10), ...noisy, ...noisy]).length).toBeLessThan(300)
  expect(hears([...noisy, 0.7, ...noisy]).length).toBe(30)
})

test('who speaks from the first moment is heard from the first gap between their words', () => {
  expect(hears([0.7, 0.7, 0.2, 0.7, ...quiet(3)])[0]).toBe('0')
})

test('one word said from the first moment goes, once it is quiet after it', () => {
  const went = hears([0.7, 0.7, 0.7, 0.7, 0.7, ...quiet(30)])
  expect([went.slice(0, 6), went.length]).toEqual([['0', '1', '2', '3', '4', '5'], 25])
  // One that fades out does too.
  expect(hears([0.7, 0.65, 0.58, 0.5, 0.42, 0.3, ...quiet(30)])[0]).toBe('0')
})
