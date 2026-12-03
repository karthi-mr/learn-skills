// The file explorer in the code playground: new file, rename, delete, and resizing it (side by side too).
import { test, expect } from './fixtures.js'

const explorer = (page) => page.locator('aside.fx').first()

async function confirmIfAsked(page) {
  const dialog = page.getByRole('dialog')
  if (await dialog.isVisible().catch(() => false)) await dialog.getByRole('button', { name: /delete/i }).click()
}

test('create, rename and delete a file in the Python playground', async ({ page }) => {
  await page.goto('/playground?lang=python')
  const fx = explorer(page)
  await expect(fx).toBeVisible()
  await fx.getByRole('button', { name: 'New file', exact: true }).click()
  const name = fx.getByRole('textbox', { name: 'File name' })
  await name.fill('helpers.py')
  await name.press('Enter')
  const row = fx.getByRole('button', { name: 'helpers.py', exact: true })
  await expect(row).toBeVisible()

  await row.dblclick()                                       // double-click renames
  await expect(name).toBeVisible()
  await name.fill('tools.py')
  await name.press('Enter')
  await expect(fx.getByRole('button', { name: 'tools.py', exact: true })).toBeVisible()
  await expect(row).toHaveCount(0)

  await fx.getByRole('button', { name: 'tools.py', exact: true }).click()
  await page.keyboard.press('F2')                            // F2 too
  await expect(name).toBeVisible()
  await name.press('Escape')

  await fx.getByRole('button', { name: 'tools.py', exact: true }).hover()
  await fx.getByRole('button', { name: 'Delete tools.py' }).click()
  await confirmIfAsked(page)
  await expect(fx.getByRole('button', { name: 'tools.py', exact: true })).toHaveCount(0)
})

test('the explorer can be resized, side by side too, and keeps its width', async ({ page }) => {
  await page.goto('/playground?lang=python')
  await page.evaluate(() => localStorage.setItem('skillforge.playground.layout', 'side'))
  await page.reload()
  const fx = explorer(page)
  await expect(fx).toBeVisible()
  const before = (await fx.boundingBox()).width
  const handle = fx.getByRole('separator', { name: 'Resize the explorer' })
  const h = await handle.boundingBox()
  await page.mouse.move(h.x + h.width / 2, h.y + 40)
  await page.mouse.down()
  await page.mouse.move(h.x + h.width / 2 + 60, h.y + 40, { steps: 4 })
  await page.mouse.move(h.x + h.width / 2 + 100, h.y + 40, { steps: 4 })
  await page.mouse.up()
  const after = (await fx.boundingBox()).width
  expect(after).toBeGreaterThan(before + 80)

  await handle.focus()
  await page.keyboard.press('ArrowLeft')
  await expect.poll(async () => (await fx.boundingBox()).width).toBeLessThan(after - 5)
  const kept = Math.round((await fx.boundingBox()).width)

  await page.reload()
  await expect.poll(async () => Math.round((await explorer(page).boundingBox()).width)).toBe(kept)
  await explorer(page).getByRole('separator', { name: 'Resize the explorer' }).dblclick()     // back to the default
  await expect.poll(async () => (await explorer(page).boundingBox()).width).toBeLessThan(kept - 50)
})
