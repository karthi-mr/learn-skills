import { test } from 'node:test'
import assert from 'node:assert/strict'
import { complete } from './gitComplete.js'

const graph = { refs: [{ name: 'main' }, { name: 'feature/login' }, { name: 'feature/fast' }, { name: 'v1' }],
  files: [{ path: 'app.py' }, { path: 'README.md' }, { path: 'docs/guide.md' }] }

test('first word: commands', () => {
  assert.deepEqual(complete('gi', graph), { text: 'git ', options: [] })
  assert.equal(complete('cl', graph).text, 'clear ')
})

test('git subcommands; several matches list the options', () => {
  assert.equal(complete('git sw', graph).text, 'git switch ')
  assert.equal(complete('git sta', graph).text, 'git sta')
  assert.deepEqual(complete('git sta', graph).options, ['stash', 'status'])
  assert.equal(complete('git cher', graph).text, 'git cherry-pick ')
})

test('branches for switch/merge, with the common prefix first', () => {
  assert.equal(complete('git switch m', graph).text, 'git switch main ')
  const c = complete('git merge fea', graph)
  assert.equal(c.text, 'git merge feature/')
  assert.deepEqual(complete(c.text, graph).options, ['feature/fast', 'feature/login'])
  assert.equal(complete('git merge feature/l', graph).text, 'git merge feature/login ')
})

test('files and folders for add, cat and the rest', () => {
  assert.equal(complete('git add a', graph).text, 'git add app.py ')
  assert.equal(complete('cat d', graph).text, 'cat docs/')                 // a folder: no space, keep going
  assert.equal(complete('cat docs/g', graph).text, 'cat docs/guide.md ')
  assert.deepEqual(complete('git add zz', graph), { text: 'git add zz', options: [] })
})
