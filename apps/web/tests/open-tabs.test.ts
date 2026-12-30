/**
 * What a window has open is offered by the `@` list as what each tab shows: the tab in front
 * first, a terminal by the name its tab has, a device by its name; the board, which has a level of
 * its own, and the pictures and changes of the chat itself are no rows.
 */
import { expect, test } from 'bun:test'

import { standIn } from '@localix-code/runtime'
import type { WorkDocs } from '@localix-code/ui'

import { openTabs, readDevice } from '../src/host/open-tabs.ts'

const request = standIn(() =>
  Promise.resolve({
    terminals: [{ terminalId: 't1', cwd: '/w', foreground: { pid: 1, argv: ['zsh'] } }],
  }),
)

const tabs = (chat: string | null, docs: Readonly<Record<string, WorkDocs>>) =>
  openTabs({
    docs: { get: (session) => docs[session] ?? { docs: [], front: null } },
    request,
    folder: () => '/w',
    chat: () => chat,
  })()

test('each tab of the chat in front, the one in front first', async () => {
  const rows = await tabs('s1', {
    s1: {
      docs: [
        { kind: 'file', path: 'src/a.ts' },
        { kind: 'board' },
        { kind: 'terminal', id: 't1' },
        { kind: 'device', id: 'iPhone 17' },
      ],
      front: 'v:iPhone 17',
    },
  })
  expect(rows.map((row) => [row.ref?.kind, row.label])).toEqual([
    ['view', 'iPhone 17'],
    ['file', 'a.ts'],
    ['terminal', 'Terminal: zsh'],
  ])
  expect(rows[1]?.ref).toEqual({ kind: 'file', path: '/w/src/a.ts', lines: null })
})

test('a new chat offers the tabs opened beside it', async () => {
  const rows = await tabs(null, {
    new: { docs: [{ kind: 'file', path: 'b.ts' }], front: null },
  })
  expect(rows.map((row) => row.label)).toEqual(['b.ts'])
})

test('a device’s chip tells the agent which one; any other address reads as nothing', async () => {
  expect(await readDevice('device:iPhone 17')).toContain('"iPhone 17"')
  expect(await readDevice('orders')).toBeNull()
})
