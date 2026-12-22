// v1.0.168: "Was this lesson helpful?", the all-access pass page, Account → Invite friends and invite links on sign-up.
import { test, expect, fakePaidCourses } from './fixtures'

test('a learner rates a lesson, comments, and takes the answer back', async ({ page, account }) => {
  await account.api.post('/api/topics/python/enroll')
  const topic = await (await account.api.get('/api/topics/python')).json()
  const m = topic.modules[0]
  const s = m.sections[0]
  const url = `/api/topics/python/modules/${m.slug}/sections/${s.slug}/feedback`
  await account.api.put(url, { data: { helpful: null } })                 // start clean (the account is per worker)
  await page.goto(`/learn/python/${m.slug}/${s.slug}`)
  const box = page.getByRole('region', { name: 'Lesson feedback' })
  await expect(box.getByText('Was this lesson helpful?')).toBeVisible()
  await box.getByRole('button', { name: 'No' }).click()
  await expect(box.getByText('Thanks for telling us.')).toBeVisible()
  await box.getByLabel(/What could be better/).fill('The second example needs more explanation')
  await box.getByRole('button', { name: 'Send' }).click()
  await expect(box.getByText('Sent — thank you!')).toBeVisible()
  expect(await (await account.api.get(url)).json()).toEqual({ helpful: false, comment: 'The second example needs more explanation' })
  await page.reload()
  await expect(box.getByRole('button', { name: 'No' })).toHaveAttribute('aria-pressed', 'true')
  await box.getByRole('button', { name: 'No' }).click()                  // clicking again takes it back
  await expect(box.getByText('Was this lesson helpful?')).toBeVisible()
  await expect.poll(async () => (await (await account.api.get(url)).json()).helpful).toBe(null)
})

test('the all-access pass page shows the plans and the unlock dialog links to it', async ({ page, account }) => {
  await fakePaidCourses(page, 'dsa')
  await page.goto('/pass')
  await expect(page.getByRole('heading', { name: /Every course\. One price\./ })).toBeVisible()
  const plans = page.locator('.pass-plan')
  await expect(plans).toHaveCount(2)
  await expect(plans.filter({ hasText: 'Yearly' }).getByText('Best value')).toBeVisible()
  await expect(plans.filter({ hasText: 'Monthly' }).locator('.pass-price strong')).toHaveText('₹399')
  await expect(page.getByText('No auto-renewal', { exact: false }).first()).toBeVisible()
  // from a locked course: the unlock dialog offers the pass
  await account.api.post('/api/topics/dsa/enroll')
  await page.goto('/learn/dsa')
  await page.getByRole('button', { name: /Unlock full course/ }).click()
  const link = page.getByRole('link', { name: /Or open all \d+ courses/ })
  await expect(link).toBeVisible()
  await link.click()
  await expect(page).toHaveURL(/\/pass$/)
})

test('Account → Invite friends shows a code, and an invite link fills in sign-up', async ({ page, account, browser, baseURL }) => {
  await page.route('**/api/me/referrals', (route) => route.fulfill({ json: { enabled: true, code: 'ASHA7K2M', percent_off: 10, xp_each: 500, joined: 0, bought: 0, xp_earned: 0, my_discount: 0 } }))    // only shown while courses are paid
  await page.goto('/account#invite')
  const card = page.getByRole('heading', { name: 'Invite friends' }).locator('..')
  const code = (await page.getByTestId('referral-code').textContent()).trim()
  expect(code).toMatch(/^[A-Z0-9]{6,12}$/)
  await expect(card.getByLabel('Your invite link')).toHaveValue(new RegExp(`/login\\?ref=${code}$`))
  await expect(card.getByText('Signed up')).toBeVisible()
  // a signed-out visitor opening the link lands on "Create account" with the code filled in
  const ctx = await browser.newContext({ baseURL })
  const visitor = await ctx.newPage()
  await visitor.goto(`/login?ref=${code}`)
  await expect(visitor.getByRole('button', { name: 'Create account' }).last()).toBeVisible()
  await expect(visitor.getByLabel(/Invite code/)).toHaveValue(code)
  await ctx.close()
  void account
})
