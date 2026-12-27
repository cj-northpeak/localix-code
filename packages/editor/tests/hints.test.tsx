/**
 * Help from a host that knows the language: asked once a word and narrowed as it is typed, in the
 * host's order, by typing and by Ctrl-Space; Tab takes the chosen word and is an indent else; F1
 * says what a word is and reads it out; an answer to a text that has changed is dropped; and a host
 * that fails is told, never swallowed.
 */
import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test'
import {
  completionStatus,
  currentCompletions,
  moveCompletionSelection,
} from '@codemirror/autocomplete'
import { act } from 'react'

import type { Hints, Word } from '../src/index.ts'
import { CodeEditor } from '../src/index.ts'
import { openPage, press, stage, until } from './support/page.ts'

const page = openPage()
afterAll(() => page.close())

let place = stage()
let files = 0
beforeEach(() => {
  place = stage()
  files += 1
})
afterEach(async () => place.clear())

const nothing = (): void => undefined
const WORDS: readonly Word[] = [
  { name: 'hold', sort: 'method', says: 'Holds this much from now on.' },
  { name: 'history', sort: 'property', says: null },
  { name: 'atRisk', sort: 'method' },
]

/** A host that answers `words` and `word`, and keeps what it was asked. */
function helper(words: readonly Word[] = WORDS, word: Word | null = WORDS[0] ?? null) {
  const asked: string[] = []
  const hints: Hints = {
    complete: async (text, at) => {
      asked.push(`complete ${text}@${at}`)
      return words
    },
    about: async (text, at) => {
      asked.push(`about ${text}@${at}`)
      return word
    },
  }
  return { asked, hints }
}

const draw = (hints: Hints | undefined, text: string) =>
  place.draw(
    <CodeEditor
      id={`hints ${files}`}
      path="bot.js"
      text={text}
      hints={hints}
      onType={nothing}
      onSave={nothing}
    />,
  )
const text = () => place.view().state.doc.toString()
/** Letters typed at the caret, as the keyboard's input reaches the editor. */
const type = (letters: string) =>
  act(async () => {
    const view = place.view()
    const { head } = view.state.selection.main
    view.dispatch({
      changes: { from: head, insert: letters },
      selection: { anchor: head + letters.length },
      userEvent: 'input.type',
    })
  })
const goTo = (at: number) => act(async () => place.view().dispatch({ selection: { anchor: at } }))
const listed = () => currentCompletions(place.view().state).map((option) => option.label)
/** What stands beside the list of the word chosen in it. */
const info = () => place.node.querySelector('.cm-completionInfo')?.textContent ?? null
const open = () => completionStatus(place.view().state) === 'active'

test('typing after a dot asks once, and the list narrows as the word is typed', async () => {
  const { asked, hints } = helper()
  await draw(hints, 'btc')
  await goTo(3)
  await type('.')
  await until(open, 'the list')
  expect(listed()).toEqual(['hold', 'history', 'atRisk'])
  await type('h')
  await until(() => listed().length === 2, 'the narrower list')
  await type('o')
  await until(() => listed().length === 1, 'the one word')
  expect(asked).toEqual(['complete btc.@4'])
})

test('Ctrl-Space asks where nothing is typed; typing a space or a number does not', async () => {
  const { asked, hints } = helper()
  await draw(hints, 'a = ')
  await goTo(4)
  await type('1 ')
  expect(await press(place.view(), ' ', { ctrlKey: true })).toBe(true)
  await until(open, 'the list')
  expect(asked).toEqual(['complete a = 1 @6'])
})

test('Tab takes the chosen word while the list is open, and indents else', async () => {
  const { hints } = helper()
  await draw(hints, 'btc.')
  await goTo(4)
  await type('h')
  await until(open, 'the list')
  // A key pressed before the list could be seen is not the list's.
  await until(() => moveCompletionSelection(true)(place.view()), 'the list taking keys')
  await press(place.view(), 'Tab')
  expect(text()).toBe('btc.history')
  await goTo(0)
  await press(place.view(), 'Tab')
  expect(text()).toBe('  btc.history')
})

