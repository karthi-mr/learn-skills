// v1.0.174: the Celery & Background Jobs course — a lesson runs a real worker, and a project opens with its given files.
import { test, expect, passQuiz } from './fixtures.js'

const COURSE = '/api/topics/celery'

test('a Celery lesson runs a real worker in the page', async ({ page, account }) => {
  expect((await account.api.post(`${COURSE}/enroll`)).ok()).toBeTruthy()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/learn/celery')
  await expect(page.getByText('Your First Background Job').first()).toBeVisible()
  await expect(page.getByText('Capstone: An Export Service').first()).toBeVisible()
  await passQuiz(account.api, `${COURSE}/modules/first-job/sections/why-background/quiz`)   // opens the second lesson
  await page.goto('/learn/celery/first-job/first-task')
  await expect(page.getByRole('heading', { level: 1, name: 'A Task and a Worker' })).toBeVisible()
  const runner = page.locator('.pyrun').first()
  await runner.getByRole('button', { name: /^Run/ }).click()
  await expect(runner.getByText(/result: 5/)).toBeVisible({ timeout: 30_000 })
})

test('the order desk project opens with its files and can be stepped through', async ({ page, account }) => {
  test.setTimeout(120_000)
  expect((await account.api.post(`${COURSE}/enroll`)).ok()).toBeTruthy()
  const mod = await (await account.api.get(`${COURSE}/modules/first-job`)).json()
  for (const s of mod.sections) await passQuiz(account.api, `${COURSE}/modules/first-job/sections/${s.slug}/quiz`)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/learn/celery/first-job/project')
  await expect(page.getByText('kit.py').first()).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('shop.py').first()).toBeVisible()
  await page.getByRole('button', { name: 'Visualize' }).click()
  await expect(page.locator('.viz')).toContainText('NotImplementedError', { timeout: 40_000 })   // the starter's place_order
})
