// Dashboard resume links:  node --test src/lib/resume.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'

const store = new Map()
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }
const { ago, readResume, rememberLesson, rememberPlayground } = await import('./resume.js')

test('remembers the last lesson and playground tab', () => {
  assert.deepEqual(readResume(), { lesson: null, playground: null })
  rememberLesson({ path: '/learn/python/basics/variables', title: 'Variables', topicTitle: 'Python', moduleTitle: 'Basics' })
  rememberPlayground({ lang: 'notebook', label: 'Python notebook' })
  const r = readResume()
  assert.equal(r.lesson.title, 'Variables')
  assert.equal(r.playground.lang, 'notebook')
})

test('ignores stale or odd entries', () => {
  store.set('skillforge.resume.lesson', JSON.stringify({ path: 'https://evil.example', title: 'x', at: Date.now() }))
  store.set('skillforge.resume.playground', JSON.stringify({ lang: 'python', label: 'Python', at: Date.now() - 90 * 86400000 }))
  assert.deepEqual(readResume(), { lesson: null, playground: null })
  store.set('skillforge.resume.lesson', '{not json')
  assert.equal(readResume().lesson, null)
})

test('ago', () => {
  const now = 1_000_000_000_000
  assert.equal(ago(now - 30_000, now), 'just now')
  assert.equal(ago(now - 5 * 60_000, now), '5 min ago')
  assert.equal(ago(now - 3 * 3600_000, now), '3 h ago')
  assert.equal(ago(now - 26 * 3600_000, now), 'yesterday')
  assert.equal(ago(now - 4 * 86400_000, now), '4 days ago')
})
