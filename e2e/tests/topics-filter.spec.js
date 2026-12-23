// The Topics page's Enrolled / Not enrolled filter swaps the cards at once. They used to fade out one by one and keep
// their place meanwhile, so your few enrolled courses came up seconds after a long "Not enrolled" list.
import { test, expect } from './fixtures'

test('switching from Not enrolled to Enrolled shows the enrolled courses at once', async ({ page, account }) => {
  await account.api.post('/api/topics/python/enroll')
  const enrolled = (await (await account.api.get('/api/topics')).json()).filter((t) => t.enrolled).length
  await page.goto('/topics')
  const cards = page.locator('.topics-grid > div')
  await page.getByRole('tab', { name: 'Not enrolled' }).click()
  await expect(cards).not.toHaveCount(enrolled)
  await page.waitForTimeout(3000)                       // the switch before has settled
  const ms = await page.evaluate(async (want) => {
    const start = performance.now()
    document.querySelector('.topics-filter button:nth-child(2)').click()
    while (document.querySelectorAll('.topics-grid > div').length !== want && performance.now() - start < 10000) await new Promise(requestAnimationFrame)
    return performance.now() - start
  }, enrolled)
  expect(ms).toBeLessThan(800)
  await expect(page.getByRole('link', { name: /python/i }).first()).toBeVisible()
})
