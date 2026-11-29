// Which names count as built-in types in each language (they get their own colour):  node --test src/lib/codeColors.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isBuiltinType } from './codeColors.js'

test('built-in types per language', () => {
  for (const name of ['int', 'str', 'list', 'dict', 'float', 'bool', 'tuple', 'set', 'bytes', 'Optional', 'List', 'ValueError']) assert.ok(isBuiltinType('python', name), name)
  for (const name of ['print', 'len', 'enumerate', 'my_var', 'self']) assert.ok(!isBuiltinType('python', name), name)
  for (const name of ['string', 'number', 'boolean', 'any', 'unknown', 'void', 'Array', 'Map', 'Promise', 'Record', 'Date']) assert.ok(isBuiltinType('typescript', name), name)
  for (const name of ['String', 'Array', 'Map', 'Set', 'Promise', 'Error']) assert.ok(isBuiltinType('javascript', name), name)
  assert.ok(!isBuiltinType('javascript', 'console'))
  for (const name of ['INTEGER', 'text', 'VARCHAR', 'numeric', 'timestamptz', 'jsonb', 'BOOLEAN', 'serial']) assert.ok(isBuiltinType('sql', name), name)
  assert.ok(!isBuiltinType('sql', 'SELECT'))
})

test('lesson code blocks (Prism) mark built-in types and built-in functions', async () => {
  const { default: Prism } = await import('prismjs')
  globalThis.Prism = Prism
  for (const c of ['python', 'typescript', 'sql']) await import(`prismjs/components/prism-${c}.js`)
  const { installPrismTypeColors } = await import('./codeColors.js')
  installPrismTypeColors(Prism)
  const marked = (code, lang, cls) => [...Prism.highlight(code, Prism.languages[lang], lang).matchAll(new RegExp(`class="[^"]*\\b${cls}\\b[^"]*">([^<]+)<`, 'g'))].map((m) => m[1])
  assert.deepEqual(marked('def f(n: int, xs: list) -> str:\n    print(len(xs))  # int in a comment', 'python', 'builtin-type'), ['int', 'list', 'str'])
  assert.deepEqual(marked('print(len(xs))', 'python', 'builtin-fn'), ['print', 'len'])
  assert.deepEqual(marked('let a: string = "number"; const m: Map<string, number> = new Map()', 'typescript', 'builtin-type').filter((x) => x !== 'Map').sort(), ['number', 'string', 'string'])
  assert.deepEqual(marked('CREATE TABLE t (id INTEGER, note TEXT); -- text', 'sql', 'builtin-type'), ['INTEGER', 'TEXT'])
})
