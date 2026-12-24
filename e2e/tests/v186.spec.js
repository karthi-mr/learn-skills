// v1.0.186: the next lesson shows once on the dashboard, and the Python web developer path.
import { test, expect, passQuiz } from './fixtures.js'

test('the dashboard shows the next lesson once, and other courses under Also in progress', async ({ page, account }) => {
  const start = async (topic) => {
    await account.api.post(`/api/topics/${topic}/enroll`)
    const m = (await (await account.api.get(`/api/topics/${topic}`)).json()).modules[0]
    await passQuiz(account.api, `/api/topics/${topic}/modules/${m.slug}/sections/${m.sections[0].slug}/quiz`)
  }
  await start('redis')
  await start('flask')
  await page.goto('/')
  const hero = page.locator('.continue-hero')
  await expect(hero).toHaveCount(1)
  const next = await hero.getAttribute('href')
  await expect(page.getByRole('heading', { name: 'Also in progress' })).toBeVisible()
  const rows = page.locator('.continue-row')
  await expect(rows.first()).toBeVisible()
  expect(await rows.evaluateAll((els) => els.map((e) => e.getAttribute('href')))).not.toContain(next)
})

test('the Python web developer path lists its seven courses', async ({ page }) => {
  await page.goto('/topics')
  await page.getByRole('button', { name: /Learning paths/ }).click()
  const path = page.locator('.path').filter({ hasText: 'Python web developer' })
  await expect(path.locator('.path-steps li')).toHaveCount(7)
  await expect(path.locator('.path-cert')).toContainText('of 7 course certificates')
})
