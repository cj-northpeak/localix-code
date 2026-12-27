/**
 * The code editor and the difference alone (`?editor=<state>`, `packages/editor`), over the whole
 * frame, each state reached as a person reaches it: by its keys and by typing. What the host gives
 * is made up (`editor-text.ts`): no check runs and no language answers.
 */
import type { CodeEditorProps } from '@localix-code/editor'
import { CodeEditor, Difference } from '@localix-code/editor'
import { onMac } from '@localix-code/ui/catalog'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { createRoot } from 'react-dom/client'

import { CHANGED, HINTS, LONG_MISTAKE, longScript, MISTAKES, SCRIPT } from './editor-text.ts'
import { drawn } from './frame.tsx'

/** What a person does next, in the part that has the focus: a key or a chord, letters typed, or a
 *  wait for what the last step brings (a selector). */
type Step =
  | { readonly key: string; readonly mod?: true; readonly alt?: true }
  | { readonly type: string }
  | { readonly see: string }

interface EditorState {
  readonly label: string
  readonly draw: () => ReactNode
  readonly steps?: readonly Step[]
}

type Given = Partial<Pick<CodeEditorProps, 'text' | 'mistakes' | 'hints' | 'show' | 'path'>>

/** The editor of a text it keeps, as a host keeps one. */
function Editing(given: Given) {
  const [text, setText] = useState(given.text ?? SCRIPT)
  return (
    <CodeEditor path="house.js" {...given} text={text} onType={setText} onSave={() => undefined} />
  )
}

/** A script stopped at a word, its dot not typed yet. */
const BEGUN = 'const house = await connect()\nconst room = house.room()\nroom'
/** The list of words, standing. */
const LISTED = '.cm-tooltip-autocomplete'
const F8: Step = { key: 'F8' }
const FIND: Step = { key: 'f', mod: true }
/** The caret's line in the script: the one that reads the temperature. */
const READING = { start: 11, end: 11 } as const

const STATES: Readonly<Record<string, EditorState>> = {
  text: { label: 'A script', draw: () => <Editing /> },
  selection: { label: 'Lines selected', draw: () => <Editing show={{ start: 10, end: 15 }} /> },
  empty: { label: 'No text yet', draw: () => <Editing text="" /> },
  find: { label: 'Find', draw: () => <Editing />, steps: [FIND, { type: 'room' }] },
  line: {
    label: 'Go to Line',
    draw: () => <Editing />,
    steps: [{ key: 'g', mod: true, alt: true }],
  },
  checked: { label: 'Checked, no mistakes', draw: () => <Editing mistakes={[]} hints={HINTS} /> },
  mistakes: { label: 'Mistakes', draw: () => <Editing mistakes={MISTAKES} hints={HINTS} /> },
  'mistake-said': {
    label: 'A mistake said',
    draw: () => <Editing mistakes={MISTAKES} />,
    steps: [F8],
  },
  'mistake-long': {
    label: 'A mistake with much to say',
    draw: () => <Editing mistakes={LONG_MISTAKE} />,
    steps: [F8],
  },
  words: {
    label: 'The words that may stand here',
    draw: () => <Editing text={BEGUN} hints={HINTS} show={{ start: 3, end: 3 }} />,
    steps: [{ key: 'ArrowRight' }, { type: '.' }, { see: LISTED }],
  },
  'words-typed': {
    label: 'The words, narrowed',
    draw: () => <Editing text={BEGUN} hints={HINTS} show={{ start: 3, end: 3 }} />,
    steps: [
      { key: 'ArrowRight' },
      { type: '.' },
      { see: LISTED },
      { type: 'o' },
      { see: '.cm-completionMatchedText' },
    ],
  },
  word: {
    label: 'What a word is',
    draw: () => <Editing hints={HINTS} show={READING} />,
    steps: [
      { key: 'ArrowRight' },
      { key: 'ArrowLeft' },
      { key: 'ArrowLeft' },
      { key: 'ArrowLeft' },
      { key: 'F1' },
    ],
  },
  long: {
    label: 'Five thousand lines',
    draw: () => <Editing text={longScript(5000)} mistakes={MISTAKES} hints={HINTS} />,
  },
  difference: {
    label: 'A difference',
    draw: () => <Difference path="house.js" before={SCRIPT} after={CHANGED} />,
  },
  'difference-short': {
    label: 'A difference in a short box',
    draw: () => (
      <Difference path="house.js" before={longScript(40)} after={longScript(60)} whole={false} />
    ),
  },
  'difference-new': {
    label: 'A new text, longer than is drawn at once',
    draw: () => <Difference path="house.js" before="" after={longScript(1200)} />,
  },
  'difference-far': {
    label: 'A difference far down',
    draw: () => (
      <Difference
        path="house.js"
        before={longScript(1400)}
        after={longScript(1400).replace('value1201 ', 'renamed ')}
      />
    ),
  },
  'difference-none': {
    label: 'Two texts that are the same',
    draw: () => <Difference path="house.js" before={SCRIPT} after={SCRIPT} />,
  },
}

/** One step in the part that has the focus, as the keyboard makes it. */
function take(step: Step): Promise<void> | void {
  if ('see' in step) return comes(() => document.querySelector(step.see) !== null)
  if ('type' in step) {
    // The page's own typing: the editor and a field hear it as a person's.
    return void document.execCommand('insertText', false, step.type)
  }
  const mac = onMac()
  const mod = step.mod === true ? { metaKey: mac, ctrlKey: !mac } : {}
  const held = { ...mod, altKey: step.alt === true }
  const at = document.activeElement ?? document.body
  return void at.dispatchEvent(
    new KeyboardEvent('keydown', { key: step.key, ...held, bubbles: true, cancelable: true }),
  )
}

/** Waits until `ready`, looking once at each change of the page. */
async function comes(ready: () => boolean): Promise<void> {
  if (ready()) return
  await new Promise<void>((done) => {
    const watch = new MutationObserver(() => {
      if (!ready()) return
      watch.disconnect()
      done()
    })
    watch.observe(document.body, { subtree: true, childList: true, attributes: true })
  })
}

/** Puts the caret in the editor and takes the steps, then says the frame is ready. */
async function play(steps: readonly Step[]): Promise<void> {
  await comes(() => document.querySelector('.cm-content, .lx-difference') !== null)
  const text = document.querySelector<HTMLElement>('.cm-content')
  if (text !== null) {
    // The language's colours have come: what is measured is what stays.
    if ((text.textContent ?? '') !== '')
      await comes(() => text.querySelector('.cm-line span[class]') !== null)
    if (steps.length > 0) text.focus()
  }
  for (const step of steps) {
    await drawn()
    await take(step)
  }
  await drawn()
  document.documentElement.dataset['pressed'] = ''
}

export function drawEditor(root: HTMLElement, name: string): void {
  root.className = 'lx-ground catalog-editor'
  const state = STATES[name]
  createRoot(root).render(state ? state.draw() : <p>No state {name}.</p>)
  if (state) void play(state.steps ?? [])
}

export const EDITOR_STATES: readonly (readonly [string, string])[] = Object.entries(STATES).map(
  ([name, { label }]) => [name, label] as const,
)
