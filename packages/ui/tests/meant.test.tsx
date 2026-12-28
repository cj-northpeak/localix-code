/**
 * A question that came up by itself is not answered by a press already on its way: for its first
 * moment it hears no click and no key but Tab, and the next question has a moment of its own.
 */
import { afterAll, expect, test } from 'bun:test'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

import { Meant } from '../src/dock/meant.tsx'
import { MEANT_AFTER } from '../src/lib/meant.ts'
import { openPage } from './support/page.ts'

const page = openPage()
afterAll(() => page.close())

test('a click and Return in its first moment are lost, Tab is not, and later both are heard', async () => {
  const now = performance.now.bind(performance)
  let ahead = 0
  performance.now = () => now() + ahead
  const box = document.createElement('div')
  document.body.append(box)
  const root = createRoot(box)
  const heard: string[] = []
  const draw = (of: string) =>
    act(async () =>
      root.render(
        <Meant of={of}>
          <button type="button" onClick={() => heard.push(of)} />
        </Meant>,
      ),
    )
  const press = async (key: string) => {
    const event = new page.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    await act(async () => box.querySelector('button')?.dispatchEvent(event as unknown as Event))
    return event.defaultPrevented
  }
  const click = () => act(async () => box.querySelector('button')?.click())
  await draw('first')
  await click()
  expect([await press('Enter'), await press('Tab'), heard]).toEqual([true, false, []])
  ahead += MEANT_AFTER
  await click()
  expect([await press('Enter'), heard]).toEqual([false, ['first']])
  await draw('second')
  await click()
  expect(heard).toEqual(['first'])
  performance.now = now
  await act(async () => root.unmount())
})
