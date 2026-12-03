// Wrong argument counts in JS / TS calls (lib/jsCallCheck.js) and the JS docs behind hover cards and hints
// (lib/hoverDocs.js, lib/jsDocs.js):  node --test src/lib/jsCallCheck.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parser } from '@lezer/javascript'
import { jsCallProblems } from './jsCallCheck.js'
import { jsDefinition, jsDocText, jsHover, jsMember } from './hoverDocs.js'
import { documentedMembers, jsMemberDoc } from './jsDocs.js'
import { parseDocstring } from './docstring.js'
import { parseSignature } from './signatureHelp.js'

const check = (code, ts = false) => jsCallProblems(code, (ts ? parser.configure({ dialect: 'ts' }) : parser).parse(code), { ts })
  .map((p) => [p.line, p.col, p.endCol, p.severity, p.message])

test('too many / too few arguments to your own functions', () => {
  assert.deepEqual(check('function sum_2(a, b) { return a + b }\nsum_2(2,3,2)\nsum_2(1)\nsum_2(1, 2)\n'), [
    [2, 11, 12, 'warning', 'Expected 2 arguments, but got 3.'],
    [3, 1, 9, 'warning', 'Expected 2 arguments, but got 1.'],
  ])
  assert.deepEqual(check('function f(a: number, b?: string, c = 1) {}\nf()\nf(1, "a", 2, 3)\nconst g = (x: number) => x\ng(1, 2)\n', true).map((p) => p.slice(0, 1).concat(p.slice(3))), [
    [2, 'error', 'Expected 1-3 arguments, but got 0.'],
    [3, 'error', 'Expected 1-3 arguments, but got 4.'],
    [5, 'error', 'Expected 1 arguments, but got 2.'],
  ])
})

test('classes, methods and built-ins', () => {
  const code = 'class P {\n  constructor(name: string) {}\n  greet(to: string) { return to }\n}\nnew P()\nconst p = new P("a")\np.greet("a", "b")\nparseInt("1", 10, 3)\nconst s: string = "a"\ns.split(",", 1, 2)\nconsole.log(1, 2, 3)\n'
  assert.deepEqual(check(code, true).map((p) => [p[0], p[4]]), [
    [5, 'Expected 1 arguments, but got 0.'],
    [7, 'Expected 1 arguments, but got 2.'],
    [8, 'Expected 1-2 arguments, but got 3.'],
    [10, 'Expected 1-2 arguments, but got 3.'],
  ])
})

test('what is skipped: spread, arguments, reassigned names, JSDoc [optional]', () => {
  assert.deepEqual(check('function f(a) {}\nf(...xs)\nfunction v() { return arguments.length }\nv(1, 2)\nlet k = (a) => a\nk = (a, b) => b\nk(1, 2)\n'), [])
  assert.deepEqual(check('/**\n * @param {number} a\n * @param {number} [b]\n */\nfunction h(a, b) {}\nh(1)\n'), [])
  assert.deepEqual(check('function over(a: string): void\nfunction over(a: number, b: number): void\nfunction over(a: any, b?: any) {}\nover(1, 2)\n', true), [])
})

test('JSDoc: types, optional parameters and each @example on its own', () => {
  const text = jsDocText(['Adds two numbers.', '', '@param {number} a - the first', '@param {number} [b=2] - the second', '@returns {number} the sum', '@example', 'add(1, 2)', '// => 3', '@example', 'add(5)'])
  const blocks = parseDocstring(text)
  const params = blocks.find((b) => b.title === 'Parameters').items
  assert.deepEqual(params.map((i) => [i.name, i.kind]), [['a', 'number'], ['b', 'number, optional, default 2']])
  assert.equal(blocks.find((b) => b.title === 'Returns').items[0].kind, 'number')
  const examples = blocks.find((b) => b.title === 'Example').items.map((i) => i.desc.find((d) => d.type === 'code'))
  assert.deepEqual(examples.map((e) => [e.lang, e.text]), [['js', 'add(1, 2)\n// => 3'], ['js', 'add(5)']])
  assert.deepEqual(parseDocstring('Use it:\n\n```js\nconst x = 1\n```').map((b) => b.type), ['p', 'code'])
})

test('hover: headers over several lines, constructors, methods, built-in methods', () => {
  const code = 'function add(\n  a,\n  b = 2,\n) {\n  return a + b\n}\n/** A person. */\nclass Person {\n  /** Make one. */\n  constructor(name, age) {}\n  /** Says hi. @param {string} to - who */\n  greet(to) {}\n}\nconst p = new Person("a", 1)\np.greet("b")\n"abc".toUpperCase()\n'
  assert.equal(jsDefinition(code, 'add').code, 'function add(a, b = 2)')
  assert.deepEqual(jsDefinition(code, 'Person').ctor, { code: 'Person(name, age)', doc: 'Make one.' })
  assert.equal(jsMember(code, 'Person', 'greet').code, 'Person.greet(to)')
  assert.equal(jsHover(code, code.lastIndexOf('greet') + 1).doc, 'Says hi.\n\n@param to {string} — who')
  assert.match(jsHover(code, code.lastIndexOf('toUpperCase') + 1).code, /^String\.toUpperCase\(\): string/)
})

test('every documented built-in has a signature the hint can read', () => {
  for (const key of documentedMembers()) {
    const d = jsMemberDoc(...key.split('.'))
    if (d.code.includes('(')) assert.ok(parseSignature(d.code), key)
  }
})
