/**
 * The window over other apps as a person uses it, in a browser that draws it: an answer is asked for
 * where the field was, with the line under it still there; a question from another app comes out of the
 * stack and folds back into it; the stack is pictures or lines, as it was left; a picture opened
 * large goes back to the talk.
 */
import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

const opened = async (page: Page, state: string): Promise<void> => {
  await page.goto(`/?spot=${state}`)
  await page.waitForSelector('html[data-pressed]')
}

test('a question stands in the field’s place at once, over the line that says so', async ({
  page,
}) => {
  await opened(page, 'asks')
  await expect(page.getByText('Press “Submit registration” in Safari?')).toBeVisible()
  await expect(page.locator('.lx-composer-input')).toHaveCount(0)
  await expect(page.locator('.lx-spot-foot')).toContainText('Waits for you')
  await expect(page.getByRole('button', { name: 'Don’t' })).toBeVisible()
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

test('the stack unfolds to a line for each app and folds to their pictures', async ({ page }) => {
  await opened(page, 'works')
  const stack = page.getByRole('group', { name: 'Sessions in other apps' })
  const small = await stack.boundingBox()
  await stack.getByRole('button', { name: 'Unfold' }).click()
  await expect(stack.getByRole('button', { name: 'Stop Safari' })).toBeVisible()
  await expect(stack.getByRole('button', { name: 'Close Mail' })).toBeVisible()
  await stack.getByRole('button', { name: 'Close Mail' }).click()
  await expect(stack.getByText('Mail')).toHaveCount(0)
  await stack.getByRole('button', { name: 'Fold' }).click()
  await expect(stack.getByRole('button', { name: 'Safari: Working' })).toBeVisible()
  expect((await stack.boundingBox())?.height).toBe(small?.height)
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
