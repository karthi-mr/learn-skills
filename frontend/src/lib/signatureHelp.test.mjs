import { test } from 'node:test'
import assert from 'node:assert/strict'
import { activeParam, callAt, parseSignature } from './signatureHelp.js'

const at = (src, lang) => { const pos = src.indexOf('|'); return callAt(src.replace('|', ''), pos, lang) }

test('callAt finds the call and the argument the cursor is in', () => {
  assert.deepEqual(pick(at('print(|')), { name: 'print', base: null, arg: 0 })
  assert.deepEqual(pick(at('x = math.pow(2, |')), { name: 'pow', base: 'math', arg: 1 })
  assert.deepEqual(pick(at('f(a, [1, 2], {"k": (3, 4)}, "x, y", |')), { name: 'f', base: null, arg: 4 })
  assert.deepEqual(pick(at('outer(1, inner(2, |')), { name: 'inner', base: null, arg: 1 })
  assert.deepEqual(pick(at('outer(1, inner(2), |')), { name: 'outer', base: null, arg: 2 })
  assert.equal(at('s.split(sep=|').argText, 'sep=')
  assert.deepEqual(pick(at('def area(w, h):\n    return w\n\narea(3, |')), { name: 'area', base: null, arg: 1 })
  assert.deepEqual(pick(at('console.log("a(", |', 'javascript')), { name: 'log', base: 'console', arg: 1 })
})

test('callAt is null outside a call', () => {
  assert.equal(at('print(1)|'), null)
  assert.equal(at('x = [1, |'), null)
  assert.equal(at('if (a and |'), null)
  assert.equal(at('print("text (|'), null, 'inside a string')
  assert.equal(at('x = (1 + |'), null, 'a bracketed expression')
})

test('parseSignature splits the parameters and leaves out / and *', () => {
  const s = parseSignature('def area(w, h=2, *, unit="cm") -> float')
  assert.deepEqual(s.params.map((p) => p.label), ['w', 'h=2', 'unit="cm"'])
  assert.equal(s.label.slice(s.params[1].from, s.params[1].to), 'h=2')
  assert.deepEqual(parseSignature('(width, fillchar=\' \', /)').params.map((p) => p.label), ['width', "fillchar=' '"])
  assert.deepEqual(parseSignature('S.count(sub[, start[, end]]) -> int').params.map((p) => p.label), ['sub', 'start', 'end'])
  assert.deepEqual(parseSignature('fn(a: Dict[str, int], b: Callable[[int], str])').params.map((p) => p.label), ['a: Dict[str, int]', 'b: Callable[[int], str]'])
  assert.equal(parseSignature('no parens'), null)
})

test('activeParam: by position, by keyword, past self, stays on *args', () => {
  const p = parseSignature('def f(a, b, *args, key=None, **kw)').params
  assert.equal(activeParam(p, { arg: 1, argText: ' 2' }), 1)
  assert.equal(activeParam(p, { arg: 5, argText: ' 9' }), 2)
  assert.equal(activeParam(p, { arg: 1, argText: ' key=' }), 3)
  assert.equal(activeParam(p, { arg: 1, argText: ' other=' }), 4)
  const m = parseSignature('def greet(self, name)').params
  assert.equal(activeParam(m, { arg: 0, argText: '' }, { method: true }), 1)
  assert.equal(activeParam(parseSignature('f(a)').params, { arg: 3, argText: '' }), -1)
})

function pick(c) { return c && { name: c.name, base: c.base, arg: c.arg } }
