/**
 * The page of the window over other apps is that and nothing else: the build's one entry decides it by
 * the shell's address, before a part of the window is begun; a browser has no such page.
 */
import { afterEach, expect, test } from 'bun:test'

import { spotHere } from '../src/host/platform/index.ts'

const globals = globalThis as { window?: unknown; location?: unknown }
const before = { window: globals.window, location: globals.location }
afterEach(() => {
  Object.assign(globals, before)
})

const at = (search: string, shell: boolean) => {
  globals.location = { search }
  globals.window = shell ? { __TAURI_INTERNALS__: {} } : {}
  return spotHere()
}

test('the shell’s small window is that page, any other window and a browser are not', () => {
  expect(at('?card=1', true)).not.toBeNull()
  expect(at('', true)).toBeNull()
  expect(at('?window=2', true)).toBeNull()
  expect(at('?card=1', false)).toBeNull()
})
