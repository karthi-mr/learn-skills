// Auto-import, quick fixes and hover docs:  node --test src/lib/autoImport.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  addJsImport, addPythonImport, fileExports, importLineFor, jsBoundNames, jsExports, projectImportTable, pythonBoundNames, pythonExports, pythonImportTable,
} from './autoImport.js'
import { closest, quickFixes } from './quickFixes.js'
import { jsDefinition, jsHover, pythonDefinition, pythonHover, wordAt } from './hoverDocs.js'

const data = JSON.parse(readFileSync(new URL('./pythonCompletions.json', import.meta.url)))
const apply = (code, c) => (c ? code.slice(0, c.from) + c.insert + code.slice(c.to) : code)
const applyAll = (code, changes) => [...changes].sort((a, b) => b.from - a.from).reduce((src, c) => apply(src, c), code)
const py = (name) => pythonImportTable(data).find((e) => (e.alias || e.name) === name)

test('python import table: modules, aliases and from-names', () => {
  assert.deepEqual(py('math'), { name: 'math', module: 'math', kind: 'module' })
  assert.deepEqual(py('np'), { name: 'np', module: 'numpy', kind: 'alias', alias: 'np' })
  assert.deepEqual(py('Counter'), { name: 'Counter', module: 'collections', kind: 'from' })
  assert.equal(py('builtins'), undefined)
})

test('python: where the import goes', () => {
  assert.equal(apply('print(1)\n', addPythonImport('print(1)\n', py('math'))), 'import math\n\nprint(1)\n')
  assert.equal(apply('', addPythonImport('', py('math'))), 'import math\n')
  const withImports = 'import os\nimport sys\n\nprint(os, sys)\n'
  assert.equal(apply(withImports, addPythonImport(withImports, py('Counter'))), 'import os\nimport sys\nfrom collections import Counter\n\nprint(os, sys)\n')
  const joined = 'from collections import deque\n\nq = deque()\n'
  assert.equal(apply(joined, addPythonImport(joined, py('Counter'))), 'from collections import deque, Counter\n\nq = deque()\n')
  const doc = '"""Tools."""\nx = 1\n'
  assert.equal(apply(doc, addPythonImport(doc, py('np'))), '"""Tools."""\nimport numpy as np\n\nx = 1\n')
  const shebang = '#!/usr/bin/env python3\nprint(1)\n'
  assert.equal(apply(shebang, addPythonImport(shebang, py('math'))), '#!/usr/bin/env python3\nimport math\n\nprint(1)\n')
  assert.equal(addPythonImport('import math\n', py('math')), null)                 // already there
  assert.equal(addPythonImport('from collections import Counter as C, deque\n', { name: 'deque', module: 'collections', kind: 'from' }), null)
})

test('python: bound names and exports', () => {
  const names = pythonBoundNames('import numpy as np\nfrom a import (b, c as d)\ndef f(x, *args, y=2):\n    for i, j in z:\n        k: int = 3\nwith open(p) as fh:\n    pass\n')
  for (const n of ['np', 'b', 'd', 'f', 'x', 'args', 'y', 'i', 'j', 'k', 'fh']) assert.ok(names.has(n), n)
  assert.deepEqual(pythonExports('def add(a, b):\n    return a\nclass Cart:\n    pass\nRATE = 0.2\n_x = 1\n  inner = 2\n').map((e) => e.name), ['add', 'Cart', 'RATE'])
})

test('javascript: imports join, go under the others, keep semicolons', () => {
  const rf = { name: 'readFileSync', module: 'node:fs', kind: 'from' }
  assert.equal(apply('console.log(1)\n', addJsImport('console.log(1)\n', rf)), "import { readFileSync } from 'node:fs'\n\nconsole.log(1)\n")
  const has = "import { existsSync } from 'node:fs'\nimport x from './x.js'\n\nrun()\n"
  assert.equal(apply(has, addJsImport(has, rf)), "import { existsSync, readFileSync } from 'node:fs'\nimport x from './x.js'\n\nrun()\n")
  const semi = "import x from './x.js';\nrun();\n"
  assert.equal(apply(semi, addJsImport(semi, { name: 'join', module: 'node:path', kind: 'from' })), "import x from './x.js';\nimport { join } from 'node:path';\nrun();\n")
  assert.equal(addJsImport("const readFileSync = 1\n", rf), null)
  const names = jsBoundNames("import a, { b as c, type T } from 'm'\nimport * as ns from 'n'\nconst { d, e: f } = o\nfunction g() {}\nclass H {}\n")
  for (const n of ['a', 'c', 'T', 'ns', 'd', 'f', 'g', 'H']) assert.ok(names.has(n), n)
})

