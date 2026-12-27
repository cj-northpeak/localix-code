/**
 * The open file the workspace tells its chat: the file is named by its whole path with its name as
 * the chip's label, as VS Code and the desktop name theirs.
 */
import { expect, test } from 'bun:test'

import { activeEditor, terminalSight } from '../src/workspace/tell-chat.ts'

test('the chat is told the file by its whole path and its name, with the lines selected', () => {
  expect(activeEditor('/work/shop/', 'src/cart.ts', { start: 2, end: 4 })).toEqual({
    path: '/work/shop/src/cart.ts',
    label: 'cart.ts',
    language: '',
    selection: { start: 2, end: 4 },
  })
})

test('a terminal in front is told to the chat by the name its tab shows', () => {
  const names = new Map([
    ['t1', 'zsh'],
    ['t2', 'zsh 2'],
  ])
  expect(terminalSight('t2', names)).toEqual({ kind: 'terminal', terminal: 'zsh 2' })
  expect(terminalSight('gone', names)).toEqual({ kind: 'terminal', terminal: 'Terminal' })
})
