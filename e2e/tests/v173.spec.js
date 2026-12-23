// v1.0.173: the Statistics for Data Analysis course — a lesson example runs, and a notebook project reads its own CSV.
import { test, expect, passQuiz } from './fixtures.js'

const COURSE = '/api/topics/statistics'

test('a Statistics lesson runs its example in the page', async ({ page, account }) => {
  expect((await account.api.post(`${COURSE}/enroll`)).ok()).toBeTruthy()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/learn/statistics')
  await expect(page.getByText('Describing Data').first()).toBeVisible()
  await expect(page.getByText('Capstone: A Complete Analysis').first()).toBeVisible()
  await page.goto('/learn/statistics/describing-data/kinds-of-data')
  await expect(page.getByRole('heading', { level: 1, name: 'Kinds of Data' })).toBeVisible()
  const runner = page.locator('.pyrun').first()
  await runner.getByRole('button', { name: /^Run/ }).click()
  await expect(runner.getByText(/worst and best rating: poor good/)).toBeVisible({ timeout: 30_000 })
})

test('the salary project reads its data file', async ({ page, account }) => {
  test.setTimeout(120_000)
  expect((await account.api.post(`${COURSE}/enroll`)).ok()).toBeTruthy()
  const mod = await (await account.api.get(`${COURSE}/modules/describing-data`)).json()
  for (const s of mod.sections) await passQuiz(account.api, `${COURSE}/modules/describing-data/sections/${s.slug}/quiz`)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/learn/statistics/describing-data/project')
  await page.getByRole('button', { name: /^Run/ }).first().click()
  await expect(page.getByText('salary_k').last()).toBeVisible({ timeout: 40_000 })
})