test('project files: exports become auto-imports', () => {
  assert.deepEqual(jsExports('export function add(a, b) {}\nexport const PI = 3\nexport class Cart {}\nexport { a, b as c }\nexport type Id = string\n').map((e) => e.name), ['add', 'PI', 'Cart', 'Id', 'a', 'c'])
  const files = [{ name: 'main.py', content: '' }, { name: 'utils.py', content: 'def add(a, b):\n    return a + b\n' }]
  const t = projectImportTable('python', files, 'main.py')
  assert.deepEqual(t.map((e) => [e.name, e.module, e.kind]), [['utils', 'utils', 'module'], ['add', 'utils', 'from']])
  const ts = projectImportTable('typescript', [{ name: 'math.ts', content: 'export const sq = (n: number) => n * n\n' }], 'main.ts')
  assert.equal(ts[0].module, './math')
  const js = projectImportTable('javascript', [{ name: 'math.js', content: 'export function sq(n) {}\n' }], 'main.mjs')
  assert.equal(js[0].module, './math.js')
})

test('quick fixes: python', () => {
  const ctx = { imports: pythonImportTable(data), builtins: data.modules.builtins.members.map((m) => m[0]), indent: 4 }
  const run = (p, code, at) => { const f = quickFixes('python', p, ctx, code); return f.map((x) => [x.name, applyAll(code, x.edit(code, at, at + 1) || [])]) }
  // unused imports
  assert.deepEqual(run({ message: "'os' imported but unused" }, 'import os\nprint(1)\n', 0), [['Remove unused import', 'print(1)\n']])
  assert.equal(run({ message: "'os' imported but unused" }, 'import os, sys\n', 0)[0][1], 'import sys\n')
  assert.equal(run({ message: "'collections.deque' imported but unused" }, 'from collections import Counter, deque\n', 0)[0][1], 'from collections import Counter\n')
  assert.equal(run({ message: "'numpy as np' imported but unused" }, 'x = 1\nimport numpy as np', 6)[0][1], 'x = 1')
  // undefined name → import / did you mean
  const fixes = run({ message: "undefined name 'Counter'" }, 'c = Counter("aab")\n', 4)
  assert.deepEqual(fixes[0], ['Add “from collections import Counter”', 'from collections import Counter\n\nc = Counter("aab")\n'])
  assert.deepEqual(run({ message: "undefined name 'lenhgt'" }, 'lenght = 3\nprint(lenhgt)\n', 17).map((f) => f[0]), ["Change to 'lenght'"])
  assert.equal(run({ message: "NameError: name 'prnt' is not defined. Did you mean: 'print'?" }, 'prnt("hi")\n', 0)[0][1], 'print("hi")\n')
  // syntax
  assert.equal(run({ message: "SyntaxError: '(' was never closed" }, 'print("hi"  # say hi\nx = 1\n', 5)[0][1], 'print("hi")  # say hi\nx = 1\n')
  assert.equal(run({ message: "SyntaxError: expected ':'" }, 'if x > 1\n    pass\n', 0)[0][1], 'if x > 1:\n    pass\n')
  assert.equal(run({ message: "IndentationError: expected an indented block after 'if' statement on line 1" }, 'if x:\nprint(1)\n', 6)[0][1], 'if x:\n    print(1)\n')
  assert.equal(run({ message: 'IndentationError: unexpected indent' }, 'x = 1\n    y = 2\n', 6)[0][1], 'x = 1\ny = 2\n')
  assert.equal(run({ message: 'f-string is missing placeholders' }, 'print(f"hello")\n', 6)[0][1], 'print("hello")\n')
})

