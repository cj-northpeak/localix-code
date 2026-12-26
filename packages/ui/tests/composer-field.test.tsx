/**
 * The composer's field as a person uses it: what they attach stands in their words where the caret
 * is and goes to the agent there; one Backspace takes it out and an undo brings it back; a copied
 * stretch keeps what stood in it; a file on its way holds its place while they type; what comes
 * from elsewhere never takes what was typed.
 */
import { afterAll, afterEach, expect, test } from 'bun:test'
import { deleteCharBackward, redo, undo } from '@codemirror/commands'
import { EditorView } from '@codemirror/view'
import type { Attaching, DraftPart, Intent, SessionView } from '@localix-code/contracts'
import { sessionId } from '@localix-code/contracts'
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { createRoot } from 'react-dom/client'

import { ComposerField } from '../src/composer/composer-field.tsx'
import { MARK } from '../src/composer/draft-text.ts'
import { useComposer } from '../src/composer/use-composer.ts'
import type { Draft } from '../src/host.tsx'
import { HostProvider } from '../src/host.tsx'
import { createPageStore } from '../src/page/store.ts'
import { openPage } from './support/page.ts'

const page = openPage()
globalThis.requestAnimationFrame = (run) => page.requestAnimationFrame(run) as unknown as number
globalThis.cancelAnimationFrame = (at) => page.cancelAnimationFrame(at as never)
const realMatch = globalThis.matchMedia
globalThis.matchMedia = page.matchMedia.bind(page) as unknown as typeof matchMedia
let root: Root | null = null
afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
})
afterAll(async () => {
  globalThis.matchMedia = realMatch
  await page.happyDOM.close()
})

const id = sessionId('s1')
if (id === null) throw new Error('no id')
const SESSION = {
  id,
  open: 'live',
  turn: { state: 'idle', since: 1, stopReason: null },
  commands: [{ name: 'review', description: '', hint: null, skill: false }],
} as unknown as SessionView

const file = (path: string): DraftPart => ({
  kind: 'ref',
  ref: { kind: 'file', path, lines: null },
})
const picture = (name: string | null): DraftPart => ({
  kind: 'image',
  mime: 'image/png',
  data: `data of ${name ?? 'none'}`,
  name,
})
const awaited = (name: string): Attaching => ({
  id: name,
  name: `${name}.pdf`,
  size: 10,
  preview: null,
  sent: 0.5,
  path: null,
})

let composer: ReturnType<typeof useComposer>
function Chat() {
  composer = useComposer(SESSION, {
    enterSends: true,
    implicitContext: false,
    openModel: () => undefined,
  })
  return <ComposerField c={composer} commands={SESSION.commands} activeId={undefined} underWay />
}

async function chat(kept?: Draft) {
  const posted: Intent[] = []
  const store = createPageStore({
    post: (intent) => void posted.push(intent),
    saved: null,
    save: () => undefined,
  })
  store.host.navigate({ kind: 'session', session: id as never })
  if (kept) store.host.writeDraft('s1', kept)
  const node = document.createElement('div')
  document.body.append(node)
  root = createRoot(node)
  await act(async () =>
    root?.render(
      <HostProvider value={store.host}>
        <Chat />
      </HostProvider>,
    ),
  )
  const view = () => {
    const found = EditorView.findFromDOM(node)
    if (found === null) throw new Error('no field')
    return found
  }
  const caret = () => view().state.selection.main.head
  const names = () =>
    [...node.querySelectorAll('.lx-chip-name')].map((chip) => chip.textContent ?? '')
  return {
    node,
    store,
    view,
    caret,
    names,
    /** The message as it reads, each thing in it by the name its chip shows. */
    read: () => {
      const all = names()
      let at = 0
      return view()
        .state.doc.toString()
        .replaceAll(MARK, () => `[${all[at++]}]`)
    },
    type: (words: string) =>
      act(async () =>
        view().dispatch({ ...view().state.replaceSelection(words), userEvent: 'input.type' }),
      ),
    to: (at: number, end = at) =>
      act(async () => view().dispatch({ selection: { anchor: at, head: end } })),
    attach: (...parts: DraftPart[]) => act(async () => composer.attach(parts)),
    hear: (message: Parameters<typeof store.receive>[0]) => act(async () => store.receive(message)),
    run: (command: (view: EditorView) => boolean) => act(async () => void command(view())),
    key: (key: string) =>
      act(async () => {
        const event = new page.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
        view().contentDOM.dispatchEvent(event as unknown as Event)
      }),
    sent: () => posted.flatMap((intent) => (intent.type === 'prompt' ? [intent.parts] : [])),
  }
}

