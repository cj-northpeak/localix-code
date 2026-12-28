/**
 * In a window too small for anything to float a panel is its page: drawn in the window's own place,
 * named, gone by Escape or by its line back; and what it gives the keys to is in sight again first.
 */
import { afterAll, expect, test } from 'bun:test'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

import { PanelPage, useOncePanelGone } from '../src/controls/in-page.tsx'
import { Menu } from '../src/controls/menu.tsx'
import { openPage } from './support/page.ts'

const page = openPage()
const real = globalThis.requestAnimationFrame
const frames: (() => void)[] = []
globalThis.requestAnimationFrame = (run) => frames.push(() => run(0))
const frame = () => act(async () => frames.splice(0).forEach((run) => run()))
afterAll(async () => {
  globalThis.requestAnimationFrame = real
  await page.happyDOM.close()
})

function Field({ took }: { readonly took: () => void }) {
  const restore = useOncePanelGone(took)
  return (
    <Menu
      label="More"
      entries={[{ id: 'one', label: 'Shorten' }]}
      pick={() => undefined}
      restore={restore}
      trigger={(props) => (
        <button {...props} type="button">
          …
        </button>
      )}
    />
  )
}

test('a panel is the window’s page, and the keys come back once it is gone', async () => {
  const host = document.body.appendChild(document.createElement('div'))
  const place = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  const stood: number[] = []
  await act(async () =>
    root.render(
      <PanelPage value={place}>
        <Field took={() => stood.push(place.childElementCount)} />
      </PanelPage>,
    ),
  )
  const opens = () => act(async () => host.querySelector('button')?.click())
  await opens()
  expect(place.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('More')
  expect(host.querySelector('[role="menu"]')).toBeNull()
  await act(async () => place.querySelector<HTMLElement>('.lx-option-back')?.click())
  await frame()
  await opens()
  await act(async () => {
    const escape = new page.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    place.querySelector('[role="menu"]')?.dispatchEvent(escape as unknown as Event)
  })
  await frame()
  expect(place.childElementCount).toBe(0)
  expect(stood).toEqual([0, 0])
  await act(async () => root.unmount())
})
