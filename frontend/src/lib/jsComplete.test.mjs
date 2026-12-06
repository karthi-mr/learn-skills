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

// ---- the same model / typed-parameter cases the Python editor handles (FastAPI-style code), in JS and TS
const IFACE = `interface Base {
  /** page size */
  limit: number
}
interface FilterParams extends Base {
  completed?: boolean
  label(): string
}
`
const fieldsAfter = (code, extra = '') => (suggest(code.split('\n').pop(), code, extra)?.options || []).map((o) => o.label).sort()

test('a parameter typed with your interface gets its fields — one line or several, wrapped or optional', () => {
  const want = ['completed', 'label', 'limit']
  for (const params of ['filter: FilterParams', '\n  filter: FilterParams,\n  page = 1,\n', 'filter?: FilterParams', 'filter: Partial<FilterParams>',
    'filter: Readonly<FilterParams>', 'filter: FilterParams | undefined', 'filter: FilterParams | null = null']) {
    assert.deepEqual(fieldsAfter(`${IFACE}function f(${params}) {\n  filter.`), want, params)
  }
  assert.deepEqual(fieldsAfter(`${IFACE}const g = async (\n  filter: FilterParams,\n): Promise<void> => {\n  filter.`), want)
})

test('constructor parameter properties are fields; JSDoc types work in plain JavaScript', () => {
  const cls = 'class Repo {\n  constructor(public page: number, private readonly db: object, name: string) {}\n}\nconst r = new Repo(1, {}, "x")\nr.'
  assert.deepEqual(fieldsAfter(cls), ['db', 'page'])
  const td = '/**\n * @typedef {Object} FilterParams\n * @property {boolean} completed - done or not\n * @property {number} [limit=20] - how many\n */\n'
  assert.deepEqual(fieldsAfter(`${td}/**\n * @param {FilterParams} filter\n */\nfunction f(filter) {\n  filter.`), ['completed', 'limit'])
  assert.deepEqual(fieldsAfter(`${td}/** @type {FilterParams} */\nconst f = {}\nf.`), ['completed', 'limit'])
})

test('types imported from your other files: interfaces, aliases, default classes, JSDoc typedefs', async () => {
  const { importedDeclarations } = await import('./jsComplete.js')
  const files = [
    { name: 'main.ts', content: '' },
    { name: 'schemas.ts', content: `export ${IFACE.replace('interface FilterParams', 'export interface FilterParams')}` },
    { name: 'lib/task.js', content: '/**\n * @typedef {Object} Opts\n * @property {number} retries\n */\nexport default class Task {\n  constructor(title) {\n    this.title = title\n  }\n  done() {}\n}\n' },
  ]
  const run = (code, from = 'main.ts') => fieldsAfter(code, importedDeclarations(code, files, from))
  assert.deepEqual(run("import { FilterParams } from './schemas'\nfunction f(filter: FilterParams) {\n  filter."), ['completed', 'label', 'limit'])
  assert.deepEqual(run("import type { FilterParams as FP } from './schemas'\nconst g = (filter: FP) => {\n  filter."), ['completed', 'label', 'limit'])
  assert.deepEqual(run("import Task from './lib/task'\nconst t = new Task('x')\nt."), ['done', 'title'])
  assert.deepEqual(run("import { Opts } from './lib/task.js'\n/** @param {Opts} o */\nfunction f(o) {\n  o.", 'main.js'), ['retries'])
  assert.equal(importedDeclarations("import fs from 'node:fs'", files, 'main.ts'), '')
})

test('inside an object typed as your interface: the fields not written yet (like Python keyword arguments)', async () => {
  const { objectFields } = await import('./jsComplete.js')
  const keys = (code, extra) => (objectFields(code, extra)?.options || []).map((o) => o.label).sort()
  assert.deepEqual(keys(`${IFACE}const p: FilterParams = { `), ['completed', 'limit'])
  assert.deepEqual(keys(`${IFACE}const p: FilterParams = {\n  limit: 3,\n  `), ['completed'])
  assert.deepEqual(keys(`${IFACE}function load(id: number, filter: Partial<FilterParams>) {}\nload(1, { `), ['completed', 'limit'])
  assert.deepEqual(keys(`${IFACE}class Repo {\n  constructor(opts: FilterParams) {}\n}\nnew Repo({ co`), ['completed', 'limit'])
  assert.deepEqual(keys(`${IFACE}function make(): FilterParams {\n  return { `), ['completed', 'limit'])
  assert.equal(objectFields(`${IFACE}function f() {\n  `), null)                  // a function body isn't an object
  assert.equal(objectFields('const p = { '), null)                                  // an untyped object
  assert.equal(objectFields(`${IFACE}const p: FilterParams = { `).options[0].apply, 'completed: ')
})

