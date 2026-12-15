// Algorithm animations in DSA lessons: step through, change the input, play.
import { test, expect, passQuiz } from './fixtures.js'

const TOPIC = 'dsa'
const MODULE = 'foundations'

test('the heap animation steps, takes new input and plays', async ({ page, account }) => {
  test.setTimeout(120_000)
  expect((await account.api.post(`/api/topics/${TOPIC}/enroll`)).ok()).toBeTruthy()
  const mod = await (await account.api.get(`/api/topics/${TOPIC}/modules/${MODULE}`)).json()
  const at = mod.sections.findIndex((s) => s.slug === 'python-toolkit')
  for (const s of mod.sections.slice(0, at)) await passQuiz(account.api, `/api/topics/${TOPIC}/modules/${MODULE}/sections/${s.slug}/quiz`)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`/learn/${TOPIC}/${MODULE}/python-toolkit`)

  const algo = page.locator('.algo').first()
  await expect(algo.getByText('Building a min-heap')).toBeVisible()
  await expect(algo.locator('.algo-note')).toContainText('An empty min-heap')
  await algo.getByRole('button', { name: 'Next step' }).click()
  await expect(algo.locator('.algo-note')).toContainText('Push 7 at the end')
  await algo.getByRole('button', { name: 'Last step' }).click()
  await expect(algo.locator('.algo-note')).toContainText('The smallest, 1, is at the root')

  await algo.getByRole('textbox', { name: 'Your input' }).fill('4 8 2')
  await algo.getByRole('button', { name: 'Run with this input' }).click()
  await expect(algo.getByText(/step 1 of \d+/)).toBeVisible()
  await algo.getByRole('button', { name: '4×' }).click()
  await algo.getByRole('button', { name: 'Play' }).click()
  await expect(algo.locator('.algo-note')).toContainText('The smallest, 2, is at the root', { timeout: 15_000 })
  await expect(algo.getByRole('button', { name: 'Play' })).toContainText('Replay')
  await algo.scrollIntoViewIfNeeded()
  await algo.screenshot({ path: 'test-results/algo-heap.png' })
})
