/**
 * An entry the page is asked to show in the Files tree is scrolled to once: the tree then stays
 * where the person has it, whatever folder they open next.
 */
import { afterAll, expect, test } from 'bun:test'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

import { FileTree } from '../src/files/file-tree.tsx'
import type { FolderState } from '../src/files/tree-rows.ts'
import { HostProvider } from '../src/host.tsx'
import { createPageStore } from '../src/page/store.ts'
import { openPage } from './support/page.ts'

const page = openPage()
afterAll(() => page.close())

const FOLDERS: Readonly<Record<string, FolderState['entries']>> = {
  '': [
    { name: 'a', kind: 'dir' },
    { name: 'z', kind: 'dir' },
  ],
  a: [{ name: 'one.ts', kind: 'file' }],
  z: [{ name: 'shown.ts', kind: 'file' }],
}
const list = async (dir: string): Promise<FolderState> => ({
  entries: FOLDERS[dir],
  truncated: false,
  failed: false,
})

const rowOf = (path: string) => document.querySelector<HTMLElement>(`[data-tree-path="${path}"]`)

test('an entry asked to be shown is scrolled to once, and a folder opened later moves nothing', async () => {
  const scrolled: (string | undefined)[] = []
  const { prototype } = page.HTMLElement
  const was = Object.getOwnPropertyDescriptor(prototype, 'scrollIntoView')
  Object.defineProperty(prototype, 'scrollIntoView', {
    configurable: true,
    value(this: HTMLElement) {
      scrolled.push(this.dataset['treePath'])
    },
  })
  const reveal = { path: 'z/shown.ts' }
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  const { host } = createPageStore({ post: () => undefined, saved: null, save: () => undefined })
  await act(async () =>
    root.render(
      <HostProvider value={host}>
        <FileTree list={list} changes={async () => []} pick={() => undefined} reveal={reveal} />
      </HostProvider>,
    ),
  )
  expect(scrolled).toEqual(['z/shown.ts'])
  await act(async () => rowOf('a')?.click())
  expect(rowOf('a/one.ts')).not.toBeNull()
  expect(scrolled).toEqual(['z/shown.ts'])
  if (was === undefined) Reflect.deleteProperty(prototype, 'scrollIntoView')
  else Object.defineProperty(prototype, 'scrollIntoView', was)
  await act(async () => root.unmount())
})
