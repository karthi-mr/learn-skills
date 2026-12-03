// Focus view stays open on Esc — in the editor or anywhere else; only the button (or ⌘/Ctrl + Shift + F) leaves.
import { test, expect } from './fixtures.js'

test('Esc does not leave focus view', async ({ page }) => {
  await page.goto('/playground?lang=python')
  await page.getByRole('button', { name: 'Focus view', exact: true }).first().click()
  const layer = page.locator('.pgf')
  await expect(layer).toBeVisible()

  await page.locator('.pgf .cm-content').first().click()      // Esc while typing
  await page.keyboard.press('Escape')
  await page.locator('.pgf-head').click({ position: { x: 5, y: 5 } })   // Esc outside the editor
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(layer).toBeVisible()

  await layer.getByRole('button', { name: 'Leave focus view' }).first().click()
  await expect(layer).toHaveCount(0)
})

// every playground with a focus view: Esc (in its editor, its grid, or anywhere) never closes it
for (const lang of ['javascript', 'typescript', 'bash', 'web', 'react', 'notebook', 'spreadsheet', 'postgresql']) {
  test(`Esc does not leave focus view — ${lang}`, async ({ page }) => {
    await page.goto(`/playground?lang=${lang}`)
    await page.getByRole('button', { name: 'Focus view', exact: true }).first().click()
    const layer = page.locator('.pgf')
    await expect(layer).toBeVisible()
    const editor = layer.locator('.cm-content, .ss-grid, [role="grid"]').first()
    if (await editor.count()) { await editor.click(); await page.keyboard.press('Escape') }
    await page.locator('.pgf-head').click({ position: { x: 5, y: 5 } })
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(layer).toBeVisible()
    await layer.getByRole('button', { name: 'Leave focus view' }).first().click()
    await expect(layer).toHaveCount(0)
  })
}
