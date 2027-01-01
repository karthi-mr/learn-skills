// v1.0.195: HTML tags in code examples must not pick up the look of the app's .tag pills.
import { test, expect } from './fixtures'

test('HTML tags in a code example are plain coloured text', async ({ page, account }) => {
  await account.api.post('/api/topics/html-css/enroll')
  expect((await account.api.put('/api/topics/html-css/view-mode', { data: { enabled: true } })).ok()).toBeTruthy()
  await page.goto('/learn/html-css/text-semantics/headings-paragraphs')
  const tag = page.locator('.codeblock .token.tag').first()
  await expect(tag).toBeVisible()
  const look = await tag.evaluate((el) => { const c = getComputedStyle(el); return [c.paddingLeft, c.borderTopWidth, c.backgroundColor] })
  expect(look).toEqual(['0px', '0px', 'rgba(0, 0, 0, 0)'])
})
