// Your own types after a dot and in typed objects, in every language playground: a model / interface from another
// file, a JSDoc type in plain JavaScript, and a notebook cell using a class another cell defines.
import { test, expect } from './fixtures.js'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
const list = (page) => page.locator('.cm-tooltip-autocomplete')
async function newFile(page, name) {
  const fx = page.locator('aside.fx').first()
  await fx.getByRole('button', { name: 'New file', exact: true }).click()
  const box = fx.getByRole('textbox', { name: 'File name' })
  await box.fill(name)
  await box.press('Enter')
  await expect(page.locator('.file-tab, [role="tab"]').filter({ hasText: name }).first()).toBeVisible()
}
async function replaceCode(page, text) {
  await page.locator('.cm-content:visible').first().click()
  await page.keyboard.press(`${mod}+A`)
  await page.keyboard.insertText(text)
}
const options = async (page) => { await expect(list(page)).toBeVisible(); return list(page).locator('li').allInnerTexts() }
// the first two suggestions are the two fields (the label, then its detail: "completedFilterParams")
const firstTwo = async (page) => (await options(page)).slice(0, 2).map((o) => /^(completed|limit)/.exec(o)?.[1] || o).sort()

test('TypeScript: an interface from another file — after `filter.` and inside a typed `{ }`', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/playground?lang=typescript')
  await newFile(page, 'schemas.ts')
  await replaceCode(page, 'export interface Base {\n  /** page size */\n  limit: number\n}\n\nexport interface FilterParams extends Base {\n  completed?: boolean\n}\n')
  await page.locator('aside.fx').first().getByRole('button', { name: /^main\.ts/ }).first().click()
  await replaceCode(page, "import { FilterParams } from './schemas'\n\nfunction fetchAll(\n  filter: Partial<FilterParams>,\n) {\n  return filter")
  await page.keyboard.type('.')
  expect(await firstTwo(page)).toEqual(['completed', 'limit'])
  await page.screenshot({ path: 'test-results/ts-imported-interface.png' })
  await page.keyboard.press('Escape')
  await page.keyboard.insertText('\n}\n\nconst p: FilterParams = { ')
  await page.keyboard.press('Control+Space')
  expect(await firstTwo(page)).toEqual(['completed', 'limit'])
  await page.waitForTimeout(200)                             // CodeMirror ignores Enter for a moment after the list opens
  await page.keyboard.press('Enter')
  await page.screenshot({ path: 'test-results/ts-object-fields.png' })
  await expect(page.locator('.cm-content:visible').first()).toContainText(/\{ (completed|limit): /)
})

test('JavaScript: a JSDoc @typedef and @param type', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/playground?lang=javascript')
  await replaceCode(page, '/**\n * @typedef {Object} FilterParams\n * @property {boolean} completed - done or not\n * @property {number} limit - how many\n */\n\n/** @param {FilterParams} filter */\nfunction fetchAll(filter) {\n  return filter')
  await page.keyboard.type('.')
  expect(await firstTwo(page)).toEqual(['completed', 'limit'])
})

test('Python notebook: a cell knows the model another cell defines', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/playground?lang=notebook')
  await page.getByRole('button', { name: 'New notebook' }).first().click()
  // the new notebook opens once the server has saved it: typing before that goes into the old one, which it then replaces
  await expect(page.locator('.snb-doc-btn')).toContainText('Untitled notebook')
  const first = page.locator('.snb-cell .cm-content').first()
  await first.click()
  await page.keyboard.insertText('from pydantic import BaseModel\n\nclass FilterParams(BaseModel):\n    completed: bool = False\n    limit: int = 20\n')
  await page.locator('.snb-add').first().getByRole('button', { name: 'Code' }).click({ force: true })
  const second = page.locator('.snb-cell .cm-content').nth(1)
  await second.click()
  await page.keyboard.insertText('from typing import Annotated\nfrom fastapi import Query\n\ndef f(filter: Annotated[FilterParams, Query()]):\n    return filter')
  await page.keyboard.type('.')
  expect(await firstTwo(page)).toEqual(['completed', 'limit'])
  await page.screenshot({ path: 'test-results/notebook-cells.png' })
})
