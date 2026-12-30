/**
 * The field worked by the keyboard at a real localixd: `@` offers everything a chat may be given
 * (the changes, Git, sessions, terminals, projects, files), a kind opens in place and its things
 * attach, typed letters find a commit with no level opened; ↑ brings back what was sent, after the
 * page is loaded again too, and ↓ what was being written.
 */
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const field = (page: Page) => page.getByRole('textbox', { name: 'Message' })
const list = (page: Page) => page.getByRole('listbox', { name: 'Context' })
const shot = (page: Page, name: string) =>
  process.env['LOCALIX_SHOTS'] === undefined
    ? undefined
    : page.screenshot({ path: `${process.env['LOCALIX_SHOTS']}/${name}.png` })

/** Sends the first message of a chat, once the agent can take one. */
async function send(page: Page, words: string): Promise<void> {
  await field(page).fill(words)
  await expect(page.getByRole('button', { name: /^Send/ })).toBeEnabled({ timeout: 20_000 })
  await field(page).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('tab', { name: words }).waitFor({ timeout: 20_000 })
}

/** A new chat beside it, its field drawn. */
async function another(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+Alt+n')
  await expect(page.getByRole('list', { name: 'Start with' })).toBeVisible()
}

test.beforeEach(async ({ page }) => {
  // Told once, on the first start of a computer, whenever its voice is ready.
  const told = page.getByRole('alertdialog').getByRole('button', { name: 'Done' })
  await page.addLocatorHandler(told, () => told.click())
  await page.goto('/')
  await expect(field(page)).toBeVisible({ timeout: 20_000 })
})

test('@ offers every kind, and each leads to its own', async ({ page }) => {
  await send(page, 'Hello there')
  await another(page)
  await field(page).pressSequentially('see @')
  for (const name of [/^Changes/, /^Git/, /^Sessions/, /^Projects/, /^README/])
    await expect(list(page).getByRole('option', { name }).first()).toBeAttached()
  await shot(page, 'at-top')
  await list(page)
    .getByRole('option', { name: /^Sessions/ })
    .click()
  await expect(list(page).getByRole('option').first()).toContainText('Hello there')
  await shot(page, 'at-sessions')
  await page.keyboard.press('Backspace')
  await list(page).getByRole('option', { name: /^Git/ }).click()
  await expect(list(page).getByRole('option', { name: /^Working changes/ })).toBeVisible()
  await shot(page, 'at-git')
  await page.keyboard.press('Enter')
  await expect(field(page)).toContainText('alpha')
  await field(page).pressSequentially('@start')
  await expect(
    list(page)
      .getByRole('option', { name: /^start/ })
      .first(),
  ).toBeVisible()
  await shot(page, 'at-typed')
})

test('↑ brings back what was sent, on a new load too, and ↓ what was written', async ({ page }) => {
  await send(page, 'Say one')
  await page.reload()
  await expect(field(page)).toBeVisible({ timeout: 20_000 })
  await another(page)
  await field(page).fill('half')
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowUp')
  await expect(field(page)).toHaveText('Say one')
  await shot(page, 'recalled')
  await page.keyboard.press('ArrowDown')
  await expect(field(page)).toHaveText('half')
})

test('a queued message with changes attached comes back to edit, and goes again whole', async ({
  page,
}) => {
  await send(page, 'slow 3000 20')
  await field(page).pressSequentially('look at @chang')
  await list(page)
    .getByRole('option', { name: /^Changes/ })
    .first()
    .click()
  await page.keyboard.press('Enter')
  const waits = page.getByRole('region', { name: 'Queued prompts' })
  await expect(waits.getByRole('listitem')).toContainText('look at Changes')
  await shot(page, 'queued')
  await waits.getByRole('button', { name: 'Edit' }).click()
  await expect(waits).toBeHidden()
  await expect(field(page)).toContainText(/look at\s*Changes in/)
  await shot(page, 'queue-edited')
  await page.keyboard.type(' again')
  await page.keyboard.press('Enter')
  await expect(waits.getByRole('listitem')).toContainText(/look at Changes in .* again/)
})
