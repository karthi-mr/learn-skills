// "Explain this error" under a failed Playground run. The server's Claude call is replaced with a canned answer here
// (page.route), so the test never makes a paid API call and works on a server without ANTHROPIC_API_KEY.
import { test, expect } from './fixtures.js'

test('a failed run offers an explanation, shown as Markdown', async ({ page }) => {
  const asked = []
  await page.route('**/api/playground/explain', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { enabled: true } })
    asked.push(route.request().postDataJSON())
    return route.fulfill({ json: { model: 'claude-opus-5-5', text: 'You typed `nmae` instead of `name` on **line 2**.\n\n```python\nprint(name)\n```' } })
  })
  await page.goto('/playground?lang=python')
  await page.evaluate(() => localStorage.setItem('skillforge.playground.python', JSON.stringify({ code: 'name = "Asha"\nprint(nmae)\n' })))
  await page.reload()

  const output = page.getByRole('region', { name: 'Output' })
  await expect(output.getByRole('button', { name: /Explain this error/ })).toHaveCount(0)    // nothing failed yet
  await page.getByRole('button', { name: /^Run/ }).first().click()
  await expect(output.locator('pre.err')).toContainText('NameError')
  await output.getByRole('button', { name: /Explain this error/ }).click()

  await expect(output.getByText('What went wrong')).toBeVisible()
  await expect(output.locator('.explain-text code').first()).toHaveText('nmae')
  await expect(output.getByText(/it can be wrong/)).toBeVisible()
  expect(asked).toHaveLength(1)
  expect(asked[0].lang).toBe('python')
  expect(asked[0].files[0].content).toContain('print(nmae)')
  expect(asked[0].error).toContain('NameError')
  await page.screenshot({ path: test.info().outputPath('explain.png') })

  await output.getByRole('button', { name: 'Close the explanation' }).click()
  await expect(output.getByRole('button', { name: /Explain this error/ })).toBeVisible()
})

test('without a key on the server there is no button', async ({ page, account }) => {
  const status = await account.api.get('/api/playground/explain')
  test.skip((await status.json()).enabled, 'this server has explanations turned on')
  await page.goto('/playground?lang=python')
  await page.evaluate(() => localStorage.setItem('skillforge.playground.python', JSON.stringify({ code: 'print(nope)\n' })))
  await page.reload()
  await page.getByRole('button', { name: /^Run/ }).first().click()
  const output = page.getByRole('region', { name: 'Output' })
  await expect(output.locator('pre.err')).toContainText('NameError')
  await expect(output.getByRole('button', { name: /Explain this error/ })).toHaveCount(0)
})
