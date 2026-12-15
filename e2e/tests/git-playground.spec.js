// Playground → Git, end to end: scenarios and their steps, the terminal (history, clear, reset), the history
// diagram, the files panel and its editor, a merge conflict resolved in the editor, and the repository surviving a reload.
import { test, expect, passQuiz } from './fixtures.js'

const term = (page) => page.getByRole('textbox', { name: 'Git command' })
async function run(page, cmd) {
  const input = term(page)
  await expect(input).toBeEnabled()
  await input.fill(cmd)
  await input.press('Enter')
  await expect(input).toBeEnabled({ timeout: 20_000 })
}
async function open(page, scenario) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/playground?lang=git')
  if (scenario) {
    const chip = page.locator('.pg-examples').getByRole('button', { name: scenario })
    if (!(await chip.evaluate((el) => el.classList.contains('on')))) {
      await chip.click()
      await page.getByRole('button', { name: 'Start scenario' }).click()
    }
  }
  await expect(term(page)).toBeEnabled({ timeout: 20_000 })
}
const history = (page) => page.locator('.gp-panel').filter({ hasText: 'History' }).first()

test('basics: steps, terminal history, editing a file, committing, picking a hash', async ({ page }) => {
  await open(page, 'Your first commits')
  await expect(history(page)).toContainText('2 commits · 1 branch')
  await expect(page.locator('.gp-graph')).toContainText('Add app.py')

  // a step's command chip goes into the terminal
  await page.locator('.gp-task').getByRole('button', { name: 'git status' }).click()
  await expect(term(page)).toHaveValue('git status')
  await term(page).press('Enter')
  await expect(page.locator('.gp-out').last()).toContainText('nothing to commit, working tree clean')
  await run(page, 'git log --oneline')
  await expect(page.locator('.gp-out').last()).toContainText('Add README')

  // ↑ brings back earlier commands
  await term(page).press('ArrowUp')
  await expect(term(page)).toHaveValue('git log --oneline')
  await term(page).press('ArrowUp')
  await expect(term(page)).toHaveValue('git status')
  await term(page).press('ArrowDown')
  await term(page).press('ArrowDown')
  await expect(term(page)).toHaveValue('')

  // edit app.py in the files panel and save: M badge, then git diff shows it
  const fx = page.locator('.gp-fx aside.fx')
  await fx.getByRole('button', { name: /^app\.py\b/ }).click()
  const editor = page.locator('.gp-editor .cm-content')
  await editor.click()
  await page.keyboard.press('End')
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.type('\nprint("bye")')
  await expect(page.locator('.gp-editor-head')).toContainText('unsaved')
  await page.locator('.gp-editor-head').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('# saved app.py in the editor')).toBeVisible()
  await expect(page.locator('.gp-editor-head')).not.toContainText('unsaved')
  await expect(fx.getByRole('button', { name: /^app\.py\b/ })).toContainText('M')
  await run(page, 'git diff')
  await expect(page.locator('.gp-out').last()).toContainText('+print("bye")')

  // commit: the diagram gains a commit, the tree is clean again
  await run(page, 'git commit -am "Say bye"')
  await expect(history(page)).toContainText('3 commits')
  await expect(page.locator('.gp-graph')).toContainText('Say bye')
  await expect(page.locator('.gp-clean')).toBeVisible()

  // clicking a commit puts its short hash in the terminal
  await term(page).fill('git show --stat')
  await page.locator('.gp-graph .gp-row').filter({ hasText: 'Add README' }).click({ force: true })
  await expect(term(page)).toHaveValue(/^git show --stat [0-9a-f]{7}$/)
  await term(page).press('Enter')
  await expect(page.locator('.gp-out').last()).toContainText('README.md')

  // a commit without -m says how to give the message
  await run(page, 'echo x >> README.md && git add README.md && git commit')
  await expect(page.locator('.gp-err').last()).toContainText('git commit -m')

  // clear empties the terminal; the repository survives a reload
  await run(page, 'clear')
  await expect(page.locator('.gp-entry')).toHaveCount(0)
  await page.reload()
  await expect(history(page)).toContainText('3 commits', { timeout: 20_000 })
  await expect(page.locator('.gp-graph')).toContainText('Say bye')
})

