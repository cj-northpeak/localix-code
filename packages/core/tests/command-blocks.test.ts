/** A command with things attached is still a command: one text, a picture before it. */
import { expect, test } from 'bun:test'

import { commandBlocks } from '../src/command-blocks.ts'
import { contextUri } from '../src/uris.ts'
import { update } from './support/fixtures.ts'
import { queued, text, write } from './support/queued.ts'

const COMMANDS = [{ name: 'review', description: '', hint: null, skill: false }]
const words = (said: string) => ({ type: 'text', text: said }) as const
const FILE = { type: 'resource_link', name: 'my a.ts', uri: 'file:///w/my%20a.ts' } as const
const CHANGES = contextUri('changes', 'Changes in shop', null)
const DIFF = { type: 'resource', resource: { uri: CHANGES, text: '+a' } } as const
const PICTURE = { type: 'image', data: 'AAA', mimeType: 'image/png' } as const

test('what is attached is written into the command’s own text, a picture put before it', () => {
  expect(commandBlocks([words('/review '), FILE, words(' and '), DIFF, PICTURE], COMMANDS)).toEqual(
    [
      PICTURE,
      words(
        `/review [@my a.ts](file:///w/my%20a.ts) and [@Changes in shop](${CHANGES})\n\n<context ref="${CHANGES}">\n+a\n</context>`,
      ),
    ],
  )
})

test('a message that is no command, or a command alone, goes as it is', () => {
  for (const blocks of [
    [words('see /review '), FILE],
    [words('/unknown '), FILE],
    [FILE, words(' /review')],
    [words('/review now')],
  ])
    expect(commandBlocks(blocks, COMMANDS)).toBe(blocks)
})

test('the agent is sent a command with its file as one text', () => {
  const { driver, daemon } = queued()
  driver.line(
    update({
      sessionUpdate: 'available_commands_update',
      availableCommands: [{ type: 'command', name: 'review', description: 'Look it over' }],
    }),
  )
  write(driver, 'b', [...text('/review '), { kind: 'file', path: '/w/a.ts', lines: null }])
  daemon.run()
  expect(driver.last('_ai.localix/queue/put')?.params?.['prompt']).toEqual([
    words('/review [@a.ts](file:///w/a.ts)'),
  ])
})
