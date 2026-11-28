// Which Playground tab a lesson code block opens in:  node --test src/playground/handoff.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tabFor, payloadFor } from './handoff.js'

test('lesson code goes to the right Playground tab', () => {
  assert.equal(tabFor('python', 'print(1)'), 'python')
  assert.equal(tabFor('js', 'console.log(1)'), 'javascript')
  assert.equal(tabFor('ts', 'let x: number = 1'), 'typescript')
  assert.equal(tabFor('sql', 'SELECT 1;'), 'postgresql')
  assert.equal(tabFor('bash', 'ls -la\ngrep x file'), 'bash')
  assert.equal(tabFor('bash', '# start\ngit init\n$ git add .\ngit commit -m "x"'), 'git')     // only git commands → Git tab
  assert.equal(tabFor('bash', 'git status\nls'), 'bash')
  assert.equal(tabFor('jsx', 'export default function App() { return <p/> }'), 'react')
  assert.equal(tabFor('jsx', '<Button onClick={go} />'), null)                               // a fragment can't render
  assert.equal(tabFor('yaml', 'a: 1'), null)
  assert.equal(tabFor('python', '   '), null)
})

test('payloads', () => {
  assert.deepEqual(payloadFor('git', 'bash', '# setup\n$ git init\ngit add .'), { commands: ['git init', 'git add .'] })
  assert.deepEqual(payloadFor('bash', 'bash', '$ ls\necho hi'), { code: 'ls\necho hi' })
  assert.deepEqual(payloadFor('react', 'tsx', 'x'), { code: 'x', lang: 'tsx' })
})
