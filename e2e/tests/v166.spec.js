// v1.0.166: the first-visit tour, the placement test, Account → Emails and path certificates on learning paths.
import { test, expect } from './fixtures'

test('the first-visit tour walks the top bar and can be replayed', async ({ page, account }) => {
  await account.api.post('/api/auth/me/tour', { data: { seen: false } })
  await page.goto('/')
  const card = page.getByRole('dialog', { name: 'Welcome to SkillForge 👋' })
  await expect(card).toBeVisible()
  await card.getByRole('button', { name: 'Show me' }).click()
  await expect(page.getByRole('dialog', { name: 'Dashboard' })).toBeVisible()
  await expect(page.locator('.tour-ring')).toBeVisible()                    // pointing at the nav link
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('dialog', { name: 'Topics and learning paths' })).toBeVisible()
  await page.locator('.tour-card').getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('dialog', { name: 'Dashboard' })).toBeVisible()
  await page.keyboard.press('Escape')                                       // skip
  await expect(page.locator('.tour')).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  await expect(page.locator('.tour')).toHaveCount(0)                        // remembered on the server
  // replay from the account menu, then go all the way to Finish
  await page.getByRole('button', { name: 'Your account menu' }).click()
  await page.getByRole('menuitem', { name: 'Take the tour' }).click()
  await expect(page.getByRole('dialog', { name: 'Welcome to SkillForge 👋' })).toBeVisible()
  await page.getByRole('button', { name: 'Show me' }).click()
  const next = page.locator('.tour-card').getByRole('button', { name: 'Next' })
  for (let i = 0; i < 20 && await next.isVisible(); i++) await next.click()
  await expect(page.getByRole('dialog', { name: 'Your account' })).toBeVisible()
  await page.locator('.tour-card').getByRole('button', { name: 'Finish' }).click()
  await expect(page.locator('.tour')).toHaveCount(0)
  // the tour closes at once and saves in the background, so wait for the save
  await expect.poll(async () => (await (await account.api.get('/api/auth/me')).json()).tour_seen).toBe(true)
})

test('the placement test skips nothing when every answer is "I don\'t know"', async ({ page, account }) => {
  await account.api.post('/api/topics/linux/enroll')
  await page.goto('/learn/linux')
  await page.getByRole('link', { name: 'Take the placement test' }).click()
  await expect(page.getByRole('heading', { name: /Already know some of/ })).toBeVisible()
  await page.getByRole('button', { name: 'Start the placement test' }).click()
  await expect(page.getByText(/question 1 of \d+/)).toBeVisible()
  for (let i = 0; i < 80 && !(await page.getByRole('button', { name: /See my result/ }).isVisible()); i++) {
    await page.getByRole('button', { name: "I don't know this yet" }).click()
  }
  await page.getByRole('button', { name: /See my result/ }).click()
  await expect(page.getByRole('heading', { name: 'Start from the beginning' })).toBeVisible()
  await expect(page.locator('.placement-table tbody tr').first()).toContainText('Start here')
  await page.getByRole('link', { name: /Start module 1/ }).click()
  await expect(page).toHaveURL(/\/learn\/linux\/[^/]+$/)
  await page.goto('/learn/linux')
  await expect(page.getByRole('link', { name: 'Take the placement test' })).toHaveCount(0)   // one try
})

test('Account → Emails turns the weekly email off and shows an example', async ({ page }) => {
  await page.goto('/account#emails')
  const box = page.locator('#emails')
  const toggle = box.getByRole('checkbox', { name: /Weekly progress email/ })
  await expect(toggle).toBeChecked()
  await toggle.uncheck()
  await expect(toggle).not.toBeChecked()
  await page.reload()
  await expect(page.locator('#emails').getByRole('checkbox', { name: /Weekly progress email/ })).not.toBeChecked()
  await page.locator('#emails').getByRole('button', { name: "See this week's email" }).click()
  await expect(page.locator('.email-preview')).toContainText('Your SkillForge week')
  await expect(page.locator('.email-preview')).toContainText('token=…')         // the unsubscribe token isn't shown
  await page.locator('#emails').getByRole('checkbox', { name: /Weekly progress email/ }).check()
})

test('learning paths show how far the path certificate is', async ({ page }) => {
  await page.goto('/topics')
  await page.getByRole('button', { name: /Learning paths/ }).click()
  const first = page.locator('.path').first()
  await expect(first.locator('.path-cert')).toContainText(/Path certificate: 0 of \d+ course certificates earned/)
})
