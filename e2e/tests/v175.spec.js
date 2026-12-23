import fs from 'node:fs'
import path from 'node:path'
// v1.0.175: the Django course — a lesson runs Django in the page, and a project opens as a live site with working forms.
import { test, expect, passQuiz } from './fixtures.js'

const COURSE = '/api/topics/django'

test('a Django lesson runs in the page and in Visualize', async ({ page, account }) => {
  expect((await account.api.post(`${COURSE}/enroll`)).ok()).toBeTruthy()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/learn/django')
  await expect(page.getByText('Models & the Database').first()).toBeVisible()
  await expect(page.getByText('Capstone: Ready for Production').first()).toBeVisible()
  const mod = await (await account.api.get(`${COURSE}/modules/first-site`)).json()
  await passQuiz(account.api, `${COURSE}/modules/first-site/sections/${mod.sections[0].slug}/quiz`)
  await page.goto(`/learn/django/first-site/${mod.sections[1].slug}`)
  await expect(page.getByRole('heading', { level: 1, name: mod.sections[1].title })).toBeVisible()
  await page.goto(`/learn/django/first-site/${mod.sections[0].slug}`)
  const runner = page.locator('.pyrun').first()
  await runner.getByRole('button', { name: /^Run/ }).click()
  await expect(runner.getByText(/200/).first()).toBeVisible({ timeout: 30_000 })
})

test('a Django project starts as a live site', async ({ page, account }) => {
  test.setTimeout(120_000)
  expect((await account.api.post(`${COURSE}/enroll`)).ok()).toBeTruthy()
  const mod = await (await account.api.get(`${COURSE}/modules/first-site`)).json()
  for (const s of mod.sections) await passQuiz(account.api, `${COURSE}/modules/first-site/sections/${s.slug}/quiz`)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/learn/django/first-site/project')
  await expect(page.getByText('manage.py').first()).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: /^Run/ }).first().click()
  await expect(page.getByText(/\/api\/preview\/app\//).first()).toBeVisible({ timeout: 40_000 })
})

// The tab's origin is opaque, so its forms count as cross-site: cookies for the CSRF token and the login must still arrive.
test('sign in to a running Django project and use its forms', async ({ context, account }) => {
  test.setTimeout(60_000)
  const root = path.resolve('../backend/reference_solutions/django/05-users')
  const files = {}
  for (const name of fs.readdirSync(root, { recursive: true })) {
    const file = path.join(root, name)
    if (fs.statSync(file).isFile() && !/__pycache__|sqlite3/.test(file)) files[name] = fs.readFileSync(file, 'utf8')
  }
  const course = '/api/topics/django', module = `${course}/modules/first-site`
  await account.api.post(`${course}/enroll`)
  for (const s of (await (await account.api.get(module)).json()).sections) await passQuiz(account.api, `${module}/sections/${s.slug}/quiz`)
  const app = await (await account.api.post(`${module}/project/app`, { data: { files } })).json()
  expect(app.url, JSON.stringify(app).slice(0, 500)).toBeTruthy()

  const tab = await context.newPage()
  await tab.goto(`${app.url}login/`)
  await tab.fill('[name=username]', 'asha')
  await tab.fill('[name=password]', 'journal-1')
  await tab.getByRole('button', { name: 'Sign in' }).click()
  await expect(tab.getByRole('link', { name: 'First day' })).toBeVisible()
  await tab.getByRole('button', { name: 'Sign out' }).click()
  await expect(tab.getByRole('heading', { name: 'Sign in' })).toBeVisible()
})
