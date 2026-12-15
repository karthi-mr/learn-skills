// The step-through visualizer under a ```python-run lesson block: step forwards and back, see the frames, the
// variables and the output so far.
import { test, expect, passQuiz } from './fixtures.js'

test('Visualize steps through a lesson program line by line', async ({ page, account }) => {
  expect((await account.api.post('/api/topics/python/enroll')).ok()).toBeTruthy()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/learn/python/basics/getting-started')
  const runner = page.locator('.pyrun').first()
  await runner.getByRole('button', { name: 'Visualize' }).click()
  const viz = runner.locator('.viz')
  await expect(viz.getByText(/step 1 of \d+/)).toBeVisible({ timeout: 30_000 })
  await expect(viz.locator('.viz-code li.cur')).toContainText('print("Hello, world!")')
  await viz.getByRole('button', { name: 'Next step' }).click()
  await expect(viz.getByText(/step 2 of/)).toBeVisible()
  await expect(viz.locator('.viz-out pre')).toContainText('Hello, world!')
  await viz.getByRole('button', { name: 'Last step' }).click()
  await expect(viz.locator('.viz-frame').first()).toContainText('answer')
  await expect(viz.locator('.viz-frame').first()).toContainText('42')
  await expect(viz.locator('.viz-out pre')).toContainText('The answer is 42')
  await viz.getByRole('button', { name: 'Previous step' }).click()
  await expect(viz.locator('.viz-code li.cur')).toBeVisible()
  await page.screenshot({ path: 'test-results/visualizer.png' })
})

test('Visualize in the Python playground steps into the other files too', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/playground?lang=python')
  await page.evaluate(() => localStorage.setItem('skillforge.playground.python', JSON.stringify({
    code: 'from shapes import area\n\nsides = [3, 4]\nprint(area(*sides))\n', stdin: '',
    files: [{ name: 'shapes.py', content: 'def area(w, h):\n    result = w * h\n    return result\n' }],
  })))
  await page.reload()
  await page.getByRole('button', { name: 'Visualize' }).first().click()
  const viz = page.locator('.viz')
  await expect(viz.getByText(/step 1 of \d+/)).toBeVisible({ timeout: 30_000 })
  await expect(viz.locator('.viz-file')).toHaveText('main.py')
  const top = viz.locator('.viz-frame').last()
  for (let i = 0; i < 20 && !(await top.locator('.viz-frame-name').textContent()).startsWith('area'); i += 1) {
    await viz.getByRole('button', { name: 'Next step' }).click()
  }
  await expect(top.locator('.viz-frame-name')).toHaveText('area()')        // inside area(): its frame and its file
  await expect(viz.locator('.viz-file')).toHaveText('shapes.py')
  await expect(viz.locator('.viz-code li.cur')).toContainText('w * h')
  await viz.getByRole('button', { name: 'Last step' }).click()
  await expect(viz.locator('.viz-out pre')).toContainText('12')
  await page.screenshot({ path: 'test-results/visualizer-playground.png' })
})

test('Visualize a notebook cell (a %magic line is skipped)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/playground?lang=notebook')
  await page.getByRole('button', { name: 'New notebook' }).first().click()
  await expect(page.locator('.snb-doc-btn')).toContainText('Untitled notebook')
  const editor = page.locator('.snb-cell .cm-content').first()
  await editor.click()
  await page.keyboard.insertText('%matplotlib inline\nnums = [1, 2]\nnums.append(3)\nprint(nums)')
  await page.getByRole('button', { name: 'Visualize cell 1' }).click()
  const viz = page.locator('.snb-cell .viz')
  await expect(viz.getByText(/step 1 of \d+/)).toBeVisible({ timeout: 30_000 })
  await viz.getByRole('button', { name: 'Last step' }).click()
  await expect(viz.locator('.viz-out pre')).toContainText('[1, 2, 3]')
  await expect(viz.locator('.viz-obj').first()).toContainText('3')
})

test('Visualize in a course project editor', async ({ page, account }) => {
  test.setTimeout(120_000)
  expect((await account.api.post('/api/topics/python/enroll')).ok()).toBeTruthy()
  const mod = await (await account.api.get('/api/topics/python/modules/basics')).json()
  for (const s of mod.sections) await passQuiz(account.api, `/api/topics/python/modules/basics/sections/${s.slug}/quiz`)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/learn/python/basics/project')
  await page.locator('.pe-actions').getByRole('button', { name: 'Visualize' }).click()
  const viz = page.locator('.viz')
  await expect(viz.getByText(/step \d+ of \d+|didn't run|Error/)).toBeVisible({ timeout: 30_000 })
  await expect(viz.locator('.viz-code li').first()).toBeVisible()
})

// ---- the other languages: same panel, their own tracer ----
async function playgroundWith(page, lang, state) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`/playground?lang=${lang}`)
  await page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [`skillforge.playground.${lang}`, state])
  await page.reload()
  await page.getByRole('button', { name: 'Visualize' }).first().click()
  const viz = page.locator('.viz')
  await expect(viz.getByText(/step 1 of \d+/)).toBeVisible({ timeout: 30_000 })
  return viz
}

