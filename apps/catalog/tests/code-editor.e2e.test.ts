/**
 * The code editor in a browser, where a pointer, a caret and a layout are real: a mistake's words
 * and what its word is stand together over it when pointed at and go as the pointer leaves; its
 * mark beside the line says it when pointed at and goes to it when pressed; the words narrow as a
 * person types and Return takes one; what is read out reaches the page's accessible tree; nothing
 * said leaves the window; and five thousand lines are typed in with no key held up.
 */
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

async function open(page: Page, state: string, width = 760): Promise<void> {
  await page.setViewportSize({ width, height: 460 })
  await page.goto(`/?editor=${state}&appearance=dark`)
  await page.locator('html[data-pressed]').waitFor({ state: 'attached' })
}

const said = (page: Page) => page.locator('.lx-said')

test('a mistake pointed at says itself and what its word is, and both go with the pointer', async ({
  page,
}) => {
  await open(page, 'mistakes')
  await page.locator('.lx-mistake').first().hover()
  await expect(said(page)).toHaveCount(2)
  await expect(said(page).first()).toContainText("Did you mean 'warmth'?")
  await expect(said(page).last()).toContainText('How warm it is now')
  await page.mouse.move(700, 440)
  await expect(said(page)).toHaveCount(0)
})

test('the mark beside a line says its mistake, and pressed goes to it', async ({ page }) => {
  await open(page, 'mistakes')
  // The first mark is the hidden one that gives the gutter its width.
  const mark = page.locator('.lx-mistake-gutter .codicon-error').nth(2)
  await mark.hover()
  await expect(said(page)).toContainText("'say' does not exist")
  await page.mouse.move(700, 440)
  await expect(said(page)).toHaveCount(0)
  await mark.click()
  await expect(said(page)).toContainText("'say' does not exist")
  await expect(page.locator('.cm-content')).toBeFocused()
  await expect(page.locator('.cm-activeLine')).toContainText('house.say')
})

test('by the keyboard alone: F8 reaches a mistake, says it and reads it out', async ({ page }) => {
  await open(page, 'mistakes')
  await page.locator('.cm-content').focus()
  await expect(page.getByRole('textbox', { name: 'house.js' })).toHaveAccessibleDescription(
    '2 mistakes. F8 goes to the next one.',
  )
  await page.keyboard.press('F8')
  await expect(page.getByRole('tooltip')).toContainText("Did you mean 'warmth'?")
  await expect(page.locator('.cm-announced[aria-live="polite"]')).toHaveText(
    /^Mistake 1 of 2, line 11: Property 'temperature'/,
  )
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await expect(page.locator('.cm-content')).toBeFocused()
})

test('the words narrow as they are typed, and Return takes the chosen one', async ({ page }) => {
  await open(page, 'words')
  await expect(page.getByRole('option')).toHaveCount(13)
  await page.keyboard.type('hu', { delay: 60 })
  await expect(page.getByRole('option')).toHaveText(['humidity'])
  await expect(page.getByRole('option')).toHaveAccessibleDescription('How damp it is, in percent.')
  await page.keyboard.press('Enter')
  await expect(page.locator('.cm-activeLine')).toHaveText('room.humidity')
})

for (const state of ['mistake-long', 'mistake-said', 'words', 'words-typed', 'word'])
  for (const width of [380, 760])
    test(`${state} stays in a window ${width} wide`, async ({ page }) => {
      await open(page, state, width)
      const cards = page.locator('.cm-tooltip:visible')
      await expect(cards.first()).toBeVisible()
      for (const box of await cards.evaluateAll((nodes) =>
        nodes.map((node) => node.getBoundingClientRect().toJSON() as DOMRect),
      )) {
        expect(box.left).toBeGreaterThanOrEqual(4)
        expect(box.top).toBeGreaterThanOrEqual(4)
        expect(box.right).toBeLessThanOrEqual(width - 4)
        expect(box.bottom).toBeLessThanOrEqual(460 - 4)
      }
    })

for (const width of [380, 560, 760])
  test(`the description covers none of the list's rows in a window ${width} wide`, async ({
    page,
  }) => {
    await open(page, 'words', width)
    const list = await page.locator('.cm-tooltip-autocomplete > ul').boundingBox()
    const info = await page.locator('.cm-completionInfo').boundingBox()
    if (list === null || info === null) throw new Error('no list')
    const apart =
      info.x >= list.x + list.width ||
      info.x + info.width <= list.x ||
      info.y >= list.y + list.height ||
      info.y + info.height <= list.y
    expect(apart).toBe(true)
  })

test('five thousand lines are typed in with no key held up', async ({ page }) => {
  await open(page, 'long')
  await page.locator('.cm-content').click()
  await page.keyboard.press('ControlOrMeta+End')
  // Each key's time from its press to the frame after it is drawn.
  await page.evaluate(() => {
    const times: number[] = []
    Object.assign(window, { keyTimes: times })
    document.addEventListener(
      'keydown',
      () => {
        const at = performance.now()
        requestAnimationFrame(() => setTimeout(() => times.push(performance.now() - at), 0))
      },
      true,
    )
  })
  const words = 'const warmest = Math.max(value1, value2) // and so on'
  await page.keyboard.type(words, { delay: 30 })
  await expect(page.locator('.cm-activeLine')).toContainText('and so on')
  const times = await page.evaluate(() => (window as unknown as { keyTimes: number[] }).keyTimes)
  const sorted = times.toSorted((a, b) => a - b)
  const at = (part: number) => sorted[Math.floor(sorted.length * part)] ?? 0
  test.info().annotations.push({
    type: 'key to frame, ms',
    description: `median ${at(0.5).toFixed(1)}, 95th ${at(0.95).toFixed(1)}, most ${at(1 - 1e-9).toFixed(1)}`,
  })
  expect(times).toHaveLength(words.length)
  // A held key repeats every 30 ms: past it, letters would come behind the finger.
  expect(at(0.95)).toBeLessThan(30)
})
