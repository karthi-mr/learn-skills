// Whole docstrings (VS Code style): your own defs' docstrings, JSDoc comments, and where a method's docs live.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { docstringAt, jsDefinition, pythonDefinition } from './hoverDocs.js'
import { pythonLookup } from './pythonDocs.js'

const data = JSON.parse(readFileSync(new URL('./pythonCompletions.json', import.meta.url)))

test('a def shows its whole docstring, cleaned like inspect.cleandoc', () => {
  const code = 'def area(w, h=2):\n    """The area.\n\n    Args:\n        w: the width\n    """\n    return w * h\n'
  assert.deepEqual(pythonDefinition(code, 'area'), { code: 'def area(w, h=2)', doc: 'The area.\n\nArgs:\n    w: the width' })
  assert.equal(pythonDefinition("def f():\n    'One line.'\n", 'f').doc, 'One line.')
  assert.equal(pythonDefinition('class A:\n    """\n    Starts on the next line.\n    """\n', 'A').doc, 'Starts on the next line.')
  assert.equal(pythonDefinition('def g():\n    return 1\n', 'g').doc, '')
  assert.equal(docstringAt(["    r'''raw", "    text'''"], 0), 'raw\ntext')
})

test('JSDoc: the description, then each tag on its own line', () => {
  const code = '/**\n * Adds two numbers.\n * Carefully.\n *\n * More.\n * @param {number} a - the first\n * @param {number} [b=2] the second\n * @returns {number} the sum\n */\nfunction add(a, b = 2) {}'
  assert.equal(jsDefinition(code, 'add').doc, 'Adds two numbers.\nCarefully.\n\nMore.\n\n@param a {number} — the first\n@param b {number, optional, default 2} — the second\n@returns {number} — the sum')
})

test('a method of a variable of a known type, and where its whole docstring lives', () => {
  const code = "s = 'a b'\ns.split"
  const res = pythonLookup(code, code.length, data)
  assert.equal(res.source, 'str')
  assert.equal(res.name, 'split')
  assert.match(res.code, /^def split\(/)
  const m = pythonLookup('import math\nmath.sqrt', 21, data)
  assert.equal(m.source, 'math')
  assert.equal(pythonLookup('print', 3, data).source, 'builtins')
})
