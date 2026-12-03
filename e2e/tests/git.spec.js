// The Git playground's explorer: every change is a real command in the terminal; untracked files are renamed with
// mv (git mv refuses them).
import { test, expect } from './fixtures.js'

test('new file, then double-click to rename the untracked file', async ({ page }) => {
  await page.goto('/playground?lang=git')
  const fx = page.locator('.gp-fx aside.fx')
  await expect(fx).toBeVisible()
  await fx.getByRole('button', { name: 'New file', exact: true }).click()
  const name = fx.getByRole('textbox', { name: 'File name' })
  await name.fill('notes.md')
  await name.press('Enter')
  await expect(page.getByText('touch notes.md')).toBeVisible()
  const row = fx.getByRole('button', { name: /^notes\.md\b/ })
  await expect(row).toBeVisible()

  await row.dblclick()
  await expect(name).toBeVisible()
  await name.fill('ideas.md')
  await name.press('Enter')
  await expect(page.getByText('mv notes.md ideas.md')).toBeVisible()
  await expect(page.getByText(/not under version control/)).toHaveCount(0)
  await expect(fx.getByRole('button', { name: /^ideas\.md\b/ })).toBeVisible()
})
