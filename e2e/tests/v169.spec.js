// v1.0.169: Admin → a learner's courses → give an all-access pass, with the confirmation on top of the panel.
// The test account isn't an admin, so the admin answers are faked in the browser; the API has its own tests.
import { test, expect } from './fixtures'

test('an admin gives a pass, confirming on top of the panel', async ({ page }) => {
  const json = (body) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
  await page.route('**/api/auth/me', async (route) => {
    const res = await route.fetch()
    await route.fulfill(json({ ...(await res.json()), is_admin: true }))
  })
  const learner = { id: 999, name: 'Asha', email: 'asha@example.com', email_verified: true, created_at: '2026-12-01T00:00:00Z', last_active: null, enrollments: 0, quizzes: 0, projects: 0, certificates: 0 }
  const overview = {"revenue_paise": 0, "revenue_30d_paise": 0, "sales": 0, "sales_7d": 0, "unlocks_by_method": {}, "payments_enabled": false, "users": 0, "verified": 0, "new_7d": 0, "new_30d": 0, "active_7d": 0, "enrollments": 0, "certificates": 0, "courses": [], "recent_certificates": []}
  await page.route('**/api/admin/**', (route) => route.fulfill({ status: 404, contentType: 'application/json', body: '{"detail":"not in this test"}' }))
  await page.route('**/api/admin/overview', (route) => route.fulfill(json(overview)))
  await page.route(/\/api\/admin\/users(\?|$)/, (route) => route.fulfill(json({ total: 1, users: [learner] })))
  let given = 0
  let taken = 0
  let hidden = false
  await page.route('**/api/admin/users/999/access', (route) => route.fulfill(json({
    user: learner, pass_ends_at: given > taken ? '2099-01-21T00:00:00Z' : null, courses: [], profile: { handle: 'asha', public: true, hidden },
    passes: given > taken ? [{ id: 5, title: 'Monthly', paid: true, amount_paise: 39900, starts_at: '2026-12-22T00:00:00Z', ends_at: '2099-01-21T00:00:00Z' }] : [],
    pass_plans: [{ slug: 'month', title: 'Monthly', days: 30, price_paise: 39900, active: true }],
  })))
  await page.route('**/api/admin/users/999/pass', (route) => { given += 1; return route.fulfill(json({ ends_at: '2027-01-21T00:00:00Z' })) })
  await page.route('**/api/admin/users/999/pass/5', (route) => { taken += 1; return route.fulfill(json({ ends_at: null })) })
  await page.route('**/api/admin/users/999/profile', (route) => { hidden = route.request().postDataJSON().hidden; return route.fulfill(json({ handle: 'asha', public: true, hidden })) })
  await page.goto('/admin')
  await page.getByRole('row', { name: /asha@example\.com/ }).getByRole('button', { name: 'Courses' }).click()
  const panel = page.getByRole('dialog', { name: "Asha's courses" })
  const confirm = page.getByRole('dialog', { name: 'Give Asha the monthly pass?' })
  await panel.getByRole('button', { name: 'Give 30 days' }).click()
  await expect(confirm).toBeVisible()
  await page.keyboard.press('Escape')                                   // closes the confirmation, not the panel
  await expect(confirm).toHaveCount(0)
  await expect(panel).toBeVisible()
  expect(given).toBe(0)
  await panel.getByRole('button', { name: 'Give 30 days' }).click()
  await confirm.getByRole('button', { name: 'Give pass' }).click()      // a real click: fails if the panel covers it
  await expect(panel.getByText(/Done\. Every course is open to Asha until/)).toBeVisible()
  expect(given).toBe(1)
  // and takes it back (v1.0.186)
  await panel.getByRole('button', { name: 'Take back' }).click()
  const back = page.getByRole('dialog', { name: "Take back Asha's monthly pass?" })
  await expect(back.getByText(/doesn't refund the ₹399/)).toBeVisible()
  await back.getByRole('button', { name: 'Take it back' }).click()
  await expect(panel.getByText('Done. Asha has no pass now.')).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Take back' })).toHaveCount(0)
  expect(taken).toBe(1)
  // and hides a public profile (v1.0.188)
  await panel.getByRole('button', { name: 'Hide', exact: true }).click()
  await page.getByRole('dialog', { name: "Hide Asha's public profile?" }).getByRole('button', { name: 'Hide profile' }).click()
  await expect(panel.getByText('hidden by an admin')).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Allow again' })).toBeVisible()
})