test('conflict: merge stops, fix the file in the editor, finish the merge', async ({ page }) => {
  await open(page, 'Fix a merge conflict')
  await run(page, 'git merge feature/fast')
  await expect(page.locator('.gp-entry').last()).toContainText('CONFLICT')
  await expect(page.locator('.gp-banner')).toContainText('Merge in progress with 1 conflict')
  await expect(page.locator('.gp-prompt').last()).toContainText('(main|MERGING)')

  const fx = page.locator('.gp-fx aside.fx')
  await fx.getByRole('button', { name: /^config\.ini\b/ }).click()
  await expect(page.locator('.gp-conflict-tip')).toBeVisible()
  // replace the whole file: keep timeout = 10
  await page.locator('.gp-editor .cm-content').click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('[server]\nport = 8080\ntimeout = 10\nworkers = 2\n')
  await page.keyboard.press('ControlOrMeta+s')
  await expect(page.getByText('# saved config.ini in the editor')).toBeVisible()
  await expect(page.locator('.gp-conflict-tip')).toHaveCount(0)

  await run(page, 'git add config.ini')
  await expect(page.locator('.gp-banner')).toContainText('conflicts resolved')
  await run(page, 'git commit -m "Merge feature/fast"')
  await expect(page.locator('.gp-banner')).toHaveCount(0)
  await expect(history(page)).toContainText('4 commits')
  await run(page, 'cat config.ini')
  await expect(page.locator('.gp-out').last()).toContainText('timeout = 10')
})

test('rebase, detached HEAD, the reset command and the Reset button', async ({ page }) => {
  await open(page, 'Rebase a branch')
  await expect(page.locator('.gp-prompt').last()).toContainText('(feature/search)')
  await run(page, 'git rebase main')
  await expect(page.locator('.gp-info, .gp-out').last()).toContainText('Successfully rebased')
  await run(page, 'git switch --detach HEAD~1')
  await expect(page.locator('.gp-prompt').last()).toContainText(/\([0-9a-f]{7}…\)/)
  await expect(page.locator('.gp-fx .gp-panel-head')).toContainText('detached at')

  await run(page, 'reset')                                          // the terminal's own reset: back to the start
  await expect(page.locator('.gp-prompt').last()).toContainText('(feature/search)')
  await expect(page.locator('.gp-entry')).toHaveCount(0)

  await run(page, 'git branch -D main')
  await expect(history(page)).toContainText('1 branch')
  await page.locator('.gp-task').getByRole('button', { name: 'Reset' }).click()
  await page.getByRole('button', { name: 'Reset', exact: true }).last().click()
  await expect(history(page)).toContainText('2 branches', { timeout: 20_000 })
})

test('files panel: folders, rename a tracked file, delete tracked and untracked files, odd names', async ({ page }) => {
  await open(page, 'Your first commits')
  const fx = page.locator('.gp-fx aside.fx')

  // a new folder, then a file inside it
  await fx.getByRole('button', { name: 'New folder', exact: true }).click()
  await fx.getByRole('textbox', { name: 'Folder name' }).fill('docs')
  await fx.getByRole('textbox', { name: 'Folder name' }).press('Enter')
  await fx.getByRole('button', { name: /^docs\b/ }).hover()
  await fx.getByRole('button', { name: 'New file in docs' }).click()
  await fx.getByRole('textbox', { name: 'File name' }).fill('guide.md')
  await fx.getByRole('textbox', { name: 'File name' }).press('Enter')
  await expect(page.getByText('mkdir -p docs && touch docs/guide.md')).toBeVisible()
  await expect(fx.getByRole('button', { name: /^guide\.md\b/ })).toContainText('U')

  // a tracked file is renamed with git mv (staged as a rename)
  await fx.getByRole('button', { name: /^app\.py\b/ }).hover()
  await fx.getByRole('button', { name: 'Rename app.py' }).click()
  await fx.getByRole('textbox', { name: 'File name' }).fill('main.py')
  await fx.getByRole('textbox', { name: 'File name' }).press('Enter')
  await expect(page.getByText('git mv app.py main.py')).toBeVisible()
  await expect(fx.getByRole('button', { name: /^main\.py\b/ })).toContainText('R')

  // deleting a tracked file needs no confirmation (git can bring it back); it shows as deleted
  await fx.getByRole('button', { name: /^README\.md\b/ }).hover()
  await fx.getByRole('button', { name: 'Delete README.md' }).click()
  await expect(page.locator('.gp-line').filter({ hasText: /rm README\.md$/ })).toBeVisible()
  await expect(fx.getByRole('button', { name: /^README\.md\b/ })).toHaveText(/^README\.md\s*D$/)
  await run(page, 'git restore README.md')
  await expect(fx.getByRole('button', { name: /^README\.md\b/ })).toHaveText(/^README\.md$/)

  // an untracked file asks first
  await fx.getByRole('button', { name: /^guide\.md\b/ }).hover()
  await fx.getByRole('button', { name: 'Delete docs/guide.md' }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).last().click()
  await expect(fx.getByRole('button', { name: /^guide\.md\b/ })).toHaveCount(0)

  // names with spaces and accents get their status badge too
  await run(page, "touch 'my notes.txt' café.md && git add .")
  await expect(fx.getByRole('button', { name: /^my notes\.txt\b/ })).toContainText('A')
  await expect(fx.getByRole('button', { name: /^café\.md\b/ })).toContainText('A')
  await page.screenshot({ path: 'test-results/git-playground.png' })
})