test('quick fixes: javascript, typescript and bash', () => {
  const ctx = { imports: [{ name: 'readFileSync', module: 'node:fs', kind: 'from' }], builtins: ['console', 'Math'] }
  const code = "const t = readFileSync(0, 'utf8')\n"
  const f = quickFixes('javascript', { message: 'ReferenceError: readFileSync is not defined' }, ctx, code)
  assert.equal(applyAll(code, f[0].edit(code, 10, 22)), "import { readFileSync } from 'node:fs'\n\nconst t = readFileSync(0, 'utf8')\n")
  const ts = "consol.log(1)\n"
  const g = quickFixes('typescript', { message: "Cannot find name 'consol'. Did you mean 'console'?" }, ctx, ts)
  assert.equal(applyAll(ts, g.at(-1).edit(ts, 0, 6)), 'console.log(1)\n')
  const sh = 'name=$1\necho $name\n'
  const b = quickFixes('bash', { message: 'Double quote', fix: [{ line: 2, col: 6, end_line: 2, end_col: 6, text: '"' }, { line: 2, col: 11, end_line: 2, end_col: 11, text: '"' }] }, {}, sh)
  assert.equal(applyAll(sh, b[0].edit(sh)), 'name=$1\necho "$name"\n')
  assert.deepEqual(closest('lenth', ['length', 'len', 'list']), ['length'])
})

