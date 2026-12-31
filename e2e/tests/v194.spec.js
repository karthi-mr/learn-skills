// v1.0.194: live sheets in lessons — formulas in neighbouring columns stay in their own cells, and a challenge nobody
// has started yet shows ? instead of an error.
import { test, expect } from './fixtures'

test('formula cells stay table cells and an untouched challenge shows no error', async ({ page, account }) => {
  await account.api.post('/api/topics/spreadsheets/enroll')
  expect((await account.api.put('/api/topics/spreadsheets/view-mode', { data: { enabled: true } })).ok()).toBeTruthy()
  await page.goto('/learn/spreadsheets/functions/ranking-statistics')
  const growth = page.locator('.sheet-runner', { hasText: 'Monthly growth' })
  await expect(growth.locator('td.fx')).not.toHaveCount(0)
  const wrong = await page.locator('.sr-grid td').evaluateAll((cells) => cells.filter((c) => getComputedStyle(c).display !== 'table-cell').length)
  expect(wrong).toBe(0)

  const challenge = page.locator('.sheet-challenge', { hasText: 'Rank a score' })
  await expect(challenge.locator('td.target')).toHaveText('?')
  await expect(challenge.locator('.sc-error')).toHaveCount(0)
  await challenge.getByLabel('Formula for C2').fill('=RANK.EQ(B2, $B$2:$B$6)')
  await expect(challenge.locator('td.target')).toHaveText('3')
  await challenge.getByLabel('Formula for C2').fill('=NOPE(1)')
  await expect(challenge.locator('.sc-error')).toBeVisible()
})

test('formula cells in the spreadsheet playground are table cells too', async ({ page }) => {
  await page.goto('/playground?lang=spreadsheet')
  await expect(page.locator('.ss-grid td.fx').first()).toBeVisible()
  expect(await page.locator('.ss-grid td.fx').first().evaluate((c) => getComputedStyle(c).display)).toBe('table-cell')
})

test('a SQL challenge with a longer task shows only the task', async ({ page, account }) => {
  await account.api.post('/api/topics/sql-postgres/enroll')
  expect((await account.api.put('/api/topics/sql-postgres/view-mode', { data: { enabled: true } })).ok()).toBeTruthy()
  await page.goto('/learn/sql-postgres/advanced-queries/classic-patterns')
  const challenges = page.locator('.sql-challenge')
  await expect(challenges).toHaveCount(3)
  for (const text of await challenges.allInnerTexts()) expect(text).not.toMatch(/^\s*\|/m)
  await expect(challenges.first()).toContainText('For every category, return the category_id')
})