test('Visualize JavaScript in the playground: frames, a Map and the return value', async ({ page }) => {
  const viz = await playgroundWith(page, 'javascript', {
    code: 'const prices = new Map([["tea", 3]])\nfunction total(qty) {\n  const sum = prices.get("tea") * qty\n  return sum\n}\nconsole.log(total(4))\n', stdin: '',
  })
  await expect(viz.locator('.viz-frame').first()).not.toContainText('prices')    // not assigned yet
  await viz.getByRole('button', { name: 'Next step' }).click()
  await expect(viz.locator('.viz-frame').first()).toContainText('prices')
  for (let i = 0; i < 10 && !(await viz.locator('.viz-ret').count()); i += 1) await viz.getByRole('button', { name: 'Next step' }).click()
  await expect(viz.locator('.viz-ret')).toContainText('12')
  await expect(viz.locator('.viz-frame-name').last()).toHaveText('total()')
  await expect(viz.locator('.viz-obj').first()).toContainText('Map')
  await viz.getByRole('button', { name: 'Last step' }).click()
  await expect(viz.locator('.viz-out pre')).toContainText('12')
  await page.screenshot({ path: 'test-results/visualizer-js.png' })
})

test('Visualize TypeScript shows the .ts lines', async ({ page }) => {
  const viz = await playgroundWith(page, 'typescript', {
    code: 'interface Item { name: string; qty: number }\nconst items: Item[] = [{ name: "pen", qty: 2 }]\nconst count: number = items.length\nconsole.log(count)\n', stdin: '',
  })
  await expect(viz.locator('.viz-code li.cur')).toContainText('const items')      // line 2: types are gone, lines aren't
  await viz.getByRole('button', { name: 'Last step' }).click()
  await expect(viz.locator('.viz-frame').first()).toContainText('count')
})

test('Visualize Bash: variables and an array after each command', async ({ page }) => {
  const viz = await playgroundWith(page, 'bash', { code: 'fruits=(apple pear)\nfruits+=(plum)\necho "${#fruits[@]} fruits"\n', stdin: '' })
  await viz.getByRole('button', { name: 'Last step' }).click()
  await expect(viz.locator('.viz-obj')).toContainText('"plum"')
  await expect(viz.locator('.viz-col-title').nth(1)).toHaveText('Arrays')
})

test('Visualize Redis: every key after each command', async ({ page }) => {
  const viz = await playgroundWith(page, 'redis', { code: 'SET visits 1\nINCR visits\nRPUSH queue a b\n' })
  await expect(viz.locator('.viz-col-title').first()).toHaveText('Keys')
  await viz.getByRole('button', { name: 'Next step' }).click()
  await expect(viz.locator('.viz-frame')).toContainText('"2"')
  await viz.getByRole('button', { name: 'Last step' }).click()
  await expect(viz.locator('.viz-obj')).toContainText('list')
  await expect(viz.locator('.viz-out pre')).toContainText('(integer) 2')
  await viz.locator('.viz-body').scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'test-results/visualizer-redis.png' })
})

test('Visualize SQL: each statement with its result and the tables it uses', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/playground?lang=postgresql')
  await page.evaluate(() => localStorage.setItem('skillforge.sqlPlayground', JSON.stringify({ dataset: 'none', code: "CREATE TABLE pets (id int, name text);\nINSERT INTO pets VALUES (1, 'Rex'), (2, 'Tom');\nSELECT name FROM pets ORDER BY id;" })))
  await page.reload()
  await page.getByRole('button', { name: 'Visualize' }).first().click()
  const viz = page.locator('.viz')
  await expect(viz.getByText(/step 1 of 3/)).toBeVisible({ timeout: 60_000 })
  await viz.getByRole('button', { name: 'Next step' }).click()
  await expect(viz.locator('.viz-frame')).toContainText('rows changed')
  await expect(viz.locator('.viz-rows').first()).toContainText('Rex')
  await viz.getByRole('button', { name: 'Last step' }).click()
  await expect(viz.locator('.viz-obj').filter({ hasText: 'result · 2 rows' })).toContainText('Tom')
  await viz.locator('.viz-body').scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'test-results/visualizer-sql.png' })
})

test('Visualize a JavaScript lesson block', async ({ page, account }) => {
  expect((await account.api.post('/api/topics/javascript/enroll')).ok()).toBeTruthy()
  const mod = await (await account.api.get('/api/topics/javascript')).json()
  const first = mod.modules[0]
  const m = await (await account.api.get(`/api/topics/javascript/modules/${first.slug}`)).json()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`/learn/javascript/${first.slug}/${m.sections[0].slug}`)
  const runner = page.locator('.pyrun').filter({ has: page.getByRole('button', { name: 'Visualize' }) }).first()
  await runner.getByRole('button', { name: 'Visualize' }).click()
  await expect(runner.locator('.viz').getByText(/step 1 of \d+/)).toBeVisible({ timeout: 30_000 })
})
