// The React playground with several files: components, a util and a stylesheet bundled into the preview.
import { test, expect } from './fixtures.js'

test('the "Components in files" example builds and renders', async ({ page }) => {
  await page.goto('/playground?lang=react')
  await page.getByRole('button', { name: 'Components in files' }).click()
  const fx = page.locator('aside.fx').first()
  await expect(fx.getByRole('button', { name: /^components/ }).first()).toBeVisible()
  const preview = page.frameLocator('iframe').first()
  await expect(preview.getByRole('heading', { name: 'Shop' })).toBeVisible({ timeout: 45_000 })
  await expect(preview.getByText('Backpack')).toBeVisible()
})
