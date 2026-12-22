// The tests sign in as a throwaway learner — one per worker, deleted when it finishes (sign-ups are rate-limited per
// IP, 20 an hour, so not one per test); each test still gets a fresh browser, signed in with the session cookie the
// way a real login leaves it. A test fails on any uncaught page error or console error — a crash that the unit tests
// can't see. `api` calls the API as that learner (Bearer token).
import { test as base, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'

export const test = base.extend({
  account: [async ({ playwright }, use, workerInfo) => {
    const request = await playwright.request.newContext({ baseURL: workerInfo.project.use.baseURL })
    const password = `E2e-${randomUUID()}`
    const email = `e2e-${Date.now()}-${randomUUID().slice(0, 6)}@example.com`
    const res = await request.post('/api/auth/register', { data: { name: 'E2E Learner', email, password, adult: true } })
    expect(res.status(), await res.text()).toBe(201)
    const { access_token: token } = await res.json()
    const api = await playwright.request.newContext({ baseURL: workerInfo.project.use.baseURL, extraHTTPHeaders: { Authorization: `Bearer ${token}` } })
    await api.post('/api/auth/me/tour', { data: { seen: true } })    // the first-visit tour has its own test
    await use({ email, password, token, api })
    await api.dispose()
    await request.delete('/api/auth/me', { headers: { Authorization: `Bearer ${token}` }, data: { password, confirm: 'DELETE' } })
    await request.dispose()
  }, { scope: 'worker' }],
  page: async ({ page, account, baseURL }, use) => {
    await page.context().addCookies([{ name: 'skillforge_session', value: account.token, url: new URL('/api/', baseURL).href, httpOnly: true, sameSite: 'Strict' }])
    const problems = []
    page.on('pageerror', (e) => problems.push(`page error: ${e.message}`))
    page.on('console', (m) => {
      if (m.type() !== 'error') return
      const text = m.text()
      if (/Failed to load resource|favicon|ResizeObserver loop/.test(text)) return     // network noise, not crashes
      problems.push(`console error: ${text}`)
    })
    await page.addInitScript(() => {
      if (window !== window.top) return                      // not in the sandboxed preview frames
      if (sessionStorage.getItem('__e2e')) return            // only on the first page load: tests may change these
      sessionStorage.setItem('__e2e', '1')
      localStorage.setItem('skillforge.signedIn', '1')
      localStorage.setItem('skillforge.playground.explorer', '1')
      localStorage.setItem('skillforge.playground.notebook.fileBrowser', '1')
    })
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

/** Learn a section quiz's answers through the API: a first try with every answer 0 shows the right options (by their
 * text). Returns a function that maps a freshly shuffled set of questions to the right option indexes. */
export async function quizAnswers(api, path) {
  const ok = async (res) => { expect(res.ok(), await res.text()).toBeTruthy(); return res.json() }
  const first = await ok(await api.get(path))
  const graded = await ok(await api.post(path, { data: { answers: first.questions.map(() => 0), attempt: first.attempt } }))
  const right = new Map(graded.review.map((r) => [`${r.q}\u0000${r.code || ''}`, r.options[r.answer]]))
  return (questions) => questions.map((q) => q.options.indexOf(right.get(`${q.q}\u0000${q.code || ''}`)))
}

export async function passQuiz(api, path) {
  const pick = await quizAnswers(api, path)
  const quiz = await (await api.get(path)).json()
  const res = await api.post(path, { data: { answers: pick(quiz.questions), attempt: quiz.attempt } })
  expect(res.ok(), await res.text()).toBeTruthy()
  expect((await res.json()).passed).toBe(true)
}

/** Courses are free until an admin turns prices on, and the test learner isn't an admin: answer as if they were on.
 * `course` costs ₹449 / 7,500 XP and isn't unlocked; the passes are on sale. */
export async function fakePaidCourses(page, course) {
  const access = { unlocked: false, free: false, price_paise: 44900, xp_cost: 7500 }
  const patch = (pattern, change) => page.route(pattern, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const response = await route.fetch()
    return route.fulfill({ response, json: { ...(await response.json()), ...change } })
  })
  await patch(`**/api/topics/${course}`, { access })
  await patch(`**/api/topics/${course}/access*`, { ...access, method: null, final_paise: 44900, final_xp: 7500, xp_balance: 0, payments_enabled: true,
    pass: { slug: 'month', title: 'Monthly', days: 30, price_paise: 39900, courses: 22 } })
  await patch('**/api/pass', { all_free: false, payments_enabled: true, plans: [
    { slug: 'month', title: 'Monthly', days: 30, price_paise: 39900, final_paise: 39900, per_month_paise: 39900 },
    { slug: 'year', title: 'Yearly', days: 365, price_paise: 299900, final_paise: 299900, per_month_paise: 24649 }] })
}