test('the chosen word’s description stands beside the list, and a word without one has none', async () => {
  const { hints } = helper()
  await draw(hints, 'btc.')
  await goTo(4)
  await type('h')
  await until(open, 'the list')
  await until(() => info() !== null, 'the description')
  expect(info()).toBe('Holds this much from now on.')
  await until(() => moveCompletionSelection(true)(place.view()), 'the list taking keys')
  await until(() => info() === null, 'the next word')
})

test('F1 says what the word at the caret is and reads it out', async () => {
  const word = { name: 'hold(size: number): Promise<Held>', sort: 'method', says: 'Holds this.' }
  const { asked, hints } = helper([], word)
  await draw(hints, 'btc.hold(1)')
  await goTo(6)
  expect(await press(place.view(), 'F1')).toBe(true)
  await until(() => place.said().length > 0, 'the word’s card')
  expect(asked).toEqual(['about btc.hold(1)@4'])
  expect(place.said()).toEqual([`${word.name}${word.says}`])
  expect(place.read()).toBe(`${word.name}. ${word.says}`)
  // Highlighted as code: its markup is the highlighter's, the text's own is text.
  expect(
    place.node.querySelector('.lx-said-name .hljs-type, .lx-said-name .hljs-built_in'),
  ).not.toBeNull()
  await press(place.view(), 'Escape')
  expect(place.said()).toEqual([])
})

test('a word nothing is known of says so to who asked', async () => {
  await draw(helper([], null).hints, 'thing')
  await press(place.view(), 'F1')
  await until(() => place.read() !== '', 'the answer')
  expect([place.read(), place.said()]).toEqual(['Nothing is known of this word', []])
})

/** What a person did meanwhile, each enough to drop what they had asked. */
const MEANWHILE = {
  'typed on': () => type('x'),
  'moved the caret': () => goTo(0),
  'had the text changed after the caret': () =>
    act(async () => place.view().dispatch({ changes: { from: 8, insert: ' // more' } })),
} as const

for (const [what, meanwhile] of Object.entries(MEANWHILE))
  test(`an answer that comes when they ${what} is dropped, and nothing is said`, async () => {
    let answer: (word: Word | null) => void = nothing
    const about = () =>
      new Promise<Word | null>((done) => {
        answer = done
      })
    await draw({ complete: async () => [], about }, 'btc.hold')
    await goTo(6)
    await press(place.view(), 'F1')
    await meanwhile()
    await act(async () => answer({ name: 'hold', sort: 'method' }))
    expect([place.said(), place.read()]).toEqual([[], ''])
  })

const refused = () => Promise.reject(new Error('the daemon is gone'))

test('a host that fails is told to the page, and the editor goes on', async () => {
  const told: string[] = []
  // The page's own ear for what nothing caught: true says it was heard.
  const ear = (words: unknown) => told.push(String(words)) > 0
  Object.defineProperty(page, 'onerror', { value: ear, configurable: true })
  try {
    await draw({ complete: refused, about: refused }, 'btc.')
    await press(place.view(), 'F1')
    await until(() => told.length === 1, 'the failed word')
    await goTo(4)
    await type('h')
    await until(() => told.length === 2, 'the failed list')
    expect(told).toEqual(['Error: the daemon is gone', 'Error: the daemon is gone'])
    expect(text()).toBe('btc.h')
  } finally {
    Reflect.deleteProperty(page, 'onerror')
  }
})

test('the host that helps now is the one asked', async () => {
  const first = helper()
  const second = helper()
  await draw(first.hints, 'btc')
  await draw(second.hints, 'btc')
  await goTo(3)
  await type('.')
  await until(open, 'the list')
  expect([first.asked.length, second.asked.length]).toEqual([0, 1])
})

test('an editor given no help lists nothing, and Ctrl-Space and F1 are not its keys', async () => {
  await draw(undefined, 'btc')
  await goTo(3)
  await type('.')
  expect(completionStatus(place.view().state)).toBeNull()
  expect(await press(place.view(), ' ', { ctrlKey: true })).toBe(false)
  expect(await press(place.view(), 'F1')).toBe(false)
})