test('hovering a field shows its declaration and comment; an inherited one says where it is from', async () => {
  const { jsHover } = await import('./hoverDocs.js')
  const at = (code, files, from) => jsHover(code, code.length - 2, files, from)
  const own = `${IFACE}function f(filter: FilterParams) {\n  filter.limit`
  assert.deepEqual((({ code, doc, where }) => ({ code, doc, where }))(at(own)), { code: 'limit: number', doc: 'page size', where: 'FilterParams (from Base)' })
  const files = [{ name: 'schemas.ts', content: IFACE }]
  const imported = "import { FilterParams } from './schemas'\nfunction f(filter: FilterParams) {\n  filter.completed"
  assert.equal(at(imported, files, 'main.ts').code, 'completed?: boolean')
})

test('relative imports without an extension find .tsx / .jsx files and index files', async () => {
  const { importedDeclarations } = await import('./jsComplete.js')
  const files = [
    { name: 'components/Button.tsx', content: 'export interface ButtonProps { label: string; onClick?: () => void }' },
    { name: 'lib/index.jsx', content: '/** @typedef {Object} Item\n * @property {string} id\n */' },
  ]
  assert.match(importedDeclarations("import type { ButtonProps } from './components/Button'", files, 'typed.tsx'), /label: string/)
  assert.match(importedDeclarations("import { ButtonProps as P } from '../components/Button'", files, 'pages/Home.tsx'), /interface P\b/)
  assert.match(importedDeclarations("import { Item } from './lib'", files, 'app.jsx'), /@property \{string\} id/)
})

test('field hover: the whole name, and fields on the declaration line', async () => {
  const { jsField } = await import('./hoverDocs.js')
  assert.equal(jsField('interface T {\n  idx: number\n  id: string\n}', 'T', 'id').code, 'id: string')        // not idx
  const one = 'export interface ButtonProps { label: string; onClick?: () => void }'
  assert.equal(jsField(one, 'ButtonProps', 'label').code, 'label: string')
  assert.equal(jsField(one, 'ButtonProps', 'onClick').code, 'onClick?: () => void')
  assert.equal(jsField('type P = { a: Map<string, number>, b: number }', 'P', 'b').code, 'b: number')
  assert.equal(jsField(one, 'ButtonProps', 'lab'), null)
})

test('a JSDoc @param types that function only; others keep their own types', () => {
  const TD = '/** @typedef {Object} Task\n * @property {string} title\n */\n/** @param {Task} item */\nfunction a(item) {\n  return item\n}\n'
  assert.equal(suggest('  item.', `${TD}function b(item: string) {\n  item.`).type, 'String')
  assert.equal(suggest('  item.', `${TD}function b(item) {\n  item.`), null)                   // untyped elsewhere
  assert.equal(suggest('  item.', '/** @typedef {Object} Task\n * @property {string} title\n */\n/** @param {Task} item */\nconst a = (item) => {\n  item.').cls, 'Task')
})

test('object fields see the whole file: later declarations, and keys written after the cursor', async () => {
  const { objectFields } = await import('./jsComplete.js')
  const I = 'interface FilterParams { completed?: boolean; limit: number; q: string }\n'
  const keys = (before, full) => (objectFields(before, '', full)?.options || []).map((o) => o.label).sort()
  assert.deepEqual(keys('createTask({ ', `createTask({ })\n${I}function createTask(opts: FilterParams) {}`), ['completed', 'limit', 'q'])
  assert.deepEqual(keys(`${I}const p: FilterParams = { `, `${I}const p: FilterParams = { , limit: 5, q: 'x' }`), ['completed'])
  let called = 0
  assert.equal(objectFields(`${I}const n = 1 + `, () => { called++; return '' }), null)
  assert.equal(called, 0)                                     // not an object's place: the other files aren't read
})
