/**
 * A long message spoken into a field too low for it: the newest words stay in sight, whole, as they
 * are heard and as they become the message, though nobody scrolls.
 */
import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 375, height: 220 } })

test('the field follows the voice', async ({ page }) => {
  await page.goto('/?voice=speak&width=355&height=200&appearance=dark')
  const field = page.locator('.cm-scroller')
  await expect(page.locator('.lx-voice-words')).toContainText('then run the', { timeout: 15_000 })
  expect(await field.evaluate((box) => box.scrollHeight - box.clientHeight)).toBeGreaterThan(0)
  await expect
    .poll(async () => {
      const [word, box] = [
        await page.locator('.lx-voice-word').last().boundingBox(),
        await field.boundingBox(),
      ]
      if (word === null || box === null) return Infinity
      return word.y + word.height - (box.y + box.height)
    })
    .toBeLessThanOrEqual(0.5)
  await page.getByRole('button', { name: 'Done (Enter)' }).click()
  await expect(page.locator('.lx-voice-words')).toHaveCount(0)
  expect(await field.evaluate((box) => box.scrollTop)).toBeGreaterThan(0)
})
