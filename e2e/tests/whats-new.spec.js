// v1.0.167: the What's new page (release notes) — public, reachable from the footer and the account menu.
import { test, expect } from './fixtures'

test("What's new lists the release notes and clears the new dot", async ({ page, account }) => {
  void account
  await page.goto('/')
  await page.evaluate(() => localStorage.removeItem('sf-whats-new-seen'))
  await page.reload()
  await expect(page.locator('.wn-dot-avatar')).toBeVisible()                // a version not looked at yet
  await page.getByRole('button', { name: 'Your account menu' }).click()
  await page.getByRole('menuitem', { name: /What's new/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: /What.s new/ })).toBeVisible()
  const first = page.locator('.wn-item').first()
  await expect(first.locator('.wn-pill-latest')).toBeVisible()               // newest entry, and it's this version
  await expect(first.locator('.wn-pill-yours')).toBeVisible()
  await expect(page.locator('.wn-item')).toHaveCount(12)
  await page.getByRole('button', { name: /Show \d+ older releases/ }).click()
  await expect(page.locator('.wn-month').last().locator('.wn-month-title')).toHaveText('Earlier')
  await page.getByRole('searchbox', { name: 'Search the release notes' }).fill('Redis playground tab')
  await expect(page.locator('.wn-item')).toHaveCount(1)
  await expect(page.locator('.wn-ver')).toHaveText('v1.0.153')
  await page.getByRole('button', { name: 'Clear the search' }).click()
  await page.getByRole('group', { name: 'Filter by topic' }).getByRole('button', { name: /^Security/ }).click()
  const tagged = page.locator('.wn-item')
  await expect(tagged.first()).toBeVisible()
  for (const item of await tagged.all()) await expect(item.locator('.wn-tag', { hasText: 'Security' })).toBeVisible()
  await page.getByRole('button', { name: 'November 2026' }).click()          // jump to a month
  await expect(page.locator('#m-2026-11')).toBeInViewport()
  await page.goto('/')
  await expect(page.locator('.wn-dot-avatar')).toHaveCount(0)               // seen
  await page.locator('.footer .version-badge').click()                      // the footer version links here too
  await expect(page).toHaveURL(/\/whats-new$/)
})

test("What's new is public", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage()
  await page.goto('/whats-new')
  await expect(page.getByRole('heading', { level: 1, name: /What.s new/ })).toBeVisible()
  await expect(page.locator('.wn-item').first()).toBeVisible()
})
