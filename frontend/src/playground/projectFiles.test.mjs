// Playground files and run history:  node --test src/playground/projectFiles.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { HISTORY_SIZE, fileLang, fileNameProblem, historyEntry, nextFileName, normaliseFiles, pushHistory, starterContent } from './projectFiles.js'

test('file names', () => {
  assert.equal(fileNameProblem('python', 'utils.py', ['main.py']), '')
  assert.equal(fileNameProblem('python', 'data.csv', []), '')
  assert.match(fileNameProblem('python', 'utils.js', []), /end in \.py/)
  assert.match(fileNameProblem('python', '../x.py', []), /letters/)
  assert.match(fileNameProblem('python', 'random.py', []), /hide Python's own random/)
  assert.match(fileNameProblem('javascript', 'package.json', []), /used by the runner/)
  assert.match(fileNameProblem('bash', 'lib.sh', ['script.sh', 'lib.sh']), /already/)
  assert.equal(nextFileName('python', ['main.py', 'utils.py']), 'utils2.py')
  assert.equal(nextFileName('bash', ['script.sh']), 'lib.sh')
  assert.match(starterContent('typescript', 'utils.ts'), /from '\.\/utils'/)
  assert.equal(fileLang('javascript', 'utils.js'), 'javascript')
  assert.equal(fileLang('python', 'data.csv'), 'text')
})

test('files from saved state: main first, no duplicates', () => {
  assert.deepEqual(normaliseFiles('main.py', 'x', [{ name: 'main.py', content: 'dup' }, { name: 'a.py', content: 1 }, { name: 'a.py' }, null]),
    [{ name: 'main.py', content: 'x' }, { name: 'a.py', content: '1' }])
})

test('run history keeps the newest runs, once each', () => {
  const files = [{ name: 'main.py', content: 'print(1)' }]
  const e = historyEntry(files, '', { stdout: 'x'.repeat(5000), stderr: '', exit_code: 0, duration_ms: 12 }, 1)
  assert.ok(e.out.stdout.length < 4100 && e.out.stdout.endsWith('(cut)'))
  let list = pushHistory([], e)
  list = pushHistory(list, historyEntry(files, '', { stdout: '1', exit_code: 0 }, 2))
  assert.equal(list.length, 1)                                   // same code and input → replaced
  for (let i = 0; i < 20; i++) list = pushHistory(list, historyEntry([{ name: 'main.py', content: `print(${i})` }], '', { exit_code: 0 }, 10 + i))
  assert.equal(list.length, HISTORY_SIZE)
  assert.equal(list[0].files[0].content, 'print(19)')
})

test('folders: names, trees, moves', async () => {
  const { allFolders, fileNameProblem, folderNameProblem, fileTree, renameFolder, deleteFolder, nextFolderName, nextFileName, starterContent } = await import('./projectFiles.js')
  const files = [{ name: 'main.py' }, { name: 'shapes/__init__.py' }, { name: 'shapes/area.py' }, { name: 'tools/text/caps.py' }, { name: 'notes.md' }]
  assert.equal(fileNameProblem('python', 'shapes/volume.py', files.map((f) => f.name)), '')
  assert.equal(fileNameProblem('python', 'random/x.py', []), '')                 // only a top-level random.py hides the module
  assert.match(fileNameProblem('python', 'my-pkg/x.py', []), /'-'/)
  assert.match(fileNameProblem('python', 'a/b/c/d/x.py', []), /3 deep/)
  assert.match(fileNameProblem('python', 'a.b/x.py', []), /can't be a folder/)
  assert.match(fileNameProblem('python', 'node_modules/x.py', []), /special folder/)
  assert.match(fileNameProblem('python', '__init__.py', []), /belongs in a folder/)
  assert.match(fileNameProblem('python', 'shapes', [], ['shapes']), /letters/)
  assert.equal(fileNameProblem('javascript', 'lib/math-utils.js', []), '')     // '-' is fine outside Python
  assert.equal(folderNameProblem('python', 'models', files), '')
  assert.match(folderNameProblem('python', 'shapes', files), /already/)
  assert.match(folderNameProblem('python', 'json', files), /hide Python's own json/)
  assert.deepEqual([...allFolders(files, ['empty'])].sort(), ['empty', 'shapes', 'tools', 'tools/text'])
  const tree = fileTree(files, ['empty'], 'main.py')
  assert.deepEqual(tree.map((n) => n.path), ['main.py', 'empty', 'shapes', 'tools', 'notes.md'])
  assert.deepEqual(tree[3].children[0].children.map((n) => [n.path, n.depth]), [['tools/text/caps.py', 2]])
  const moved = renameFolder(files, ['tools/x'], 'tools', 'lib/tools')
  assert.deepEqual(moved.files.map((f) => f.name), ['main.py', 'shapes/__init__.py', 'shapes/area.py', 'lib/tools/text/caps.py', 'notes.md'])
  assert.deepEqual(moved.folders, ['lib/tools/x'])
  const del = deleteFolder(files, [], 'shapes')
  assert.deepEqual(del.removed, ['shapes/__init__.py', 'shapes/area.py'])
  assert.equal(nextFolderName('python', files, []), 'mypackage')
  assert.equal(nextFileName('python', ['shapes/utils.py'], 'shapes'), 'shapes/utils2.py')
  assert.match(starterContent('python', 'shapes/area.py'), /from shapes\.area import greet/)
  assert.match(starterContent('javascript', 'lib/math.js'), /from '\.\/lib\/math\.js'/)
  assert.match(starterContent('typescript', 'lib/math.ts'), /from '\.\/lib\/math'/)
  assert.match(starterContent('bash', 'lib/greet.sh'), /source \.\/lib\/greet\.sh/)
})

test('React, notebook and git files', async () => {
  const { componentName, maxFiles } = await import('./projectFiles.js')
  // React: components, helpers and CSS next to App.jsx
  assert.equal(fileNameProblem('jsx', 'components/Button.jsx', ['App.jsx']), '')
  assert.equal(fileNameProblem('jsx', 'styles.css', ['App.jsx']), '')
  assert.match(fileNameProblem('jsx', 'App.tsx', ['App.jsx']), /used by the runner/)
  assert.match(fileNameProblem('jsx', 'notes.py', []), /end in/)
  assert.equal(componentName('components/todo-item.jsx'), 'TodoItem')
  assert.equal(nextFileName('jsx', ['App.jsx'], 'components'), 'components/Button.jsx')
  assert.match(starterContent('jsx', 'components/Card.jsx'), /export default function Card/)
  assert.match(starterContent('jsx', 'components/Card.jsx'), /import Card from '\.\/components\/Card'/)
  assert.match(starterContent('jsx', 'styles.css'), /import '\.\/styles\.css'/)
  assert.equal(fileLang('jsx', 'a/B.tsx'), 'tsx')
  assert.equal(fileLang('jsx', 'styles.css'), 'css')
  // the notebook: Python rules, data/ is the read-only samples
  assert.equal(fileNameProblem('notebook', 'helpers.py', []), '')
  assert.match(fileNameProblem('notebook', 'data/mine.csv', []), /sample datasets/)
  assert.match(fileNameProblem('notebook', 'random.py', []), /hide Python/)
  assert.equal(maxFiles('notebook'), 30)
  // git: any plain name git takes
  assert.equal(fileNameProblem('git', '.gitignore', []), '')
  assert.equal(fileNameProblem('git', 'README', []), '')
  assert.equal(fileNameProblem('git', 'docs/guide.v2.md', []), '')
  assert.match(fileNameProblem('git', '.git/config', []), /special folder/)
  // a module project: Dockerfile, requirements.txt, .github/workflows/ci.yml, package.json — 59 files besides the main one
  assert.equal(fileNameProblem('project', 'Dockerfile', []), '')
  assert.equal(fileNameProblem('project', 'package.json', []), '')
  assert.equal(fileNameProblem('project', 'main.py', []), '')
  assert.equal(fileNameProblem('project', '.github/workflows/ci.yml', []), '')
  assert.match(fileNameProblem('project', 'my file.py', []), /no spaces/)
  assert.match(fileNameProblem('project', 'node_modules/x.js', []), /special folder/)
  assert.equal(maxFiles('project'), 59)
  assert.equal(nextFileName('project', ['helpers.py'], 'app', 'py'), 'app/helpers.py')
  assert.match(fileNameProblem('git', 'my file.txt', []), /no spaces/)
  assert.equal(maxFiles('git'), 60)
  assert.equal(fileLang('git', 'Makefile'), 'text')
})
