/**
 * What the chat sits beside goes with a message by itself, but not with one of the agent's
 * commands, which would come to the agent as plain words; the person can still take it in.
 */
import { afterAll, expect, test } from 'bun:test'
import type { ActiveEditor, SessionView } from '@localix-code/contracts'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

import type { Implicit } from '../src/composer/use-implicit.ts'
import { useImplicit } from '../src/composer/use-implicit.ts'
import { HostProvider } from '../src/host.tsx'
import { slashToken } from '../src/lib/composer-text.ts'
import { createPageStore } from '../src/page/store.ts'
import { openPage } from './support/page.ts'

const page = openPage()
afterAll(() => page.happyDOM.close())

const COMMANDS: SessionView['commands'] = [
  { name: 'mcp', description: '', hint: null, skill: false },
]
const EDITOR: ActiveEditor = {
  path: '/w/scenes.md',
  label: 'scenes.md',
  language: 'markdown',
  selection: null,
}

test('a command goes alone, unless the person takes the open file in', async () => {
  const store = createPageStore({ post: () => undefined, saved: null, save: () => undefined })
  let now: Implicit | null = null
  function Field({ text }: { readonly text: string }) {
    now = useImplicit(true, slashToken(text, COMMANDS) !== null)
    return null
  }
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  const included = async (text: string) => {
    await act(async () =>
      root.render(
        <HostProvider value={store.host}>
          <Field text={text} />
        </HostProvider>,
      ),
    )
    return now?.included
  }
  await included('')
  await act(async () => store.receive({ type: 'editor', editor: EDITOR }))
  expect(await included('why')).toBe(true)
  expect(await included('/mcp')).toBe(false)
  expect(await included('/unknown')).toBe(true)
  await included('/mcp')
  await act(async () => now?.toggle())
  expect(await included('/mcp')).toBe(true)
  await act(async () => now?.reset())
  expect(await included('/mcp')).toBe(false)
  await act(async () => root.unmount())
})
