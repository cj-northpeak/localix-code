/**
 * The editor by itself: what is typed goes up once and what comes down keeps the caret; a file
 * opened again is as it was left; the language that comes late is still taken; the appearance is
 * the host's word, else the system's; the lines asked for are shown once; the lines selected are
 * told, and that the editor went.
 */
import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test'
import { EditorView } from '@codemirror/view'
import { undo } from '@codemirror/commands'
import { act, useState } from 'react'

import { CodeEditor } from '../src/code-editor.tsx'
import { loadLanguage } from '../src/grammars.ts'
import type { Lines } from '../src/lines.ts'
import { openPage, press, stage, system, until } from './support/page.ts'

const page = openPage()
afterAll(() => page.close())

let place = stage()
beforeEach(() => {
  place = stage()
})
afterEach(async () => {
  await place.clear()
  system.turn(false)
})

const nothing = (): void => undefined
const text = () => place.view().state.doc.toString()
const caret = () => place.view().state.selection.main.head
const type = (at: number, insert: string) =>
  act(async () =>
    place
      .view()
      .dispatch({ changes: { from: at, insert }, selection: { anchor: at + insert.length } }),
  )

const dark = () => place.view().state.facet(EditorView.darkTheme)
const range = () => {
  const { from, to } = place.view().state.selection.main
  return [from, to]
}
/** A file whose text follows the disk's. */
const onDisk = (now: string) =>
  place.draw(<CodeEditor path="disk.txt" text={now} onType={nothing} onSave={nothing} />)
/** A file told from another of the same path by its id. */
const own = (id: string, now: string) =>
  place.draw(
    <CodeEditor key={id} id={id} path="a.txt" text={now} onType={nothing} onSave={nothing} />,
  )
/** A file of a language that comes late, or its place empty. */
const script = (id: string | null) =>
  id === null ? null : (
    <CodeEditor key={id} id={id} path="a.ts" text="const a = 1" onType={nothing} onSave={nothing} />
  )
/** The editor in the appearance the host chose, or none. */
const lit = (chosen: boolean | undefined) =>
  place.draw(<CodeEditor path="look.txt" text="" dark={chosen} onType={nothing} onSave={nothing} />)

test('what is typed goes up, and the text coming back down moves nothing', async () => {
  const heard: string[] = []
  function Host() {
    const [now, setNow] = useState('one')
    const typed = (next: string) => {
      heard.push(next)
      setNow(next)
    }
    return <CodeEditor path="typed.txt" text={now} onType={typed} onSave={nothing} />
  }
  await place.draw(<Host />)
  await type(1, '!')
  await type(2, '?')
  expect(heard).toEqual(['o!ne', 'o!?ne'])
  expect([text(), caret()]).toEqual(['o!?ne', 3])
})

test('a text from outside is taken as what differs: the caret keeps its place in the rest', async () => {
  await onDisk('one\ntwo\nthree')
  await act(async () => place.view().dispatch({ selection: { anchor: 9 } }))
  await onDisk('one\nand two\nthree')
  expect([text(), caret()]).toEqual(['one\nand two\nthree', 13])
})

test('⌘S or Ctrl-S saves', async () => {
  let saves = 0
  const save = () => void (saves += 1)
  await place.draw(<CodeEditor path="save.txt" text="" onType={nothing} onSave={save} />)
  const taken = [
    await press(place.view(), 's', { metaKey: true }),
    await press(place.view(), 's', { ctrlKey: true }),
  ]
  // The one the system the test runs on saves by, never both.
  expect(taken.filter(Boolean)).toHaveLength(1)
  expect(saves).toBe(1)
})

test('a file opened again has its undo and its caret; another of the same path has its own', async () => {
  await own('here', 'here')
  await type(4, '!')
  await own('there', 'there')
  await act(async () => void undo(place.view()))
  expect(text()).toBe('there')
  await own('here', 'here!')
  expect(caret()).toBe(5)
  await act(async () => void undo(place.view()))
  expect(text()).toBe('here')
})

test('a file left before its language came has its colours when it is opened again', async () => {
  const coloured = () => place.node.querySelectorAll('.cm-line span[class]').length > 0
  // Opened and left with no turn of the loop between them for the language to come in.
  place.drawAtOnce(script('left'))
  expect(place.node.querySelectorAll('.cm-content')).toHaveLength(1)
  place.drawAtOnce(script(null))
  await act(async () => {
    await loadLanguage('typescript')
  })
  await place.draw(script('another'))
  await until(coloured, 'the colours of a file that stayed')
  await place.draw(script('left'))
  await until(coloured, 'the colours of the file left')
})

test('light or dark is the host’s word, else the system’s as it changes', async () => {
  await lit(true)
  expect(dark()).toBe(true)
  await lit(undefined)
  expect(dark()).toBe(false)
  await act(async () => system.turn(true))
  expect(dark()).toBe(true)
  await lit(false)
  expect(dark()).toBe(false)
})

test('the lines asked for are selected once, whatever is past the text', async () => {
  let shown = 0
  const draw = (show: Lines | null) =>
    place.draw(
      <CodeEditor
        path="lines.txt"
        text={'one\ntwo\nthree'}
        show={show}
        onShown={() => void (shown += 1)}
        onType={nothing}
        onSave={nothing}
      />,
    )
  await draw({ start: 2, end: 2 })
  expect(range()).toEqual([4, 7])
  await draw(null)
  await draw({ start: 3, end: 99 })
  expect(range()).toEqual([8, 13])
  expect(shown).toBe(2)
})

test('the lines selected are told to the file they are of, and that its editor went', async () => {
  const told: string[] = []
  const draw = (path: string) =>
    place.draw(
      <CodeEditor
        path={path}
        text={'one\ntwo'}
        onSelect={(lines) =>
          void told.push(`${path} ${lines ? `${lines.start}-${lines.end}` : '-'}`)
        }
        onType={nothing}
        onSave={nothing}
      />,
    )
  await draw('first.txt')
  await act(async () => place.view().dispatch({ selection: { anchor: 0, head: 5 } }))
  await draw('second.txt')
  expect(told).toEqual(['first.txt 1-2', 'first.txt -'])
})

test('code scrolled sideways is cut where its line numbers begin, and whole again at the start', async () => {
  await place.draw(
    <CodeEditor path="wide.ts" text="const a = 1" onType={nothing} onSave={nothing} />,
  )
  const scroller = place.view().scrollDOM
  const to = (left: number) => {
    scroller.scrollLeft = left
    scroller.dispatchEvent(new page.Event('scroll') as unknown as Event)
    return scroller.style.getPropertyValue('--lx-code-scrolled')
  }
  expect([to(120), to(0)]).toEqual(['120px', ''])
})
