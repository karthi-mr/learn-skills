// A learner's path through a course: enrol, pass a section quiz on the quiz page, pass the rest, submit the module
// project from the editor and get a score. Then a later module's project: its
// brief always shows; its starter files and sample tests don't while the course is paid for and not unlocked.
import { test, expect, passQuiz, quizAnswers } from './fixtures.js'

const TOPIC = 'python'
const MODULE = 'basics'
const quizPath = (s) => `/api/topics/${TOPIC}/modules/${MODULE}/sections/${s}/quiz`

test.describe.configure({ mode: 'serial' })

test('a section quiz is taken and passed on the quiz page', async ({ page, account }) => {
  expect((await account.api.post(`/api/topics/${TOPIC}/enroll`)).ok()).toBeTruthy()
  const res = await account.api.get(`/api/topics/${TOPIC}/modules/${MODULE}`)
  expect(res.ok(), await res.text()).toBeTruthy()
  const mod = await res.json()
  const first = mod.sections[0].slug
  const pick = await quizAnswers(account.api, quizPath(first))       // a first try (all wrong) shows the answers

  // The page serves its own freshly shuffled paper: read it from the response, then answer like a learner.
  const served = page.waitForResponse((r) => r.url().endsWith(quizPath(first)) && r.request().method() === 'GET')
  await page.goto(`/learn/${TOPIC}/${MODULE}/${first}/quiz`)
  const quiz = await (await served).json()
  const answers = pick(quiz.questions)
  expect(answers.every((a) => a >= 0)).toBe(true)
  for (const [i, a] of answers.entries()) {
    await page.locator('.q-opt').nth(a).click()
    if (i < answers.length - 1) await page.getByRole('button', { name: /^Next/ }).click()
  }
  await page.locator('.qdot-review').click()
  await page.getByRole('button', { name: /Submit quiz/ }).click()
  await expect(page.getByRole('heading', { name: /Perfect score|You passed/ })).toBeVisible()
  await expect(page.getByText(`${answers.length} correct`)).toBeVisible()
})

test('the module project is submitted from the editor and scored', async ({ page, account }) => {
  test.setTimeout(180_000)
  const res = await account.api.get(`/api/topics/${TOPIC}/modules/${MODULE}`)
  expect(res.ok(), await res.text()).toBeTruthy()
  const mod = await res.json()
  for (const s of mod.sections.slice(1)) await passQuiz(account.api, quizPath(s.slug))

  await page.goto(`/learn/${TOPIC}/${MODULE}/project`)
  const submit = page.getByRole('button', { name: 'Submit for grading' }).first()
  await expect(submit).toBeVisible()
  await submit.click()
  // The untouched starter is graded for real and fails, with the score and the failing checks shown.
  await expect(page.getByRole('heading', { name: /Not there yet|Project passed|Flawless/ })).toBeVisible({ timeout: 120_000 })
  await expect(page.getByText(/You need \d+\/100 to pass|You scored/)).toBeVisible()
})

test('a later module shows its brief, and locks the starter files only while courses are paid', async ({ page, account }) => {
  const topic = await (await account.api.get(`/api/topics/${TOPIC}`)).json()
  const paid = topic.modules[1].slug
  const locked = !topic.access.unlocked          // courses are free unless an admin turned prices on (backend/tests/test_paid_switch.py covers both)
  const base = `/api/topics/${TOPIC}/modules/${paid}/project`
  const project = await account.api.get(base)
  expect(project.ok(), await project.text()).toBeTruthy()
  const body = await project.json()
  expect(body.starter_locked).toBe(locked)
  if (locked) expect(body.starter ?? null).toBeNull()
  expect((await account.api.get(`${base}/starter`)).status() === 402).toBe(locked)
  if (body.has_sample_tests !== undefined) expect((await account.api.get(`${base}/sample-tests`)).status() === 402).toBe(locked)

  await page.goto(`/learn/${TOPIC}/${paid}/project`)
  await expect(page.locator('h1, h2').first()).toBeVisible()
})