test('a lesson Git lab ticks its checks as the solution runs', async ({ page, account }) => {
  expect((await account.api.post('/api/topics/git-cicd/enroll')).ok()).toBeTruthy()
  const target = { module: 'fundamentals', section: 'three-areas' }
  for (const before of ['why-version-control', 'setup-config']) await passQuiz(account.api, `/api/topics/git-cicd/modules/fundamentals/sections/${before}/quiz`)
  const res = await account.api.get(`/api/topics/git-cicd/modules/${target.module}/sections/${target.section}`)
  const sec = await res.json()
  expect(res.ok(), JSON.stringify(sec).slice(0, 300)).toBeTruthy()
  target.source = sec.section.content.split('```git-lab\n')[1].split('\n```')[0]
  expect(target).not.toBeNull()
  const solution = target.source.split('--- solution')[1].split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('---'))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`/learn/git-cicd/${target.module}/${target.section}`)
  const lab = page.locator('.git-lab').first()
  await expect(lab).toBeVisible()
  const input = lab.getByRole('textbox', { name: 'Git command' })
  await expect(input).toBeEnabled({ timeout: 20_000 })
  for (const cmd of solution) {
    await input.fill(cmd)
    await input.press('Enter')
    await expect(input).toBeEnabled({ timeout: 20_000 })
  }
  await expect(lab.locator('.git-lab-score')).toHaveClass(/ok/)
})

test('switching files with unsaved edits asks first', async ({ page }) => {
  await open(page, 'Your first commits')
  const fx = page.locator('.gp-fx aside.fx')
  await fx.getByRole('button', { name: /^app\.py\b/ }).click()
  await page.locator('.gp-editor .cm-content').click()
  await page.keyboard.type('# draft ')
  await fx.getByRole('button', { name: /^README\.md\b/ }).click()
  await expect(page.getByText('Discard your changes to app.py?')).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.locator('.gp-editor-head code')).toHaveText('app.py')
  await fx.getByRole('button', { name: /^README\.md\b/ }).click()
  await page.getByRole('button', { name: 'Discard' }).click()
  await expect(page.locator('.gp-editor-head code')).toHaveText('README.md')
})

test('the terminal shows no suggestions; clear and reset are the terminal’s own commands', async ({ page }) => {
  await open(page, 'Your first commits')
  const input = term(page)
  expect(await input.getAttribute('placeholder')).toBeNull()                   // no grey "git status" ghost text
  await expect(input).toHaveAttribute('autocomplete', 'off')
  await expect(page.locator('.gp-term-head').getByRole('button', { name: 'Clear' })).toBeVisible()
  await expect(page.locator('.gp-term-head').getByRole('button', { name: 'Reset' })).toBeVisible()
  await run(page, 'git branch extra')
  await expect(history(page)).toContainText('2 branches')
  await run(page, 'clear')
  await expect(page.locator('.gp-entry')).toHaveCount(0)
  await expect(history(page)).toContainText('2 branches')            // clear only empties the screen
  await run(page, 'reset')
  await expect(history(page)).toContainText('1 branch')              // reset rebuilds the scenario
  await expect(page.locator('.gp-entry')).toHaveCount(0)
})

test('terminal buttons and Tab completion', async ({ page }) => {
  await open(page, 'Branch and merge')
  const input = term(page)
  // Tab: subcommand, then a branch (common prefix, then the options, then the rest)
  await input.fill('git me')
  await input.press('Tab')
  await expect(input).toHaveValue('git merge ')
  await input.pressSequentially('fea')
  await input.press('Tab')
  await expect(input).toHaveValue('git merge feature/login ')
  await input.fill('git add ')
  await input.press('Tab')
  await expect(page.locator('.gp-complete')).toContainText('app.py')
  await input.fill('git log --oneline')
  await input.press('Enter')
  await expect(page.locator('.gp-entry')).toHaveCount(1)
  // Clear empties the screen only; Reset asks, then starts the scenario again
  await page.locator('.gp-term-head').getByRole('button', { name: 'Clear' }).click()
  await expect(page.locator('.gp-entry')).toHaveCount(0)
  await run(page, 'git branch -D feature/login')
  await expect(history(page)).toContainText('1 branch')
  await page.locator('.gp-term-head').getByRole('button', { name: 'Reset' }).click()
  await page.getByRole('button', { name: 'Reset', exact: true }).last().click()
  await expect(history(page)).toContainText('2 branches', { timeout: 20_000 })
})
