// v1.0.178: start a course over from its page.
import { test, expect, passQuiz } from './fixtures'

test('starting over clears the course after a confirmation', async ({ page, account }) => {
  const outline = await (await account.api.get('/api/topics/statistics')).json()
  const m = outline.modules[0]
  await account.api.post('/api/topics/statistics/enroll')
  await account.api.post('/api/topics/statistics/reset')                  // a retry starts clean
  await page.goto('/learn/statistics')
  await expect(page.getByRole('button', { name: 'Leave course' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start over' })).toHaveCount(0)      // nothing to clear yet

  await passQuiz(account.api, `/api/topics/statistics/modules/${m.slug}/sections/${m.sections[0].slug}/quiz`)
  await page.evaluate((slug) => {
    localStorage.setItem(`skillforge.notebook.statistics.${slug}`, '{"a":"1"}')
    localStorage.setItem('skillforge.notebook.python.x', '{"a":"1"}')
  }, m.slug)
  await page.reload()
  await page.getByRole('button', { name: 'Start over' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText("It can't be undone")
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  expect((await (await account.api.get('/api/topics/statistics')).json()).xp).toBeGreaterThan(0)

  await page.getByRole('button', { name: 'Start over' }).click()
  await dialog.getByRole('button', { name: 'Start over' }).click()
  await expect(page.getByText("You're back at module 1.")).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start over' })).toHaveCount(0)
  const after = await (await account.api.get('/api/topics/statistics')).json()
  expect([after.xp, after.percent, after.enrolled]).toEqual([0, 0, true])
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('skillforge.notebook.')))).toEqual(['skillforge.notebook.python.x'])
})
