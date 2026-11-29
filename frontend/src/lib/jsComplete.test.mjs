// JavaScript / TypeScript typed-variable suggestions:  node --test src/lib/jsComplete.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyse, membersOf, suggest, typeOfAnnotation, typeOfValue } from './jsComplete.js'

const labels = (before, code = before) => (suggest(before, code)?.options || []).map((o) => o.label)

test('members come from the real prototypes', () => {
  assert.ok(membersOf('String').some((m) => m.label === 'toUpperCase' && m.type === 'method'))
  assert.ok(membersOf('String').some((m) => m.label === 'length' && m.type === 'property'))
  assert.ok(membersOf('Array').map((m) => m.label).includes('flatMap'))
  assert.ok(!membersOf('Array').map((m) => m.label).includes('constructor'))
  assert.ok(membersOf('Map').map((m) => m.label).includes('get'))
})

test('annotations and values', () => {
  assert.equal(typeOfAnnotation('string'), 'String')
  assert.equal(typeOfAnnotation('number[]'), 'Array')
  assert.equal(typeOfAnnotation('Array<User>'), 'Array')
  assert.equal(typeOfAnnotation('string | null'), 'String')
  assert.equal(typeOfAnnotation('Map<string, number>'), 'Map')
  assert.equal(typeOfAnnotation('User'), null)
  assert.equal(typeOfValue("'hi'"), 'String')
  assert.equal(typeOfValue('`x${1}`'), 'String')
  assert.equal(typeOfValue('3.14'), 'Number')
  assert.equal(typeOfValue('[1, 2]'), 'Array')
  assert.equal(typeOfValue('new Set()'), 'Set')
  assert.equal(typeOfValue('/ab+c/i'), 'RegExp')
  assert.equal(typeOfValue('csv.split(",")'), 'Array')
  assert.equal(typeOfValue('name.trim()'), 'String')
  assert.equal(typeOfValue('fetch(url)'), 'Promise')
})

test('typed variables, parameters and literals get their type\'s members', () => {
  const code = [
    'const n: string = getName()', 'let total = 0', 'const items: number[] = []', 'const seen = new Set<string>()',
    "const parts = 'a,b'.split(',')", 'let when: Date | undefined', 'function show(label: string, values: Array<number>, sep = ", ") {', '}',
    'const greet = (who: string) => who', '// const fake: string = "comment"',
  ].join('\n')
  const has = (v, member) => labels(`${v}.`, `${code}\n${v}.`).includes(member)
  assert.ok(has('n', 'toUpperCase'), 'n: string')
  assert.ok(has('total', 'toFixed'), 'number literal')
  assert.ok(has('items', 'push') && has('parts', 'join'), 'arrays')
  assert.ok(has('seen', 'add'), 'new Set')
  assert.ok(has('when', 'getTime'), 'Date | undefined')
  assert.ok(has('label', 'padStart') && has('values', 'reduce') && has('sep', 'split'), 'parameters and defaults')
  assert.ok(has('who', 'includes'), 'arrow parameter')
  assert.equal(analyse(code).fake, undefined, 'comments are ignored')
  assert.ok(labels("'abc'.").includes('slice'), 'string literal')
  assert.ok(labels('[1, 2].').includes('map'), 'array literal')
  assert.equal(suggest('Math.', 'Math.'), null, 'globals are left to the global completer')
  assert.equal(suggest('unknown.', 'unknown.'), null)
})

const jsLabels = (code) => (suggest(code.split('\n').pop(), code)?.options || []).map((o) => o.label)

test('object literals, interfaces, type aliases and classes declared in the code', () => {
  assert.deepEqual(jsLabels('const o = { name: "x", age: 2, greet() { return 1 }, run: () => 1 }\no.'), ['name', 'age', 'greet', 'run'])
  assert.deepEqual(jsLabels('const user = {\n  id: 1,\n  tags: ["x", "y"],\n  nested: { a: 1 },\n}\nuser.'), ['id', 'tags', 'nested'])
  assert.deepEqual(jsLabels('const name = "a", age = 2\nconst p = { name, age }\np.'), ['name', 'age'])
  assert.deepEqual(jsLabels('interface Person {\n  name: string\n  age?: number\n  greet(): string\n}\nconst p: Person = { name: "a", greet: () => "" }\np.'), ['name', 'age', 'greet'])
  assert.deepEqual(jsLabels('type Point = { x: number; y: number }\nfunction f(pt: Point) {\n  pt.'), ['x', 'y'])
  assert.deepEqual(jsLabels('interface A { a: number }\ninterface B extends A { b: string }\nlet x: B\nx.'), ['b', 'a'])
  const dog = 'class Dog {\n  name: string\n  constructor(name) { this.name = name; this.legs = 4 }\n  bark() { return "woof" }\n  static create() {}\n}\n'
  assert.deepEqual(jsLabels(`${dog}const d = new Dog("rex")\nd.`), ['name', 'bark', 'legs'], 'instances: no static members')
  assert.deepEqual(jsLabels('class Dog {\n  bark() {}\n  run() {\n    this.'), ['bark', 'run'], 'this. inside a class still being typed')
})
