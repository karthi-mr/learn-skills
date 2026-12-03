// Docstrings → blocks (VS Code-style hover cards):  node --test src/lib/docstring.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inline, paramDoc, parseDocstring } from './docstring.js'

const titles = (blocks) => blocks.filter((b) => b.type === 'section').map((b) => b.title)

test('NumPy style: sections, parameters with types, wrapped types, examples', () => {
  const doc = 'Merge two frames.\n\nParameters\n----------\nright : DataFrame\n    Object to merge with.\nhow : {\'left\', \'inner\'},\n    default \'inner\'\n    Type of merge.\n\nReturns\n-------\nDataFrame\n    The merged frame.\n\nExamples\n--------\n>>> df.merge(other)\n   a  b\n0  1  2'
  const b = parseDocstring(doc)
  assert.deepEqual(b[0], { type: 'p', text: 'Merge two frames.' })
  assert.deepEqual(titles(b), ['Parameters', 'Returns', 'Examples'])
  const params = b[1].items
  assert.deepEqual(params.map((p) => [p.name, p.kind]), [['right', 'DataFrame'], ['how', "{'left', 'inner'}, default 'inner'"]])
  assert.deepEqual(params[1].desc, [{ type: 'p', text: 'Type of merge.' }])
  assert.deepEqual(b[2].items[0], { name: '', kind: 'DataFrame', desc: [{ type: 'p', text: 'The merged frame.' }] })
  assert.equal(b[3].blocks[0].type, 'code')
  assert.equal(b[3].blocks[0].lang, 'pycon')
})

test('Google style, including your own functions', () => {
  const doc = 'Area of a rectangle.\n\nArgs:\n    width (float): The width.\n    height: The height,\n        in metres.\n\nReturns:\n    float: The area.\n\nRaises:\n    ValueError: If a side is negative.'
  const b = parseDocstring(doc)
  assert.deepEqual(titles(b), ['Args', 'Returns', 'Raises'])
  assert.deepEqual(b[1].items.map((p) => [p.name, p.kind, p.desc[0].text]), [['width', 'float', 'The width.'], ['height', '', 'The height, in metres.']])
  assert.deepEqual([b[2].items[0].name, b[2].items[0].kind, b[2].items[0].desc[0].text], ['', 'float', 'The area.'])
  assert.equal(b[3].items[0].name, 'ValueError')
  assert.equal(paramDoc(doc, 'height'), 'The height, in metres.')
})

test('reST fields and JSDoc tags become Parameters / Returns', () => {
  const b = parseDocstring('Add.\n\n:param a: first\n:type a: int\n:param int b: second\n:returns: the sum\n:rtype: int')
  assert.deepEqual(titles(b), ['Parameters', 'Returns'])
  assert.deepEqual(b[1].items.map((p) => [p.name, p.kind]), [['a', 'int'], ['b', 'int']])
  assert.equal(b[2].items[0].kind, 'int')
  const js = parseDocstring('Adds.\n\n@param a — the first\n@returns — the sum')
  assert.deepEqual(js[1].items[0].name, 'a')
  assert.equal(paramDoc('Adds.\n\n@param a — the first', 'a'), 'the first')
})

test("CPython's built-ins: an indented name / description list", () => {
  const doc = 'Return a list of the substrings.\n\n  sep\n    The separator.\n  maxsplit\n    Maximum number of splits.\n\nSplitting starts at the front.'
  const b = parseDocstring(doc)
  assert.equal(b[1].type, 'section')
  assert.deepEqual(b[1].items.map((p) => p.name), ['sep', 'maxsplit'])
  assert.equal(paramDoc(doc, 'maxsplit'), 'Maximum number of splits.')
  assert.equal(b[2].text, 'Splitting starts at the front.')
})

test('literal blocks, directives, lists and inline markup', () => {
  const b = parseDocstring('Use it like this::\n\n    x = f(1)\n\n.. versionadded:: 2.0\n\n- one\n- two')
  assert.deepEqual(b.map((x) => x.type), ['p', 'code', 'note', 'list'])
  assert.equal(b[0].text, 'Use it like this:')
  assert.equal(b[2].title, 'New in version 2.0')
  assert.deepEqual(b[3].items, ['one', 'two'])
  assert.deepEqual(inline('Use ``x`` or :class:`~pandas.DataFrame`, **not** *this*.'), [
    { t: 'text', v: 'Use ' }, { t: 'code', v: 'x' }, { t: 'text', v: ' or ' }, { t: 'code', v: 'DataFrame' },
    { t: 'text', v: ', ' }, { t: 'b', v: 'not' }, { t: 'text', v: ' ' }, { t: 'i', v: 'this' }, { t: 'text', v: '.' },
  ])
})

test('a >>> session becomes one card per statement (with its ... lines and output)', () => {
  const b = parseDocstring('>>> a = 1\n>>> def f():\n...     return a\n>>> f()\n1')
  assert.deepEqual(b.map((x) => x.text), ['>>> a = 1', '>>> def f():\n...     return a', '>>> f()\n1'])
})

test('Google sections whose items lost their indent ("""Args: on the first line, cleaned like inspect.cleandoc)', () => {
  const b = parseDocstring('Args:\na (int): number 1\nb (int): number 2\n    and more\nReturns:\nint: the sum')
  assert.deepEqual(titles(b), ['Args', 'Returns'])
  assert.deepEqual(b[0].items.map((p) => [p.name, p.kind, p.desc[0].text]), [['a', 'int', 'number 1'], ['b', 'int', 'number 2 and more']])
  assert.equal(b[1].items[0].kind, 'int')
})
