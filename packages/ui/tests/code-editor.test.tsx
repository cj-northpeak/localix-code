/**
 * The editor in the product's tab: opened again, it speaks to the tab it is in now, follows the
 * person's theme, and tells the chat the lines selected in it. What the editor does by itself is
 * its package's to prove (`packages/editor/tests`).
 */
import { afterAll, afterEach, expect, test } from 'bun:test'
import { EditorView, runScopeHandlers } from '@codemirror/view'
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { createRoot } from 'react-dom/client'

import { CodeEditor } from '../src/editor/code-editor.tsx'
import { useSelected } from '../src/editor/selection.ts'
import { setPreference } from '../src/lib/preferences.ts'
import { openPage } from './support/page.ts'

const page = openPage()
globalThis.requestAnimationFrame = (run) => page.requestAnimationFrame(run) as unknown as number
globalThis.cancelAnimationFrame = (id) => page.cancelAnimationFrame(id as never)
const realMatch = globalThis.matchMedia
globalThis.matchMedia = page.matchMedia.bind(page) as unknown as typeof matchMedia
afterAll(() => {
  globalThis.matchMedia = realMatch
  page.close()
})

let root: Root | null = null
afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

/** What the chat is told of the lines selected in the file. */
const Selected = () => JSON.stringify(useSelected('notes.txt'))

test('a file opened again speaks to the tab it is in now, and follows the theme all along', async () => {
  const node = document.createElement('div')
  document.body.append(node)
  root = createRoot(node)
  const heard: string[] = []
  const draw = (tab: string | null) =>
    act(async () =>
      root?.render(
        tab === null ? null : (
          <CodeEditor
            id="kept"
            path="notes.txt"
            text="one"
            type={(text) => void heard.push(`${tab} typed ${text}`)}
            save={() => void heard.push(`${tab} saved`)}
          />
        ),
      ),
    )
  const editor = () => {
    const view = EditorView.findFromDOM(node)
    if (view === null) throw new Error('no editor')
    return view
  }
  // ⌘S or Ctrl+S, whichever the system the test runs on saves by.
  const saveKey = () =>
    [{ metaKey: true }, { ctrlKey: true }].some((held) =>
      runScopeHandlers(
        editor(),
        new page.KeyboardEvent('keydown', { key: 's', ...held }) as unknown as KeyboardEvent,
        'editor',
      ),
    )
  const told = document.createElement('div')
  const beside = createRoot(told)
  await act(async () => beside.render(<Selected />))
  const dark = () => editor().state.facet(EditorView.darkTheme)

  await draw('first')
  await act(async () => setPreference('theme', 'dark'))
  expect(dark()).toBe(true)
  await draw(null)
  await act(async () => setPreference('theme', 'light'))
  await draw('second')
  expect(dark()).toBe(false)
  await act(async () => {
    editor().dispatch({ changes: { from: 3, insert: '!' } })
    saveKey()
  })
  expect(heard).toEqual(['second typed one!', 'second saved'])
  await act(async () => editor().dispatch({ selection: { anchor: 0, head: 3 } }))
  expect(told.textContent).toBe('{"start":1,"end":1}')
  await draw(null)
  expect(told.textContent).toBe('null')
  await act(async () => {
    beside.unmount()
    setPreference('theme', 'system')
  })
})