test('hover docs: python', () => {
  const code = 'import numpy as np\nfrom collections import Counter\n\ndef area(r):\n    """Area of a circle."""\n    return 3.14 * r * r\n\nprint(len(np.mean([1])), Counter(), area(2))\n'
  const at = (word, nth = 0) => { let i = -1; for (let k = 0; k <= nth; k++) i = code.indexOf(word, i + 1); return i + 1 }
  assert.match(pythonHover(code, at('print('), data).code, /^def print\(\*args/)
  assert.equal(pythonHover(code, at('mean'), data).where, 'numpy')
  assert.match(pythonHover(code, at('Counter()'), data).code, /^class Counter/)
  assert.deepEqual(pythonHover(code, at('area(2)'), data), { code: 'def area(r)', doc: 'Area of a circle.', from: code.indexOf('area(2)'), to: code.indexOf('area(2)') + 4 })
  const other = [{ name: 'utils.py', content: 'def add(a, b):\n    """Add two numbers."""\n    return a + b\n' }]
  assert.equal(pythonHover('import utils\nutils.add(1, 2)\n', 20, data, other).doc, 'Add two numbers.')
  assert.equal(pythonHover('from utils import add\nadd(1, 2)\n', 23, data, other).where, 'utils.py')
  assert.equal(pythonHover('x = 1\n', 0, data), null)
  assert.deepEqual(wordAt('os.path.join(a)', 9), { from: 8, to: 12, name: 'join', base: 'os.path' })
  assert.equal(pythonDefinition('class Cart(Base):\n    """A cart."""\n', 'Cart').code, 'class Cart(Base)')
})

test('hover docs: javascript', () => {
  const code = "/** Adds two numbers. */\nexport function add(a, b) {\n  return a + b\n}\nconst sq = (n) => n * n\nconsole.log(add(1, 2), sq(3), Math.max(1, 2))\n"
  const at = (w) => code.lastIndexOf(w) + 1
  assert.deepEqual(jsHover(code, at('add('), []).doc, 'Adds two numbers.')
  assert.equal(jsHover(code, at('sq('), []).code, 'const sq = (n) => …')
  assert.match(jsHover(code, at('max'), []).code, /^Math\.max/)
  assert.match(jsHover(code, at('log'), []).doc, /Prints/)
  const files = [{ name: 'utils.js', content: '/**\n * Doubles a number.\n * @param {number} n\n */\nexport const double = (n) => n * 2\n' }]
  assert.equal(jsHover("import { double } from './utils.js'\ndouble(2)\n", 38, files).doc, 'Doubles a number.\n\n@param n {number}')
  assert.equal(jsDefinition('interface User { name: string }', 'User').code, 'interface User { name: string }')
})

test('project files in folders: modules, paths, import lines', async () => {
  const m = await import('./autoImport.js')
  assert.equal(m.pythonModuleOf('shapes/area.py'), 'shapes.area')
  assert.equal(m.pythonModuleOf('shapes/__init__.py'), 'shapes')
  assert.equal(m.pythonModuleOf('main.py'), null)
  assert.equal(m.pythonModuleOf('my-pkg/x.py'), null)
  assert.equal(m.pythonModuleOf('data.csv'), null)
  const files = [{ name: 'main.py', content: '' }, { name: 'shapes/__init__.py', content: '' }, { name: 'shapes/area.py', content: 'def square(n):\n    return n * n\n\nPI = 3.14\n' }]
  assert.equal(m.resolvePythonModule('shapes.area', files).name, 'shapes/area.py')
  assert.equal(m.resolvePythonModule('shapes', files).name, 'shapes/__init__.py')
  const table = m.projectImportTable('python', files, 'main.py')
  assert.ok(table.some((e) => e.kind === 'from' && e.module === 'shapes.area' && e.name === 'square'))
  assert.ok(table.some((e) => e.kind === 'from' && e.module === 'shapes' && e.name === 'area' && e.what === 'module'))
  const mods = m.projectPythonModules(files, 'main.py')
  assert.deepEqual(mods.shapes.members.map((x) => x[0]), ['area'])
  assert.deepEqual(mods['shapes.area'].members.map((x) => [x[0], x[1], x[2]]), [['square', 'f', '(n)'], ['PI', 'v', '']])
  assert.equal(m.jsSpecifier('javascript', 'main.mjs', 'lib/math.js'), './lib/math.js')
  assert.equal(m.jsSpecifier('typescript', 'lib/a.ts', 'util.ts'), '../util')
  assert.equal(m.jsSpecifier('typescript', 'lib/a.ts', 'lib/deep/b.ts'), './deep/b')
  const js = [{ name: 'main.mjs' }, { name: 'lib/math.js' }, { name: 'lib/index.ts' }]
  assert.equal(m.resolveJsSpecifier('main.mjs', './lib/math.js', js).name, 'lib/math.js')
  assert.equal(m.resolveJsSpecifier('lib/x.mjs', './math.js', js).name, 'lib/math.js')
  assert.equal(m.resolveJsSpecifier('main.ts', './lib', js).name, 'lib/index.ts')
  assert.equal(m.importLineFor('python', 'main.py', 'shapes/area.py', 'square'), 'from shapes.area import square')
  assert.equal(m.importLineFor('typescript', 'main.ts', 'lib/math.ts', 'add'), "import { add } from './lib/math'")
  assert.equal(m.importLineFor('bash', 'script.sh', 'lib/greet.sh'), 'source ./lib/greet.sh')
  const ins = (lang, code, line) => { const c = m.insertImportLine(lang, code, line); return c ? code.slice(0, c.from) + c.insert + code.slice(c.to) : null }
  assert.equal(ins('python', '"""Doc."""\nimport os\n\nprint(1)\n', 'import shapes'), '"""Doc."""\nimport os\nimport shapes\n\nprint(1)\n')
  assert.equal(ins('python', 'print(1)\n', 'import shapes'), 'import shapes\n\nprint(1)\n')
  assert.equal(ins('python', 'import shapes\n', 'import shapes'), null)
  assert.equal(ins('javascript', "import a from 'a'\nconsole.log(1)\n", "import { b } from './b.js'"), "import a from 'a'\nimport { b } from './b.js'\nconsole.log(1)\n")
})

test('React and notebook import lines', () => {
  const card = { name: 'components/Card.jsx', content: 'export default function Card() { return null }\nexport const size = 2\n' }
  assert.deepEqual(fileExports('jsx', card).map((e) => e.name), ['default:Card', 'size'])
  assert.equal(importLineFor('jsx', 'App.jsx', 'components/Card.jsx', 'default:Card'), "import Card from './components/Card'")
  assert.equal(importLineFor('jsx', 'App.jsx', 'components/Card.jsx', 'size'), "import { size } from './components/Card'")
  assert.equal(importLineFor('jsx', 'components/Card.jsx', 'utils/format.js', 'formatPrice'), "import { formatPrice } from '../utils/format'")
  assert.equal(importLineFor('tsx', 'App.tsx', 'styles.css'), "import './styles.css'")
  assert.equal(importLineFor('notebook', '', 'pkg/helpers.py', 'greet'), 'from pkg.helpers import greet')
})
