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
