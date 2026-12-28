// v1.0.188: the public profile, from Account to the page a signed-out visitor sees.
import { test, expect } from './fixtures.js'

test('a learner turns on a public profile, shares it and turns it off', async ({ page, account, browser, baseURL }) => {
  const handle = `e2e-${Date.now().toString(36)}`
  await page.goto('/account#public-profile')
  const card = page.locator('#public-profile')
  await expect(card.getByLabel('Show my public profile')).not.toBeChecked()
  // the server may need a confirmed email first (it does when it can send email), so the switch is tested as if it didn't
  const { needs_email: needsEmail } = await (await account.api.get('/api/me/public-profile')).json()
  await card.getByLabel(/^Address/).fill(handle)
  await card.getByLabel(/^About you/).fill('Learning in the open')
  await card.getByLabel(/^Link/).fill('github.com/e2e')
  if (!needsEmail) await card.getByLabel('Show my public profile').check()
  await card.getByRole('button', { name: 'Save profile' }).click()
  await expect(card.getByText(/^Saved\./)).toBeVisible()
  await card.getByRole('link', { name: 'Preview' }).click()
  await expect(page.getByRole('heading', { name: 'E2E Learner' })).toBeVisible()
  await expect(page.getByText('Preview: this is what others see')).toBeVisible()
  await expect(page.getByRole('link', { name: 'github.com/e2e' })).toHaveAttribute('rel', /nofollow.*noopener/)

  const visitor = await browser.newContext({ baseURL })            // signed out
  const tab = await visitor.newPage()
  await tab.goto(`/u/${handle}`)
  if (!needsEmail) {
    await tab.waitForURL(`**/profile/${handle}`)
    await expect(tab.getByText('Learning in the open')).toBeVisible()
    expect(await tab.content()).not.toContain(account.email)
    await account.api.put('/api/me/public-profile', { data: { handle, public: false } })
    await tab.reload()
  }
  await expect(tab.getByRole('heading', { name: 'This profile isn’t available' })).toBeVisible()
  await visitor.close()
})

test('a visitor sees certificates, projects and badges', async ({ page }) => {
  const at = '2026-12-01T00:00:00Z'
  await page.route('**/api/profiles/asha', (r) => r.fulfill({ json: { handle: 'asha', name: 'Asha Rao', bio: '', link: '',
    certificates: [{ kind: 'path', code: 'P1', title: 'Backend developer', exam_percent: null, issued_at: at }, { kind: 'course', code: 'C1', title: 'Python', exam_percent: 92, issued_at: at }],
    projects: [{ title: 'Order Desk', course: 'Celery', score: 95, finished_at: at }],
    badges: [{ id: 'certified', title: 'Certified', description: 'Earn a topic certificate', icon: 'award', achieved_at: at }] } }))
  await page.goto('/profile/asha')
  await expect(page.getByRole('link', { name: 'View the Python certificate' })).toHaveAttribute('href', '/certificate/C1')
  await expect(page.getByRole('link', { name: 'View the Backend developer certificate' })).toHaveAttribute('href', '/path-certificate/P1')
  await expect(page.getByText('Final exam 92%')).toBeVisible()
  await expect(page.getByText('95/100')).toBeVisible()
  await expect(page.getByText('Certified', { exact: true })).toBeVisible()
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', 'noindex')
})
