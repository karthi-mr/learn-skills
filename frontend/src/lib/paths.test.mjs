// Learning paths:  node --test src/lib/paths.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PATHS, pathProgress } from './paths.js'

const ALL = ['ai-llm-engineering', 'aws-cloud', 'celery', 'django', 'docker-kubernetes', 'dsa', 'fastapi', 'flask', 'git-cicd', 'html-css', 'javascript', 'linux', 'machine-learning', 'math-ai-dsa', 'matplotlib-seaborn', 'mongodb', 'networking-security', 'numpy-pandas', 'python', 'react', 'redis', 'spreadsheets', 'sql-postgres', 'statistics', 'system-design', 'typescript']

test('every path uses real topics, once each', () => {
  for (const p of PATHS) {
    assert.ok(p.topics.length >= 3, p.id)
    assert.equal(new Set(p.topics).size, p.topics.length, `${p.id}: no repeats`)
    for (const s of p.topics) assert.ok(ALL.includes(s), `${p.id}: ${s}`)
  }
  assert.equal(new Set(PATHS.map((p) => p.id)).size, PATHS.length)
})

test('progress along a path: done steps, the current one, missing topics skipped', () => {
  const topics = [{ slug: 'html-css', completed: true }, { slug: 'typescript', completed: false }, { slug: 'react', completed: false }]
  const p = pathProgress(PATHS.find((x) => x.id === 'web'), topics)
  assert.deepEqual(p.steps.map((s) => [s.slug, s.done, s.current]), [['html-css', true, false], ['typescript', false, true], ['react', false, false]])
  assert.equal(p.total, 3, 'javascript and git-cicd are not in this list, so they are left out')
  assert.equal(p.next.slug, 'typescript')
  const finished = pathProgress({ id: 'x', topics: ['html-css'] }, topics)
  assert.equal(finished.next, null)
})