const words = (text: string): DraftPart => ({ kind: 'text', text })

test('what is attached stands where the caret is, and goes to the agent there', async () => {
  const at = await chat()
  await at.type('Make')
  await at.attach(picture('before.png'))
  await at.type('look like')
  await at.attach(picture('after.png'))
  await at.type('in')
  await at.attach(file('/w/cart.ts'))
  expect(at.read()).toBe('Make [before.png] look like [after.png] in [cart.ts] ')
  expect(at.caret()).toBe(at.view().state.doc.length)
  await at.key('Enter')
  expect(at.sent()).toEqual([
    [
      words('Make '),
      picture('before.png'),
      words(' look like '),
      picture('after.png'),
      words(' in '),
      file('/w/cart.ts'),
    ],
  ])
  // The next message starts empty, and an undo does not bring the last one back.
  expect(at.read()).toBe('')
  await at.run(undo)
  expect(at.read()).toBe('')
})

test('one Backspace takes a thing out, undo and redo keep it whole', async () => {
  const at = await chat()
  await at.type('see')
  await at.attach(file('/w/cart.ts'))
  await at.to(5)
  await at.run(deleteCharBackward)
  expect(at.read()).toBe('see  ')
  expect(at.store.host.readDraft('s1').parts).toEqual([])
  await at.run(undo)
  expect(at.read()).toBe('see [cart.ts] ')
  expect(at.store.host.readDraft('s1').parts).toEqual([file('/w/cart.ts')])
  await at.run(redo)
  expect(at.names()).toEqual([])
})

test("a chip's own × takes it out of the words", async () => {
  const at = await chat()
  await at.attach(file('/w/a.ts'), file('/w/b.ts'))
  expect(at.read()).toBe('[a.ts] [b.ts] ')
  await act(async () =>
    at.node.querySelector<HTMLButtonElement>('[aria-label="Remove a.ts"]')?.click(),
  )
  expect(at.names()).toEqual(['b.ts'])
  expect(at.store.host.readDraft('s1').parts).toEqual([file('/w/b.ts')])
})

test('a file on its way holds its place while the person types on, and so does the next', async () => {
  const at = await chat()
  await at.type('Read')
  await at.hear({ type: 'attaching', files: [awaited('a1'), awaited('a2')] })
  expect(at.names()).toEqual(['a1.pdf', 'a2.pdf'])
  await at.type(' and say what is new')
  await at.hear({ type: 'insert', parts: [file('/tmp/one.pdf')], attached: 'a1' })
  await at.hear({ type: 'attaching', files: [awaited('a2')] })
  await at.hear({ type: 'insert', parts: [file('/tmp/two.pdf')], attached: 'a2' })
  await at.hear({ type: 'attaching', files: [] })
  expect(at.read()).toBe('Read [one.pdf] [two.pdf] and say what is new')
  // The caret stays with the words being typed.
  expect(at.caret()).toBe(at.view().state.doc.length)
  // What was only awaited was never a part of the message.
  expect(at.store.host.readDraft('s1').parts.length).toBe(2)
})

