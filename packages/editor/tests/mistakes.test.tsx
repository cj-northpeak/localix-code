/**
 * Mistakes as a person meets them: each underlined where it is and marked beside its line; F8 and
 * Shift-F8 walk them, say each over the text and read it out; they keep their place as the text
 * moves, go with the text they were in, and are replaced by the next check. An editor given none
 * has nothing of this.
 */
import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test'
import { act } from 'react'

import type { Mistake } from '../src/index.ts'
import { CodeEditor } from '../src/index.ts'
import { openPage, press, stage } from './support/page.ts'

const page = openPage()
afterAll(() => page.close())

let place = stage()
beforeEach(() => {
  place = stage()
})
afterEach(async () => place.clear())

const nothing = (): void => undefined
const TEXT = 'const a = foo(1)\n\nbar.baz()\nend'
const FOO: Mistake = { line: 1, column: 11, says: "Cannot find name 'foo'." }
const BAZ: Mistake = { line: 3, column: 5, says: "Property 'baz' does not exist." }

let files = 0
const draw = (mistakes: readonly Mistake[] | undefined, text = TEXT) =>
  place.draw(
    <CodeEditor
      id={`mistakes ${files}`}
      path="bot.js"
      text={text}
      mistakes={mistakes}
      onType={nothing}
      onSave={nothing}
    />,
  )
beforeEach(() => void (files += 1))

const underlined = () =>
  Array.from(place.node.querySelectorAll('.lx-mistake')).map((node) => node.textContent)
/** The gutter's marks but the hidden one that gives it its width. */
const marks = () => place.node.querySelectorAll('.lx-mistake-gutter .codicon-error').length - 1
const caret = () => place.view().state.selection.main.head
const described = () => place.node.querySelector('.cm-content')?.getAttribute('aria-description')
const change = (from: number, to: number, insert: string) =>
  act(async () => place.view().dispatch({ changes: { from, to, insert } }))

test('each is underlined over its word and marked beside its line', async () => {
  await draw([BAZ, FOO])
  expect(underlined()).toEqual(['foo', 'baz'])
  expect(marks()).toBe(2)
  expect(described()).toBe('2 mistakes. F8 goes to the next one.')
})

test('F8 walks them round, says each over the text and reads it out; Escape hushes', async () => {
  await draw([BAZ, FOO])
  expect(await press(place.view(), 'F8')).toBe(true)
  expect([caret(), place.said(), place.read()]).toEqual([
    10,
    [FOO.says],
    `Mistake 1 of 2, line 1: ${FOO.says}`,
  ])
  await press(place.view(), 'F8')
  expect([caret(), place.said(), place.read()]).toEqual([
    22,
    [BAZ.says],
    `Mistake 2 of 2, line 3: ${BAZ.says}`,
  ])
  await press(place.view(), 'F8')
  expect(caret()).toBe(10)
  await press(place.view(), 'F8', { shiftKey: true })
  expect(caret()).toBe(22)
  expect(await press(place.view(), 'Escape')).toBe(true)
  expect([caret(), place.said()]).toEqual([22, []])
})

test('the words go as the caret steps on', async () => {
  await draw([FOO])
  await press(place.view(), 'F8')
  expect(place.said()).toHaveLength(1)
  await act(async () => place.view().dispatch({ selection: { anchor: 0 } }))
  expect(place.said()).toEqual([])
})

test('two at one place are said together', async () => {
  await draw([FOO, { ...FOO, says: 'And another.' }])
  await press(place.view(), 'F8')
  expect(place.said()).toEqual([`${FOO.says}And another.`])
  expect(marks()).toBe(1)
})

test('a mistake keeps its text as lines are typed over it, and goes with it', async () => {
  await draw([FOO, BAZ])
  await change(0, 0, '// a line\n')
  expect(underlined()).toEqual(['foo', 'baz'])
  await change(20, 23, '')
  expect([underlined(), marks()]).toEqual([['baz'], 1])
  await draw([])
  expect([underlined(), marks(), described()]).toEqual([[], 0, null])
  expect(await press(place.view(), 'F8')).toBe(false)
})

test('a place past the line’s end or past the text is the nearest there is', async () => {
  await draw([
    { line: 1, column: 99, says: 'past the line' },
    { line: 2, column: 1, says: 'an empty line' },
    { line: 99, column: 1, says: 'past the text' },
    { line: 0, column: 0, says: 'before it' },
  ])
  // The empty line has nothing to underline, and is marked all the same.
  expect(underlined()).toEqual(['const', ')', 'end'])
  expect(marks()).toBe(3)
  await act(async () => place.view().dispatch({ selection: { anchor: 16 } }))
  await press(place.view(), 'F8')
  expect(place.said()).toEqual(['an empty line'])
})

test('what a check says is text, whatever is in it', async () => {
  await draw([{ ...FOO, says: '<img src=x>\nsecond line' }])
  await press(place.view(), 'F8')
  expect(place.said()).toEqual(['<img src=x>\nsecond line'])
  expect(place.node.querySelector('.lx-said img')).toBeNull()
})

test('an editor given no mistakes has no place for them, and leaves F8 alone', async () => {
  await draw(undefined)
  expect(place.node.querySelector('.lx-mistake-gutter')).toBeNull()
  expect(await press(place.view(), 'F8')).toBe(false)
})
