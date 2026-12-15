import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  checkBlank, checkOrder, checkPredict, hashText, parseBug, parseFill, parseOrder, parsePredict, shuffled, splitSections,
} from './exercises.js'

test('sections and the optional language line', () => {
  const s = splitSections('--- lang javascript\nconsole.log(1)\n--- output\n1\n--- explain\nIt logs.\n')
  assert.equal(s.lang, 'javascript')
  assert.equal(s.code, 'console.log(1)')
  assert.deepEqual(s.sections, { output: '1', explain: 'It logs.' })
  assert.equal(splitSections('x = 1').lang, 'python')
})

test('predict the output ignores trailing spaces and blank lines at the ends', () => {
  const p = parsePredict('print(1)\nprint(2)\n--- output\n1\n2\n--- explain\nTwo lines.')
  assert.equal(p.output, '1\n2')
  assert.ok(checkPredict(p.output, '1  \n2\n\n'))
  assert.ok(checkPredict(p.output, '\r\n1\r\n2'))
  assert.ok(!checkPredict(p.output, '1 2'))
  assert.ok(!checkPredict(p.output, '2\n1'))
})

test('fill in the blank: one answer line per blank, alternatives, spacing and quotes ignored', () => {
  const f = parseFill('def area(r):\n    return ___ * r ** ___\n--- answers\nmath.pi | 3.14159\n2\n--- explain\nπr²')
  assert.equal(f.blanks, 2)
  assert.deepEqual(f.answers, [['math.pi', '3.14159'], ['2']])
  assert.ok(checkBlank(f.answers[0], ' math.pi '))
  assert.ok(checkBlank(f.answers[0], '3.14159'))
  assert.ok(!checkBlank(f.answers[0], '3.14'))
  assert.ok(checkBlank(["'a' + b"], '"a"+b'))
})

test('order the lines: shuffled never starts solved, and duplicates may swap', () => {
  const o = parseOrder('def f(xs):\n    s = 0\n\n    for x in xs:\n        s += x\n    return s')
  assert.equal(o.lines.length, 5)                   // blank lines dropped
  for (let seed = 1; seed < 50; seed++) {
    const order = shuffled(o.lines.length, seed)
    assert.deepEqual([...order].sort(), [0, 1, 2, 3, 4])
    assert.ok(!checkOrder(o.lines, order))
  }
  assert.ok(checkOrder(o.lines, [0, 1, 2, 3, 4]))
  assert.ok(checkOrder(['a', 'x', 'x'], [0, 2, 1]))
  assert.deepEqual(shuffled(1), [0])
  assert.equal(hashText('abc'), hashText('abc'))
})

test('spot the bug: one or more line numbers', () => {
  const b = parseBug('def avg(xs):\n    return sum(xs) / len(x)\n--- bug 2\n--- explain\nTypo.')
  assert.deepEqual(b.bug, [2])
  assert.equal(b.lines.length, 2)
  assert.deepEqual(parseBug('a\nb\nc\n--- bug 1, 3').bug, [1, 3])
})
