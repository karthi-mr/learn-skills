// Hints bought with XP under a failing project check: a nudge first, then a more specific one; the XP is spent once.
import { test, expect, passQuiz } from './fixtures.js'

const TOPIC = 'python'
const MODULE = 'basics'

test('a failing check offers hints that cost XP and stay', async ({ page, account }) => {
  test.setTimeout(180_000)
  expect((await account.api.post(`/api/topics/${TOPIC}/enroll`)).ok()).toBeTruthy()
  const mod = await (await account.api.get(`/api/topics/${TOPIC}/modules/${MODULE}`)).json()
  for (const s of mod.sections) await passQuiz(account.api, `/api/topics/${TOPIC}/modules/${MODULE}/sections/${s.slug}/quiz`)
  const before = (await (await account.api.get(`/api/topics/${TOPIC}/modules/${MODULE}/project/hints`)).json()).balance

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`/learn/${TOPIC}/${MODULE}/project`)
  await page.getByRole('button', { name: 'Submit for grading' }).first().click()
  await expect(page.getByRole('heading', { name: /Not there yet/ })).toBeVisible({ timeout: 120_000 })
  const failing = page.locator('.crit.bad').first()
  await failing.getByRole('button', { name: /Get a hint: A nudge · 5 XP/ }).click()
  await expect(failing.locator('.hint-bought')).toHaveCount(1)
  await expect(failing.locator('.hint-bought-head')).toContainText('Hint 1 · A nudge')
  await failing.getByRole('button', { name: /A more specific hint: The idea to use · 10 XP/ }).click()
  await expect(failing.locator('.hint-bought')).toHaveCount(2)
  const after = (await (await account.api.get(`/api/topics/${TOPIC}/modules/${MODULE}/project/hints`)).json()).balance
  expect(after).toBe(before - 15)
  await failing.scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'test-results/hints.png' })
})
