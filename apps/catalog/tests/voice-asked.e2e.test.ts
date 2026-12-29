/**
 * A question to who talks by voice: the microphone is open under it and says what to say, a key shuts
 * it and is the question's own, and the microphone stays there to be pressed.
 */
import { expect, test } from '@playwright/test'

test('a question is listened to by itself, and answered by the keys as ever', async ({ page }) => {
  await page.goto('/?voice=permission')
  await expect(page.getByText('Say “yes”, “no” or “always”')).toBeVisible()
  const stop = page.getByRole('button', { name: 'Stop Listening (Esc)' })
  await expect(stop).toBeVisible()
  // A key in a question's first moment was meant for something else.
  await page.waitForTimeout(700)
  await page.keyboard.press('ArrowDown')
  await expect(stop).toHaveCount(0)
  await expect(page.locator('.lx-choice[data-marked]')).toContainText('allow reading')
  await expect(page.getByRole('button', { name: 'Speak' })).toBeVisible()
})

test('a question asked over other apps is listened to with no window open', async ({ page }) => {
  await page.goto('/?spot=works-asks-aloud')
  await expect(page.getByText('Say “yes” or “no”')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Stop Listening (Esc)' })).toBeVisible()
})
