/**
 * The window over other apps as a person uses it, in a browser that draws it: an answer is asked for
 * where the field was, under the line that has Stop; at work it is one line, which a press unfolds and
 * typing gives its field back; a long answer opens at its top; another project is a press away; a question from another app comes out of the
 * stack and folds back into it; the sessions before are a press away; folded it is a small button in the corner; a picture opened large goes
 * back to the talk.
 */
import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

const opened = async (page: Page, state: string): Promise<void> => {
  await page.goto(`/?spot=${state}`)
  await page.waitForSelector('html[data-pressed]')
  // As the shell's own page is, whose rules lay the window out from its foot.
  await page.evaluate(() => document.documentElement.setAttribute('data-card', ''))
}

test('a question stands in the field’s place at once, under the line that can stop the work', async ({
  page,
}) => {
  await opened(page, 'asks')
  await expect(page.getByText('Press “Submit registration” in Safari?')).toBeVisible()
  await expect(page.locator('.lx-composer-input')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Don’t' })).toBeVisible()
})

test('at work the window is one line, and typing gives it its field back', async ({ page }) => {
  await opened(page, 'working')
  const field = page.locator('.lx-composer-input')
  await expect(page.getByText('I have the company’s papers')).toBeVisible()
  await expect(field).toBeHidden()
  await expect(page.getByRole('button', { name: 'Stop' })).toHaveCount(1)
  await page.keyboard.type('and the address')
  await expect(field).toHaveText('and the address')
})

test('a long answer opens at its top, and all of the talk behind what was asked', async ({
  page,
}) => {
  await opened(page, 'long')
  const scroller = page.locator('.lx-scroller')
  await expect(scroller).toBeVisible()
  const sizes = await scroller.evaluate((node) => [
    node.scrollTop,
    node.scrollHeight,
    node.clientHeight,
  ])
  expect(sizes[0]).toBe(0)
  expect(sizes[1]).toBeGreaterThan(sizes[2] ?? 0)
  await page.getByRole('button', { name: 'Whole Session' }).click()
  await expect(page.locator('.lx-spot-open')).toHaveAttribute('data-whole', 'true')
})

test('another project is chosen in the window, and the next question is of it', async ({
  page,
}) => {
  await opened(page, 'project')
  await page.getByRole('menuitemradio', { name: 'atlas' }).click()
  await expect(page.locator('.lx-spot-project')).toHaveText('atlas')
  await expect(page.locator('.lx-composer-input')).toBeVisible()
})

test('a question from another app comes out of the stack, and folds back into it', async ({
  page,
}) => {
  await opened(page, 'works-open-asks')
  const ask = page.getByRole('region', { name: 'Safari asks you' })
  await expect(ask).toBeVisible()
  // The window under it is as it was: its field, and the answer its own session goes on from.
  await expect(page.locator('.lx-composer-input')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Insert' })).toBeVisible()
  await ask.getByRole('button', { name: 'Fold' }).click()
  await expect(ask).toHaveCount(0)
  await page.getByRole('button', { name: 'Safari: Asks you' }).click()
  await expect(ask).toBeVisible()
})

test('Fold is the last button of the first line, at one place whatever the window shows', async ({
  page,
}) => {
  const places: number[] = []
  for (const state of ['typed', 'chosen', 'working', 'says']) {
    await opened(page, state)
    const window = await page.locator('.lx-spot').boundingBox()
    const fold = await page.getByRole('button', { name: 'Fold' }).boundingBox()
    if (window === null || fold === null) throw new Error(`no way to fold ${state}`)
    places.push(Math.round(window.x + window.width - fold.x - fold.width))
  }
  expect(new Set(places).size).toBe(1)
  await page.getByRole('button', { name: 'Fold' }).click()
  await expect(page.getByRole('button', { name: 'Open Wing' })).toBeVisible()
  await expect(page.locator('.lx-spot-open')).toHaveCount(0)
})

test('folded it is one small button, with nothing else to press', async ({ page }) => {
  await opened(page, 'folded')
  await expect(page.getByRole('button', { name: 'Open Wing' })).toBeVisible()
  await expect(page.getByRole('button')).toHaveCount(1)
  const small = await page.locator('.lx-spot').boundingBox()
  expect(small?.width).toBe(small?.height)
})

test('folded, the other sessions are the pictures of their apps, and it is no taller', async ({
  page,
}) => {
  const height = async () => (await page.locator('.lx-spot').boundingBox())?.height
  await opened(page, 'folded')
  const alone = await height()
  await opened(page, 'works')
  const stack = page.getByRole('group', { name: 'Sessions in other apps' })
  await expect(stack.getByRole('button', { name: 'Safari: Working' })).toBeVisible()
  expect(await height()).toBe(alone)
})

test('the sessions before are listed by the stack, and one that is picked goes on', async ({
  page,
}) => {
  await opened(page, 'sessions')
  const before = page.getByRole('menuitemradio')
  await expect(before.first()).toHaveAttribute('aria-checked', 'true')
  // Its title: one that is open says no time.
  const words = ((await before.nth(1).textContent()) ?? '').replace(/\d\d:\d\d$/, '')
  // By the keys alone, which go back to the field.
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(before).toHaveCount(0)
  await expect(page.locator('.lx-composer-input')).toBeFocused()
  // By the keys the search of sessions has in Localix Code.
  await page.keyboard.press('Meta+Shift+A')
  await expect(before.first()).toContainText(words)
})

for (const [way, back] of [
  ['its line', (page: Page) => page.getByRole('button', { name: 'Back from Screenshot' }).click()],
  ['Escape', (page: Page) => page.keyboard.press('Escape')],
] as const) {
  test(`a picture opened large goes back to the talk by ${way}`, async ({ page }) => {
    await opened(page, 'enlarged')
    const large = page.getByRole('dialog', { name: 'Screenshot' })
    await expect(large).toBeVisible()
    // As tall as the picture is, with nothing left empty over and under it.
    const [stage, picture] = [
      await large.boundingBox(),
      await large.getByRole('img', { name: 'Screenshot' }).boundingBox(),
    ]
    expect(Math.abs((stage?.height ?? 0) - (picture?.height ?? 0))).toBeLessThan(2)
    await back(page)
    await expect(large).toHaveCount(0)
    await expect(page.locator('.lx-composer-input')).toBeVisible()
  })
}
