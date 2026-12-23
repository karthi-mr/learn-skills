// v1.0.172: the Machine Learning course — a lesson example runs, and a notebook project reads its own CSV (Visualize too).
import { test, expect, passQuiz } from './fixtures.js'

const COURSE = '/api/topics/machine-learning'

test('a Machine Learning lesson trains a model in the page', async ({ page, account }) => {
  expect((await account.api.post(`${COURSE}/enroll`)).ok()).toBeTruthy()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/learn/machine-learning')
  await expect(page.getByText('Your First Model').first()).toBeVisible()
  await expect(page.getByText('Capstone: Delivery Times').first()).toBeVisible()
  const mod = await (await account.api.get(`${COURSE}/modules/first-model`)).json()
  for (const x of mod.sections.slice(0, 2)) await passQuiz(account.api, `${COURSE}/modules/first-model/sections/${x.slug}/quiz`)   // unlocks lesson 3
  await page.goto(`/learn/machine-learning/first-model/${mod.sections[2].slug}`)
  const runner = page.locator('.pyrun').first()
  await runner.getByRole('button', { name: /^Run/ }).click()
  await expect(runner.getByText(/LinearRegression \[/)).toBeVisible({ timeout: 30_000 })
})

test('a notebook project reads its data file, and so does Visualize', async ({ page, account }) => {
  test.setTimeout(120_000)
  expect((await account.api.post(`${COURSE}/enroll`)).ok()).toBeTruthy()
  const mod = await (await account.api.get(`${COURSE}/modules/first-model`)).json()
  for (const s of mod.sections) await passQuiz(account.api, `${COURSE}/modules/first-model/sections/${s.slug}/quiz`)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/learn/machine-learning/first-model/project')
  await page.getByRole('button', { name: /^Run/ }).first().click()
  await expect(page.getByText('area_sqft').last()).toBeVisible({ timeout: 40_000 })
  await page.getByRole('button', { name: 'Visualize' }).first().click()
  const viz = page.locator('.viz')
  await expect(viz.getByText(/step \d+ of \d+/)).toBeVisible({ timeout: 40_000 })
  await expect(viz).not.toContainText('FileNotFoundError')
})
