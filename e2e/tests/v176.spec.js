// v1.0.176: the MongoDB playground (a real server per run) and the MongoDB course.
import fs from 'node:fs'
import { test, expect, passQuiz } from './fixtures.js'

test('the MongoDB playground runs mongosh commands and steps through them', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/playground?lang=mongodb')
  await page.getByRole('button', { name: 'Run', exact: true }).first().click()
  const out = page.locator('pre.out').first()
  await expect(out).toContainText('shop> db.books.find(', { timeout: 40_000 })
  await expect(out).toContainText("{ title: 'Circe', year: 2018 }")
  await page.screenshot({ path: 'test-results/mongodb-playground.png' })
  await page.getByRole('button', { name: 'Visualize' }).first().click()
  const viz = page.locator('.viz')
  await expect(viz.getByText(/step 1 of \d+/)).toBeVisible({ timeout: 40_000 })
  await viz.getByRole('button', { name: 'Next step' }).click()
  await expect(viz.locator('.viz-frame').first()).toContainText('books (3)')
  await viz.scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'test-results/mongodb-visualizer.png' })
})

const COURSE = '/api/topics/mongodb'

async function openProject(api, slug) {
  await api.post(`${COURSE}/enroll`)
  const mod = await (await api.get(`${COURSE}/modules/${slug}`)).json()
  for (const s of mod.sections) await passQuiz(api, `${COURSE}/modules/${slug}/sections/${s.slug}/quiz`)
}

test('a MongoDB lesson runs mongosh commands and Python in the page', async ({ page, account }) => {
  expect((await account.api.post(`${COURSE}/enroll`)).ok()).toBeTruthy()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/learn/mongodb')
  await expect(page.getByText('Capstone: Real Apps').first()).toBeVisible()
  await page.screenshot({ path: 'test-results/mongodb-course.png' })
  const mod = await (await account.api.get(`${COURSE}/modules/first-documents`)).json()
  await page.goto(`/learn/mongodb/first-documents/${mod.sections[0].slug}`)
  const runner = page.locator('.pyrun').first()
  await runner.getByRole('button', { name: /^Run/ }).click()
  await expect(runner.locator('.out').first()).toContainText('_id', { timeout: 40_000 })
  await runner.scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'test-results/mongodb-lesson.png' })
})

test('a MongoDB project is checked against a real server', async ({ account }) => {
  test.setTimeout(120_000)
  await openProject(account.api, 'first-documents')
  const files = {}
  for (const f of ['db.py', 'contacts.py']) files[f] = fs.readFileSync(`../backend/reference_solutions/mongodb/01-first-documents/${f}`, 'utf8')
  const r = await account.api.post(`${COURSE}/modules/first-documents/project/check`, { data: { files } })
  expect(r.ok(), await r.text()).toBeTruthy()
  expect((await r.json()).score).toBe(100)
})

test('an API on MongoDB opens as a live app and keeps its data between requests', async ({ account }) => {
  const read = (name) => fs.readFileSync(`../backend/reference_solutions/mongodb/10-real-apps/${name}`, 'utf8')
  const r = await account.api.post('/api/playground/app', { data: { code: read('main.py'), files: [{ name: 'db.py', content: read('db.py') }] } })
  const app = await r.json()
  expect(app.url, JSON.stringify(app).slice(0, 400)).toBeTruthy()
  const headers = { 'X-User': 'asha' }
  const made = await account.api.post(`${app.url}orders`, { headers, data: { restaurant: 'spice', items: [{ dish: 'dosa', qty: 2 }] } })
  expect(made.status()).toBe(201)
  const mine = await (await account.api.get(`${app.url}orders`, { headers })).json()
  expect(mine.map((o) => o.total)).toEqual([240])
})
