// Accessibility: axe-core checks the main pages at laptop size and fails on serious or critical WCAG 2 A/AA problems.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from './fixtures.js'

test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })   // no half-faded-in text

const SIGNED_IN = [
  '/', '/topics', '/learn/python', '/learn/python/basics', '/learn/python/basics/getting-started',
  '/learn/python/basics/getting-started/quiz', '/learn/python/basics/project', '/playground?lang=python',
  '/account', '/account#security', '/insights', '/summary', '/planner', '/profile/preview', '/profile/not-found',
]

async function problems(page) {
  await page.waitForLoadState('networkidle')
  // let fade-ins finish (endless background animations don't count), so text isn't measured half-transparent
  await page.waitForFunction(() => document.getAnimations()
    .every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity), null, { timeout: 5000 })
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).options({ preload: false }).analyze()
  return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)
}

for (const colorScheme of ['light', 'dark']) {
  test.describe(`${colorScheme} theme`, () => {
    test.use({ colorScheme })   // the app follows the system theme by default

    test('the main pages have no serious accessibility problems', async ({ page, account }) => {
      test.setTimeout(180_000)
      await account.api.post('/api/topics/python/enroll')
      await account.api.put('/api/me/public-profile', { data: { handle: `a11y-${Date.now().toString(36)}`, public: false, bio: 'Hello', link: 'https://github.com/e2e' } })
      const found = {}
      for (const path of SIGNED_IN) {
        await page.goto(path)
        const p = await problems(page)
        if (p.length) found[path] = p
      }
      expect(found).toEqual({})
    })
  })
}

test('the sign-in and sign-up pages have no serious accessibility problems', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  const found = {}
  for (const path of ['/login', '/register']) {
    await page.goto(path)
    const p = await problems(page)
    if (p.length) found[path] = p
  }
  await context.close()
  expect(found).toEqual({})
})
