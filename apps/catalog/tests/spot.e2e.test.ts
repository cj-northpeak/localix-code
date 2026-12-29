/**
 * The window over other apps as a person uses it, in a browser that draws it: an answer is asked for
 * where the field was, under the line that has Stop; at work it is one line, which a press unfolds and
 * typing gives its field back; a long answer opens at its top; another project is a press away; a question from another app comes out of the
 * stack and folds back into it; folded it is a small button in the corner; a picture opened large goes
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
  await page.getByRole('button', { name: 'Summarize' }).click()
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
  // The window under it is as it was: its field and what can be done there.
  await expect(page.locator('.lx-composer-input')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reply' })).toBeVisible()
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

test('folded it is one small button, with the way to hide it under the pointer', async ({
  page,
}) => {
  await opened(page, 'folded')
  const button = page.getByRole('button', { name: 'Open Wing' })
  const small = await page.locator('.lx-spot').boundingBox()
  expect(small?.width).toBe(small?.height)
  await expect(page.getByRole('button', { name: 'Hide' })).toHaveCount(0)
  await opened(page, 'folded-pointed')
  await page.getByRole('button', { name: 'Hide' }).click()
  await expect(button).toHaveCount(0)
})

test('folded, the other apps are their pictures, and a line each under the pointer', async ({
  page,
}) => {
  await opened(page, 'works')
  const stack = page.getByRole('group', { name: 'Sessions in other apps' })
  const height = async () => (await page.locator('.lx-spot').boundingBox())?.height
  await expect(stack.getByRole('button', { name: 'Safari: Working' })).toBeVisible()
  const small = await height()
  await opened(page, 'folded')
  expect(await height()).toBe(small)
  await opened(page, 'works-lines')
  await expect(stack.getByRole('button', { name: 'Stop Safari' })).toBeVisible()
  await stack.getByRole('button', { name: 'Close Mail' }).click()
  await expect(stack.getByText('Mail')).toHaveCount(0)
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
