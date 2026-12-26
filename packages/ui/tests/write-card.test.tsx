/**
 * The card over another app as a person has it: shown at its own size as each thing it is at comes,
 * with the keyboard only once it is open; Return, the digits, Tab and a click on a word doing what
 * they say; a language kept for the next text; and a card closed holding nothing of its text.
 */
import { afterAll, afterEach, expect, test } from 'bun:test'
import { MotionGlobalConfig } from 'motion/react'
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { createRoot } from 'react-dom/client'

import { preferences, setPreference } from '../src/lib/preferences.ts'
import { WriteCard } from '../src/write/write-card.tsx'
import type { WriteTold } from '../src/write/write-port.ts'
import { openPage, typeInto } from './support/page.ts'
import { fakeWrite } from './support/write.ts'

const page = openPage()
MotionGlobalConfig.skipAnimations = true
// The page lays nothing out: the card is given a size of its own.
page.HTMLElement.prototype.getBoundingClientRect = () => new page.DOMRect(0, 0, 443.2, 120.5)
afterAll(() => page.close())

let root: Root | null = null
afterEach(async () => {
  await act(async () => root?.unmount())
  document.body.innerHTML = ''
  setPreference('translateInto', 'en')
})

async function card() {
  const shell = fakeWrite()
  const node = document.createElement('div')
  document.body.append(node)
  root = createRoot(node)
  await act(async () => root?.render(<WriteCard port={shell.port.card} />))
  return { ...shell, node, told: (told: WriteTold) => act(async () => shell.tell(told)) }
}

const key = (name: string, more: Readonly<Record<string, unknown>> = {}) =>
  act(async () => {
    const on = document.activeElement ?? document.body
    const init = { key: name, bubbles: true, cancelable: true, ...more }
    on.dispatchEvent(new page.KeyboardEvent('keydown', init) as unknown as Event)
  })
const button = (node: HTMLElement, words: string) =>
  [...node.querySelectorAll<HTMLElement>('button, [role="button"]')].find((each) =>
    (each.getAttribute('aria-label') ?? each.textContent ?? '').startsWith(words),
  )

const TYPED: WriteTold = { kind: 'opened', text: 'teh cat', app: 'Notes', mode: 'correct' }
const CORRECTED: WriteTold = {
  kind: 'heard',
  event: {
    kind: 'corrected',
    pieces: [
      { typed: 'teh', put: 'the' },
      { typed: ' cat', put: ' cat' },
    ],
  },
}
const EMPTY: WriteTold = { kind: 'opened', text: '', app: 'Mail', mode: 'reply' }
const REPLIED: WriteTold = {
  kind: 'heard',
  event: { kind: 'replied', replies: ['Yes', 'No', 'Later'] },
}

test('it is shown as it comes to be, and has the keyboard only once it is open', async () => {
  const { node, told, of } = await card()
  expect(of('size')).toEqual([])
  await told(TYPED)
  expect(node.textContent).toContain('Checking…')
  expect(of('size')).toEqual([[{ width: 444, height: 121, keys: false }]])
  await told(CORRECTED)
  expect(of('size').at(-1)).toEqual([{ width: 444, height: 121, keys: true }])
  expect(document.activeElement?.getAttribute('aria-label')).toBe('Describe a change')
  // The next text at the same size is shown all the same.
  await told(TYPED)
  expect(of('size')).toHaveLength(3)
})

test('a click gives a word back, and Return puts the text in once', async () => {
  const { node, told, of } = await card()
  await told(TYPED)
  await told(CORRECTED)
  await act(async () => button(node, 'the. You typed “teh”')?.click())
  expect(button(node, 'teh. Click to correct it to “the”')).toBeDefined()
  await key('Enter')
  await key('Enter')
  expect(of('put')).toEqual([['teh cat', 'instead']])
  expect(of('leave')).toHaveLength(1)
  expect(node.textContent).toBe('')
})

test('a digit and the arrows choose a reply, a click puts one in', async () => {
  const { node, told, of } = await card()
  await told(EMPTY)
  await told(REPLIED)
  const marked = () => node.querySelector('[data-marked] .lx-choice-label')?.textContent
  expect(marked()).toBe('Yes')
  await key('3')
  expect(marked()).toBe('Later')
  await key('ArrowDown')
  expect(marked()).toBe('Yes')
  await act(async () => button(node, '2')?.click())
  expect(of('put')).toEqual([['No', 'instead']])
})

test('words in the field ask for a change by Return', async () => {
  const { node, told, of } = await card()
  await told(EMPTY)
  await told(REPLIED)
  const field = node.querySelector('textarea')
  if (field === null) throw new Error('no field')
  await act(async () => typeInto(field, '2 pm suits me'))
  expect(node.querySelector('[data-marked]')).toBeNull()
  expect(button(node, 'Change')).toBeDefined()
  await key('Enter')
  expect(of('change')).toEqual([[{ kind: 'reply' }, '2 pm suits me']])
  expect(of('put')).toEqual([])
  expect(field.value).toBe('')
})

test('Tab goes to the translation, whose language is chosen there and kept', async () => {
  const { node, told, of } = await card()
  await told({ ...TYPED, text: 'You have teh cat' })
  await told(CORRECTED)
  await key('Tab')
  expect(node.textContent).toContain('Translating…')
  await act(async () => button(node, 'Translate to')?.click())
  const french = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (each) => each.textContent === 'French',
  )
  await act(async () => french?.click())
  expect(of('ask').at(-1)).toEqual([
    { kind: 'translate', into: 'French' },
    'You have teh cat',
    false,
  ])
  expect(preferences().translateInto).toBe('fr')
  expect(document.activeElement?.tagName).toBe('TEXTAREA')
})

test('Escape in the open menu shuts the menu alone', async () => {
  const { node, told, of } = await card()
  await told({ ...TYPED, mode: 'translate' })
  await told({ kind: 'heard', event: { kind: 'translated', text: 'η γάτα' } })
  await act(async () => button(node, 'Translate to')?.click())
  await key('Escape')
  expect(of('leave')).toEqual([])
  expect(node.querySelector('[aria-expanded="true"]')).toBeNull()
  await key('Escape')
  expect(of('leave')).toHaveLength(1)
})

test('closed by the shell, nothing of the text is left on it', async () => {
  const { node, told, of } = await card()
  await told(TYPED)
  await told(CORRECTED)
  await told({ kind: 'closed' })
  expect(node.textContent).toBe('')
  expect(of('leave')).toEqual([])
})
