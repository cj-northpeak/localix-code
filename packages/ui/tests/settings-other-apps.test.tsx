/**
 * Settings, General, Other Apps: nothing where the host has no way to other apps; one switch, off
 * until chosen, pressed by the person as such; while it is on the way to its shortcuts, and the
 * system's leave only while it is missing. No chord is said here: Keyboard has them.
 */
import { afterAll, afterEach, expect, test } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { createRoot } from 'react-dom/client'

import { KeysSection } from '../src/home/settings-keys.tsx'
import { OtherApps } from '../src/home/settings-other-apps.tsx'
import { preferences, setPreference } from '../src/lib/preferences.ts'
import { takeAnywhereKeys } from '../src/workspace/anywhere.ts'
import { routeNow } from '../src/workspace/window-router.ts'
import { setWrite } from '../src/write/write-on.ts'
import { openPage } from './support/page.ts'
import { until } from './support/until.ts'
import { fakeWrite } from './support/write.ts'

const page = openPage()
afterAll(() => page.close())

let root: Root | null = null
let gone = () => {}
afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  gone()
  gone = () => {}
  document.body.innerHTML = ''
  setPreference('writeAnywhere', false)
})

async function drawn(what = <OtherApps />) {
  const node = document.createElement('div')
  document.body.append(node)
  root = createRoot(node)
  await act(async () => root?.render(what))
  return node
}

const toggle = (node: HTMLElement) => node.querySelector<HTMLButtonElement>('[role="switch"]')
const button = (node: HTMLElement, words: string) =>
  [...node.querySelectorAll('button')].find((each) => each.textContent?.startsWith(words))

test('a host with no way to other apps shows nothing of it', async () => {
  expect((await drawn()).textContent).toBe('')
  gone = setWrite(fakeWrite(null).port)
  await act(async () => undefined)
  expect(document.body.textContent).toBe('')
})

test('one switch, off until chosen; pressed, the system may ask the person', async () => {
  const shell = fakeWrite()
  gone = setWrite(shell.port)
  const node = await drawn()
  expect(shell.of('on')).toEqual([[false, false]])
  expect(toggle(node)?.getAttribute('aria-checked')).toBe('false')
  expect(node.querySelectorAll('button')).toHaveLength(1)
  await act(async () => toggle(node)?.click())
  expect(preferences().writeAnywhere).toBe(true)
  expect(shell.of('on').at(-1)).toEqual([true, true])
  await act(async () => toggle(node)?.click())
  expect(shell.of('on').at(-1)).toEqual([false, true])
  expect(shell.of('on')).toHaveLength(3)
})

test('while on it leads to its shortcuts, found there, and says no chord itself', async () => {
  setPreference('writeAnywhere', true)
  gone = setWrite(fakeWrite().port)
  const stop = takeAnywhereKeys(() => Promise.resolve())
  const node = await drawn()
  expect(node.querySelector('kbd, .lx-keycap')).toBeNull()
  await act(async () => button(node, 'Shortcuts')?.click())
  expect(routeNow().settings?.section).toBe('keyboard')
  await act(async () => root?.render(<KeysSection />))
  const names = [...node.querySelectorAll('.lx-pref-chord')].map(
    (chip) => chip.getAttribute('aria-label')?.split(':')[0],
  )
  expect(names).toEqual(['Fix or Reply in Any App', 'Translate in Any App'])
  // Keyboard opened by its own name shows every shortcut again.
  await act(async () => root?.render(null))
  await act(async () => root?.render(<KeysSection />))
  expect(node.querySelectorAll('.lx-pref-chord').length).toBeGreaterThan(20)
  stop()
})

test('the system’s leave is asked for only while it is on and missing', async () => {
  const shell = fakeWrite({ reads: false, sees: false })
  gone = setWrite(shell.port)
  const node = await drawn()
  expect(button(node, 'Allow')).toBeUndefined()
  await act(async () => toggle(node)?.click())
  await act(async () => button(node, 'Allow')?.click())
  expect(shell.of('allow')).toEqual([['reads']])
  // The person gave it in the system's settings and came back; seeing the screen is no row here.
  shell.allows({ reads: true, sees: false })
  window.dispatchEvent(new page.Event('focus') as unknown as Event)
  await until(() => button(node, 'Allow') === undefined, 'the leave')
})
