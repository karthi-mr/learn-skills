import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ALGORITHMS, parseAnimation, parseEdges, parseNumbers, runAlgorithm } from './algorithms.js'

const SORTS = ['bubble-sort', 'insertion-sort', 'selection-sort', 'merge-sort', 'quick-sort']

test('every sort ends sorted, with every bar done', () => {
  for (const input of ['5 1 4 2 8', '3 3 1 2 2', '9 8 7 6 5 4 3 2 1', '1', '', '2 1']) {
    const want = parseNumbers(input).sort((a, b) => a - b)
    for (const name of SORTS) {
      const frames = runAlgorithm(name, input)
      const last = frames.at(-1)
      assert.deepEqual(last.array, want, `${name} on "${input}"`)
      assert.equal(last.done.length, want.length)
      assert.ok(frames.every((f) => f.kind === 'array' && f.note))
    }
  }
})

test('bubble sort stops early on sorted input', () => {
  assert.ok(runAlgorithm('bubble-sort', '1 2 3 4 5').length < 10)
})

test('binary search finds a value or says where it would go', () => {
  const found = runAlgorithm('binary-search', '9 1 7 3 5 11', { target: '7' })
  assert.match(found.at(-1).note, /Found 7 at index 3/)
  const missing = runAlgorithm('binary-search', '1 3 5', { target: '4' })
  assert.match(missing.at(-1).note, /not in the array \(it would go at index 2\)/)
})

test('bfs visits level by level, dfs goes deep first', () => {
  const edges = 'A-B A-C B-D C-E D-F'
  assert.deepEqual(runAlgorithm('bfs', edges, { start: 'A' }).at(-1).order, ['A', 'B', 'C', 'D', 'E', 'F'])
  assert.deepEqual(runAlgorithm('dfs', edges, { start: 'A' }).at(-1).order, ['A', 'B', 'D', 'F', 'C', 'E'])
  assert.equal(runAlgorithm('bfs', '', {}).length, 1)
  assert.deepEqual(parseEdges('A-B, B-C x-'), [['A', 'B'], ['B', 'C']])
})

test('the heap keeps the smallest at the root', () => {
  const last = runAlgorithm('heap-push', '5 3 8 1 9 2').at(-1)
  const h = last.array
  assert.equal(h[0], 1)
  for (let i = 1; i < h.length; i++) assert.ok(h[(i - 1) >> 1] <= h[i])
})

test('the LCS table fills to the right answer', () => {
  const last = runAlgorithm('lcs', 'ABCBDAB BDCABA').at(-1)
  assert.equal(last.grid[7][6], 4)
  assert.equal(last.rows.length, 8)
})

test('the block format and limits', () => {
  assert.deepEqual(parseAnimation('algorithm: bfs\ninput: A-B B-C\nstart: B\n'), { algorithm: 'bfs', input: 'A-B B-C', start: 'B' })
  assert.equal(parseNumbers(Array(40).fill(1).join(' ')).length, 16)
  assert.deepEqual(runAlgorithm('nope', '1 2'), [])
  assert.equal(Object.keys(ALGORITHMS).length, 10)
})
