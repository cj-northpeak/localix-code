/**
 * The door to Localix Wing: one press opens it where it may read other apps; else the first steps
 * come up with Wing started for them, Open Wing off until it may, and Cancel leaves it as it was.
 */
import { afterAll, afterEach, expect, test } from 'bun:test'
import { MotionGlobalConfig } from 'motion/react'
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { createRoot } from 'react-dom/client'

import { preferences, setPreference } from '../src/lib/preferences.ts'
import { WingButton } from '../src/wing/wing-button.tsx'
import { setWing } from '../src/wing/wing-on.ts'
import { openPage } from './support/page.ts'
import { fakeWing } from './support/wing.ts'

MotionGlobalConfig.skipAnimations = true

const page = openPage()
afterAll(() => page.close())

let root: Root | null = null
let gone = () => {}
afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  gone()
  document.body.innerHTML = ''
  setPreference('wing', false)
})

async function drawn(there: Parameters<typeof fakeWing>[0]) {
  const shell = fakeWing(there)
  gone = setWing(shell.port)
  const node = document.createElement('div')
  document.body.append(node)
  root = createRoot(node)
  await act(async () => root?.render(<WingButton />))
  return shell
}

const button = (label: string) =>
  [...document.querySelectorAll('button')].find(
    (each) => each.getAttribute('aria-label') === label || each.textContent === label,
  )
const steps = () => document.querySelector('.lx-dialog-card')
const yes = () => document.querySelector<HTMLButtonElement>('.lx-dialog-yes')

test('an app with no Wing has no door to it', async () => {
  await drawn(null)
  expect(document.querySelector('button')).toBeNull()
})

test('one press opens it, turned on by that', async () => {
  const shell = await drawn({ runs: false })
  await act(async () => button('Open Wing')?.click())
  expect(shell.of('open')).toHaveLength(1)
  expect(preferences().wing).toBe(true)
  expect(steps()).toBeNull()
})

test('the first press asks for what it needs, and opens it once it may read', async () => {
  const shell = await drawn({ runs: false, reads: false, sees: false })
  await act(async () => button('Open Wing')?.click())
  expect(shell.of('on').at(-1)).toEqual([true])
  expect(yes()?.disabled).toBe(true)
  expect(button('Allow Accessibility')?.disabled).toBe(true)
  await act(async () => shell.stands({ runs: true }))
  await act(async () => button('Allow Accessibility')?.click())
  expect(shell.of('allow')).toEqual([['reads']])
  await act(async () => shell.stands({ reads: true }))
  // Seeing the screen can wait: nothing but a picture needs it.
  expect(button('Allow Screen Recording')).toBeDefined()
  expect(yes()?.disabled).toBe(false)
  await act(async () => yes()?.click())
  expect(shell.of('open')).toHaveLength(1)
})

test('cancelled, it is as it was', async () => {
  const shell = await drawn({ runs: false, reads: false })
  await act(async () => button('Open Wing')?.click())
  await act(async () => button('Cancel')?.click())
  expect(preferences().wing).toBe(false)
  expect(shell.of('on').at(-1)).toEqual([false])
  expect(shell.of('open')).toHaveLength(0)
})
