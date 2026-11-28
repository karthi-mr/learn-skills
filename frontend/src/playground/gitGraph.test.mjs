// Tests for the Git playground's history diagram layout:  node --test src/playground/gitGraph.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { layoutGraph, labelsByCommit, describeStatus } from './gitGraph.js'

const c = (hash, ...parents) => ({ hash, parents, subject: hash })

test('a straight history stays in one lane', () => {
  const g = layoutGraph([c('c3', 'c2'), c('c2', 'c1'), c('c1')])
  assert.deepEqual(g.rows.map((r) => r.lane), [0, 0, 0])
  assert.equal(g.width, 1)
  assert.equal(g.edges.length, 2)
})

test('a branch and a merge use a second lane that closes again', () => {
  // m = merge of b2 (feature) into a2 (main); both started from a1
  const g = layoutGraph([c('m', 'a2', 'b2'), c('b2', 'b1'), c('a2', 'a1'), c('b1', 'a1'), c('a1')])
  const lane = Object.fromEntries(g.rows.map((r) => [r.commit.hash, r.lane]))
  assert.equal(lane.m, 0)
  assert.equal(lane.a2, 0)
  assert.equal(lane.b2, 1)
  assert.equal(lane.b1, 1)
  assert.equal(lane.a1, 0)
  assert.equal(g.width, 2)
  assert.ok(g.edges.some((e) => e.merge && e.from.row === 0 && e.to.lane === 1))
})

test('two branch tips side by side, and parents beyond the list', () => {
  const g = layoutGraph([c('f2', 'f1'), c('m2', 'm1'), c('f1', 'm1'), c('m1', 'older')])
  const lane = Object.fromEntries(g.rows.map((r) => [r.commit.hash, r.lane]))
  assert.notEqual(lane.f2, lane.m2)
  assert.equal(lane.m1, lane.f2)                                    // the first lane waiting for m1 takes it
  assert.ok(g.edges.some((e) => e.to === null))                     // m1's parent isn't shown
})

test('labels: current branch first, detached HEAD, status words', () => {
  const labels = labelsByCommit({ branch: 'main', head: 'x', refs: [{ name: 'feature', type: 'branch', target: 'x' }, { name: 'main', type: 'branch', target: 'x' }, { name: 'v1', type: 'tag', target: 'x' }] })
  assert.deepEqual(labels.get('x').map((l) => l.name), ['main', 'feature', 'v1'])
  assert.deepEqual(labelsByCommit({ branch: null, head: 'y', refs: [] }).get('y').map((l) => l.name), ['HEAD'])
  assert.equal(describeStatus('??').label, 'untracked')
  assert.equal(describeStatus('UU').tone, 'bad')
  assert.equal(describeStatus('M ').label, 'modified · staged')
  assert.equal(describeStatus(' M').label, 'modified · not staged')
})
