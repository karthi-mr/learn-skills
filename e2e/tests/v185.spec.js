// v1.0.185: courses first on Topics, one bright next step in a module, Account tabs, Insights with Summary, tabs in one row.
import { test, expect, passQuiz } from './fixtures.js'

test.use({ viewport: { width: 1440, height: 900 } })

test('Topics shows courses on the first screen, and learning paths unfold', async ({ page }) => {
  await page.goto('/topics')
  const card = page.locator('.topics-section .card').first()
  await expect(card).toBeVisible()
  expect((await card.boundingBox()).y).toBeLessThan(700)
  await expect(page.locator('.path')).toHaveCount(0)
  const toggle = page.getByRole('button', { name: /Learning paths/ })
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  expect(await page.locator('.path').count()).toBeGreaterThan(3)
  await toggle.click()
  await expect(page.locator('.path')).toHaveCount(0)
})

test('a module has one bright lesson button, and a locked project leads to the next quiz', async ({ page, account }) => {
  await account.api.post('/api/topics/linux/enroll')
  const topic = await (await account.api.get('/api/topics/linux')).json()
  const slug = topic.modules[0].slug
  const base = `/api/topics/linux/modules/${slug}`
  const mod = await (await account.api.get(base)).json()
  if (!mod.sections[0].passed) await passQuiz(account.api, `${base}/sections/${mod.sections[0].slug}/quiz`)
  await page.goto(`/learn/linux/${slug}`)
  await expect(page.locator('.section-item.next')).toHaveCount(1)
  await expect(page.locator('.section-actions .btn-primary')).toHaveCount(1)
  await expect(page.locator('.section-item.next')).toContainText('Up next')
  await page.goto(`/learn/linux/${slug}/project`)
  await page.getByRole('link', { name: 'Go to the next quiz' }).click()
  await expect(page).toHaveURL(new RegExp(`/learn/linux/${slug}/${mod.sections[1].slug}/quiz$`))
})

test('Account tabs switch by click and arrow keys, and old links open the right one', async ({ page }) => {
  await page.goto('/account')
  await expect(page.locator('#devices')).toHaveCount(0)
  await page.getByRole('tab', { name: 'Security' }).click()
  await expect(page.locator('#two-step')).toBeVisible()
  await expect(page).toHaveURL(/#security$/)
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('tab', { name: 'Emails' })).toBeFocused()
  await expect(page.locator('.account-card')).toHaveCount(1)
  for (const [hash, tab] of [['passkeys', 'Security'], ['devices', 'Security'], ['certificates', 'Certificates & purchases']]) {
    await page.goto('/')
    await page.goto(`/account#${hash}`)
    await expect(page.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true')
  }
})

test('Insights and the summary are two tabs of one menu item', async ({ page }) => {
  await page.goto('/insights')
  await expect(page.locator('.topnav a[href="/summary"]')).toHaveCount(0)
  await page.getByRole('link', { name: 'Progress summary' }).click()
  await expect(page).toHaveURL(/\/summary$/)
  await expect(page.locator('.topnav a[href="/insights"]')).toHaveClass(/active/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
})

for (const width of [1280, 1440]) {
  test(`the playground's languages fit in one row at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/playground?lang=python')
    await expect(page.locator('.pg-tab').first()).toBeVisible()
    const r = await page.locator('.pg-tabs').evaluate((el) => ({
      rows: new Set([...el.querySelectorAll('.pg-tab')].map((t) => Math.round(t.getBoundingClientRect().top))).size,
      cut: el.scrollWidth - el.clientWidth,
    }))
    expect(r.rows).toBe(1)
    expect(r.cut).toBeLessThanOrEqual(1)
  })
}