test('a stretch cut and put back elsewhere keeps what stood in it; elsewhere it is words', async () => {
  const at = await chat()
  await at.attach(file('/w/cart.ts'))
  await at.type('goes first')
  const { state } = at.view()
  await at.to(0, 6)
  let said = state.sliceDoc(0, 6)
  for (const filter of state.facet(EditorView.clipboardOutputFilter))
    said = filter(said, at.view().state)
  expect(said).toBe('@cart.ts goes')
  await at.to(state.doc.length)
  await act(async () => {
    const event = new page.Event('paste', { bubbles: true, cancelable: true })
    Object.assign(event, { clipboardData: { files: [], getData: () => said } })
    at.view().contentDOM.dispatchEvent(event as unknown as Event)
  })
  expect(at.read()).toBe('[cart.ts] goes first[cart.ts] goes')
  // A mark that comes as text from anywhere else stands for nothing.
  await at.type(`x${MARK}y`)
  expect(at.read()).toBe('[cart.ts] goes first[cart.ts] goesxy')
})

/** What another program puts over the stretch `from…to` as a person's paste. */
const putOver = async (at: Awaited<ReturnType<typeof chat>>, from: number, said: string) => {
  await at.to(from, at.view().state.doc.length)
  await act(async () => {
    const event = new page.Event('paste', { bubbles: true, cancelable: true })
    Object.assign(event, { clipboardData: { files: [], getData: () => said } })
    at.view().contentDOM.dispatchEvent(event as unknown as Event)
  })
}

test('words put over a stretch keep what stood in it, where they still name it', async () => {
  const at = await chat()
  await at.type('i beleive')
  await at.attach(file('/w/note.txt'))
  await at.type('beats')
  await at.attach(file('/w/a.ts'))
  await at.type('beleive it')
  // As the text of the field was read, put right on both sides of each.
  await putOver(at, 0, 'I believe note.txt beats a.ts believe it')
  expect(at.read()).toBe('I believe [note.txt] beats [a.ts] believe it')
  expect(at.store.host.readDraft('s1').parts).toEqual([file('/w/note.txt'), file('/w/a.ts')])
  await at.run(undo)
  expect(at.read()).toBe('i beleive [note.txt] beats [a.ts] beleive it')
  // Another text altogether is what it says: what it does not name is gone, and one word is no file.
  await putOver(at, 0, 'my-note.txt.bak and a.ts')
  expect(at.read()).toBe('my-note.txt.bak and [a.ts]')
})

test('pictures with no name are told apart by their number', async () => {
  const at = await chat()
  await at.attach(picture(null))
  expect(at.names()).toEqual(['Image'])
  await at.attach({ ...picture(null), data: 'another' } as DraftPart)
  expect(at.names()).toEqual(['Image 1', 'Image 2'])
})

test('what comes from elsewhere joins the words typed, and the caret stays with them', async () => {
  const at = await chat({ text: 'Fix the cart', parts: [] })
  // A field opened on a kept message has its caret after the last word.
  expect(at.caret()).toBe(12)
  await at.to(3)
  const now = at.store.host.readDraft('s1')
  await act(async () =>
    at.store.host.writeDraft('s1', {
      ...now,
      text: `${now.text} ${MARK}`,
      parts: [file('/w/a.ts')],
    }),
  )
  expect(at.read()).toBe('Fix the cart [a.ts]')
  expect(at.caret()).toBe(3)
  await at.hear({ type: 'insert', parts: [words('Then this')], back: { said: null } })
  expect(at.read()).toBe('Fix the cart [a.ts]\nThen this')
})

test('what an empty field asks for is no text of it, and goes with the first letter', async () => {
  const at = await chat()
  const field = at.view().contentDOM
  // A program that reads the field, a screen reader too, finds it empty and is told what it is for.
  expect(field.textContent).toBe('')
  expect(field.getAttribute('aria-placeholder')).toBe('Reply…')
  expect(field.querySelector('.cm-line')?.getAttribute('data-asks')).toBe('Reply…')
  await at.type('a')
  expect(field.querySelector('[data-asks]')).toBeNull()
})

test('a command the agent has is painted, in the field itself', async () => {
  const at = await chat()
  await at.type('/review')
  expect(at.node.querySelector('.lx-slash-token')?.textContent).toBe('/review')
  await at.type('s')
  expect(at.node.querySelector('.lx-slash-token')).toBeNull()
})
