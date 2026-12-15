// The Python notebook: input() asks under the cell, Shift+Tab help before any run, and the Files panel.
import { test, expect } from './fixtures.js'

async function newNotebook(page) {
  await page.goto('/playground?lang=notebook')
  await page.getByRole('button', { name: 'New notebook' }).first().click()
  // the new notebook opens once the server has saved it: typing before that goes into the old one, which it then replaces
  await expect(page.locator('.snb-doc-btn')).toContainText('Untitled notebook')
  const editor = page.locator('.snb-cell .cm-content').first()
  await expect(editor).toBeVisible()
  return editor
}

test('input() pauses the cell and the answer continues it', async ({ page }) => {
  const editor = await newNotebook(page)
  await editor.click()
  await page.keyboard.insertText("name = input('Name? ')\nprint('hi', name)")
  await page.keyboard.press('Shift+Enter')
  const answer = page.getByRole('textbox', { name: 'Answer: Name? ' })
  await expect(answer).toBeVisible({ timeout: 60_000 })
  await answer.fill('Asha')
  await answer.press('Enter')
  await expect(page.locator('.nb-out').first()).toContainText('hi Asha')
  await expect(page.locator('.nb-out').first()).toContainText('Name? Asha')
})

test('Shift+Tab shows help before any cell has run', async ({ page }) => {
  const editor = await newNotebook(page)
  await editor.click()
  await page.keyboard.insertText('len(')
  await page.keyboard.press('Shift+Tab')
  await expect(page.locator('.snb-doc-tip')).toContainText('len(obj', { timeout: 60_000 })
})

test('a file in the Files panel, then back to the notebook tab', async ({ page }) => {
  await newNotebook(page)
  const fx = page.locator('.snb-files aside.fx')
  await expect(fx).toBeVisible()
  await expect(fx.getByText('data', { exact: true })).toBeVisible()
  await fx.getByRole('button', { name: 'New file', exact: true }).click()
  const name = fx.getByRole('textbox', { name: 'File name' })
  await name.fill('helpers.py')
  await name.press('Enter')
  await expect(page.getByRole('tab', { name: /helpers\.py/ })).toBeVisible()
  await page.getByRole('tab', { name: /notebook\.ipynb/ }).click()       // this used to crash the page
  await expect(page.locator('.snb-cell').first()).toBeVisible()
  await fx.getByRole('button', { name: /Import helpers\.py/ }).click()
})
