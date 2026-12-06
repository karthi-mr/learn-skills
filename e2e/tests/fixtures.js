// The tests sign in as a throwaway learner — one per worker, deleted when it finishes (sign-ups are rate-limited per
// IP, 20 an hour, so not one per test); each test still gets a fresh browser. A test fails on any uncaught page error
// or console error — a crash that the unit tests can't see.
import { test as base, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'

export const test = base.extend({
  account: [async ({ playwright }, use, workerInfo) => {
    const request = await playwright.request.newContext({ baseURL: workerInfo.project.use.baseURL })
    const password = `E2e-${randomUUID()}`
    const email = `e2e-${Date.now()}-${randomUUID().slice(0, 6)}@example.com`
    const res = await request.post('/api/auth/register', { data: { name: 'E2E Learner', email, password } })
    expect(res.status(), await res.text()).toBe(201)
    const { access_token: token } = await res.json()
    await use({ email, password, token })
    await request.delete('/api/auth/me', { headers: { Authorization: `Bearer ${token}` }, data: { password, confirm: 'DELETE' } })
    await request.dispose()
  }, { scope: 'worker' }],
  page: async ({ page, account }, use) => {
    const problems = []
    page.on('pageerror', (e) => problems.push(`page error: ${e.message}`))
    page.on('console', (m) => {
      if (m.type() !== 'error') return
      const text = m.text()
      if (/Failed to load resource|favicon|ResizeObserver loop/.test(text)) return     // network noise, not crashes
      problems.push(`console error: ${text}`)
    })
    await page.addInitScript(({ token }) => {
      if (window !== window.top) return                      // not in the sandboxed preview frames
      if (sessionStorage.getItem('__e2e')) return            // only on the first page load: tests may change these
      sessionStorage.setItem('__e2e', '1')
      localStorage.setItem('skillforge_token', token)
      localStorage.setItem('skillforge.playground.explorer', '1')
      localStorage.setItem('skillforge.playground.notebook.fileBrowser', '1')
    }, { token: account.token })
    await use(page)
    expect(problems, 'the page logged errors').toEqual([])
  },
})

export { expect }

/** The CodeMirror editor inside `scope`: click it and type (keys go through the editor like a person's). */
export async function typeInEditor(page, editor, text) {
  await editor.click()
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+End' : 'Control+End')
  await page.keyboard.insertText(text)
}
