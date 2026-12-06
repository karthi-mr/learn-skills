// A FastAPI app in the Playground: Run starts it as a live server (no tab), then becomes Restart.
import { test, expect } from './fixtures.js'

test('Run starts a FastAPI app and becomes Restart', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/playground?lang=python')
  await page.getByRole('button', { name: 'FastAPI app' }).first().click()
  const bar = page.locator('.pyrun-bar')
  const run = bar.getByRole('button', { name: 'Run', exact: true })
  await expect(run).toBeVisible()
  await expect(bar.getByRole('button', { name: /Open app/ })).toBeVisible()
  await run.click()
  await expect(page.getByText('Your app is running')).toBeVisible({ timeout: 60_000 })
  await expect(bar.getByRole('button', { name: /Running ✓|Restart/ })).toBeVisible()
  await expect(bar.getByRole('button', { name: 'Restart', exact: true })).toBeVisible({ timeout: 10_000 })
  await page.screenshot({ path: 'test-results/run-button.png' })
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(page.getByText('Your app is running')).toBeHidden()
  await expect(bar.getByRole('button', { name: 'Run', exact: true })).toBeVisible()
})

test('a model from another file gets its fields after `filter.`', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/playground?lang=python')
  const fx = page.locator('aside.fx').first()
  await fx.getByRole('button', { name: 'New file', exact: true }).click()
  const name = fx.getByRole('textbox', { name: 'File name' })
  await name.fill('schemas.py')
  await name.press('Enter')
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
  const editor = page.locator('.cm-content:visible').first()
  const replace = async (text) => { await editor.click(); await page.keyboard.press(`${mod}+A`); await page.keyboard.insertText(text) }
  await expect(page.getByRole('tab', { name: /schemas\.py/ }).or(page.locator('.file-tab', { hasText: 'schemas.py' })).first()).toBeVisible()
  await replace('from pydantic import BaseModel, Field\n\n\nclass FilterParams(BaseModel):\n    completed: bool | None = None\n    limit: int = Field(default=20, le=100)\n')
  await fx.getByRole('button', { name: /^main\.py/ }).first().click()
  await replace('from typing import Annotated\nfrom fastapi import FastAPI, Query\nfrom schemas import FilterParams\n\napp = FastAPI()\n\n\n@app.get("/tasks")\ndef fetch_all_tasks(\n    filter: Annotated[FilterParams, Query()],\n):\n    return filter')
  await page.keyboard.type('.')
  const list = page.locator('.cm-tooltip-autocomplete')
  await expect(list).toBeVisible()
  const options = await list.locator('li').allInnerTexts()
  await page.screenshot({ path: 'test-results/imported-model.png' })
  expect(options[0]).toMatch(/^(completed|limit)/)
  expect(options.join('|')).toMatch(/limit/)
})
