// The lesson exercises: predict the output, fill in the blank, put the lines in order, spot the bug.
import { test, expect, passQuiz } from './fixtures.js'

const TOPIC = 'python'
const MODULE = 'basics'

test('the four exercise kinds check answers and explain them', async ({ page, account }) => {
  test.setTimeout(120_000)
  expect((await account.api.post(`/api/topics/${TOPIC}/enroll`)).ok()).toBeTruthy()
  const mod = await (await account.api.get(`/api/topics/${TOPIC}/modules/${MODULE}`)).json()
  for (const s of mod.sections.slice(0, 3)) await passQuiz(account.api, `/api/topics/${TOPIC}/modules/${MODULE}/sections/${s.slug}/quiz`)
  await page.setViewportSize({ width: 1440, height: 900 })

  // spot the bug (variables): a wrong line first, then the right one
  await page.goto(`/learn/${TOPIC}/${MODULE}/variables-and-types`)
  const bug = page.locator('.ex').filter({ hasText: 'Spot the bug' }).first()
  await bug.getByRole('button', { name: /^Line 1:/ }).click()
  await expect(bug.getByText('Not quite.')).toBeVisible()
  await bug.getByRole('button', { name: /^Line 2:/ }).click()
  await expect(bug.getByText('Correct!')).toBeVisible()
  await expect(bug).toContainText('always returns a string')

  // predict the output (operators): wrong, then right
  await page.goto(`/learn/${TOPIC}/${MODULE}/operators`)
  const predict = page.locator('.ex').filter({ hasText: 'Predict the output' }).first()
  await predict.locator('textarea').fill('3 2\n-3\n64')
  await predict.getByRole('button', { name: 'Check' }).click()
  await expect(predict.getByText('Not quite.')).toBeVisible()
  await predict.locator('textarea').fill('3 2\n-4\n512\n')
  await predict.getByRole('button', { name: 'Check' }).click()
  await expect(predict.getByText('Correct!')).toBeVisible()

  // fill in the blank and put the lines in order (strings)
  await page.goto(`/learn/${TOPIC}/${MODULE}/strings`)
  const fill = page.locator('.ex').filter({ hasText: 'Fill in the blanks' }).first()
  await fill.getByRole('textbox', { name: 'Blank 1' }).fill(' ,.2f ')
  await fill.getByRole('button', { name: 'Check' }).click()
  await expect(fill.getByText('Correct!')).toBeVisible()

  const order = page.locator('.ex').filter({ hasText: 'Put the lines in order' }).first()
  const want = ['raw = "  ada lovelace  "', 'clean = raw.strip().title()', 'first, last = clean.split()', 'initials = first[0] + last[0]', 'print(initials)']
  for (let pos = 0; pos < want.length; pos++) {          // move each line up into place with the arrow buttons
    for (let guard = 0; guard < 10; guard++) {
      const texts = await order.locator('.ex-line .ex-src').allInnerTexts()
      const at = texts.findIndex((t) => t.trim() === want[pos])
      if (at === pos) break
      await order.getByRole('button', { name: `Move line ${at + 1} up` }).click()
    }
  }
  await order.getByRole('button', { name: 'Check' }).click()
  await expect(order.getByText('Correct!')).toBeVisible()
  await order.scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'test-results/exercises.png' })
})
