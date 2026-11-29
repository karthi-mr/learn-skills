// Python editor suggestions:  node --test src/lib/pythonComplete.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { analyse, contextAt, suggest } from './pythonComplete.js'

const data = JSON.parse(readFileSync(new URL('./pythonCompletions.json', import.meta.url), 'utf8'))
const labels = (before, code = before) => (suggest(before, code, data)?.options || []).map((o) => o.label)

test('the data comes from the sandbox Python and covers the libraries the courses use', () => {
  assert.match(data.python, /^3\.12/)
  for (const m of ['math', 'random', 'datetime', 'collections', 'json', 're', 'os.path', 'numpy', 'pandas', 'matplotlib.pyplot', 'seaborn']) assert.ok(data.modules[m], m)
  for (const c of ['str', 'list', 'dict', 'pandas.DataFrame', 'pandas.Series', 'numpy.ndarray', 'matplotlib.axes.Axes']) assert.ok(data.classes[c], c)
})

test('what the cursor is asking for', () => {
  assert.deepEqual(contextAt('import ma'), { kind: 'module', prefix: 'ma' })
  assert.deepEqual(contextAt('import os, ra'), { kind: 'module', prefix: 'ra' })
  assert.deepEqual(contextAt('from collections import Count'), { kind: 'from', module: 'collections', prefix: 'Count' })
  assert.deepEqual(contextAt('from collections import Counter, de'), { kind: 'from', module: 'collections', prefix: 'de' })
  assert.deepEqual(contextAt('x = np.random.ra'), { kind: 'attr', base: 'np.random', prefix: 'ra' })
  assert.deepEqual(contextAt('df["price"].me'), { kind: 'subscript', base: 'df', prefix: 'me' })
  assert.equal(contextAt('print(1 + 2'), null)
})

test('modules after import / from', () => {
  assert.ok(labels('import ma').includes('math'))
  assert.ok(labels('import matplotlib.py').includes('matplotlib.pyplot'))
  assert.ok(labels('from datetime import ').includes('timedelta'))
})

test('module members follow aliases and from-imports', () => {
  assert.ok(labels('math.', 'import math\nmath.').includes('sqrt'))
  const np = 'import numpy as np\nnp.'
  assert.ok(labels('np.', np).includes('linspace'))
  assert.ok(labels('np.random.', 'import numpy as np\nnp.random.').includes('default_rng'))
  assert.ok(labels('plt.', 'import matplotlib.pyplot as plt\nplt.').includes('subplots'))
  assert.ok(labels('Path.', 'from pathlib import Path\nPath.').includes('home'))
  assert.deepEqual(labels('mystery.', 'mystery.'), [])                                  // unknown name: nothing
  const sqrt = suggest('math.', 'import math\nmath.', data).options.find((o) => o.label === 'sqrt')
  assert.equal(sqrt.type, 'function')
  assert.equal(sqrt.detail, '(x, /)')
})

test('variables of common types', () => {
  const code = [
    'import pandas as pd', 'import matplotlib.pyplot as plt', 'from collections import Counter',
    'df = pd.read_csv("data/sales.csv")', 'top = df.groupby("city")', 'name = "Asha"', 'nums = [3, 1, 2]',
    'counts = Counter("hello")', 'fig, ax = plt.subplots()', 'small = df.head(3)',
  ].join('\n')
  assert.ok(labels('df.', code + '\ndf.').includes('groupby'))
  assert.ok(labels('top.', code + '\ntop.').includes('agg'))
  assert.ok(labels('name.', code + '\nname.').includes('upper'))
  assert.ok(labels('nums.', code + '\nnums.').includes('append'))
  assert.ok(labels('counts.', code + '\ncounts.').includes('most_common'))
  assert.ok(labels('ax.', code + '\nax.').includes('set_title'))
  assert.ok(labels('small.', code + '\nsmall.').includes('iloc'))
  assert.ok(labels('df["city"].', code + '\ndf["city"].').includes('value_counts'))
  assert.ok(labels('"a,b".', '"a,b".').includes('split'))
  assert.deepEqual(analyse(code).types.ax, 'matplotlib.axes.Axes')
})

test('type annotations, typed parameters and with … as', () => {
  const code = [
    'import pandas as pd', 'from typing import Optional, List',
    'n: str', 'count: int = 0', 'items: list[int] = get_items()', 'maybe: Optional[str] = None', 'alt: str | None = None',
    'names: List[str] = []', 'frame: pd.DataFrame', 'flag: bool = True', 'data: dict[str, int] = {}',
    'def greet(person: str, tags: set[str], *args: int, ratio: float = 0.5) -> str:',
    '    return person',
    'with open("notes.txt") as fh:',
    '    pass',
    'else_like = 1',
  ].join('\n')
  const has = (v, member) => labels(`${v}.`, `${code}\n${v}.`).includes(member)
  assert.ok(has('n', 'upper') && has('n', 'split'), 'n: str → str methods')
  assert.ok(has('count', 'bit_length'), 'count: int')
  assert.ok(has('items', 'append'), 'list[int] beats the unknown get_items()')
  assert.ok(has('maybe', 'strip') && has('alt', 'strip'), 'Optional[str] and str | None → str')
  assert.ok(has('names', 'extend'), 'typing.List')
  assert.ok(has('frame', 'groupby'), 'pd.DataFrame annotation')
  assert.ok(has('flag', 'bit_length'), 'bool has int methods')
  assert.ok(has('data', 'items'), 'dict[str, int]')
  assert.ok(has('person', 'lower') && has('tags', 'add') && has('ratio', 'is_integer'), 'typed parameters')
  assert.ok(has('fh', 'readline'), 'with open(...) as fh')
  const types = analyse(code).types
  assert.equal(types.self, undefined)
  assert.equal(types.else_like, 'int')
})

test('built-in type names on their own: dict. str. list. int. bool. tuple.', () => {
  for (const [name, member] of [['dict', 'fromkeys'], ['str', 'join'], ['list', 'append'], ['int', 'bit_length'], ['bool', 'bit_length'], ['tuple', 'count'], ['set', 'union'], ['frozenset', 'union'], ['bytes', 'decode']]) {
    assert.ok(labels(`${name}.`).includes(member), `${name}. → ${member}`)
  }
  assert.ok(labels('x = dict.').includes('fromkeys'), 'inside an expression')
  assert.deepEqual(labels('foo.'), [], 'unknown names stay quiet')
})

test('tuples and byte strings', () => {
  assert.ok(labels('t.', 't = (1, 2)\nt.').includes('index'))
  assert.ok(labels('t.', 't = ()\nt.').includes('count'))
  assert.deepEqual(labels('p.', 'p = (1 + 2)\np.'), [], '(1 + 2) is not a tuple')
  assert.ok(labels('b.', 'b = b"raw"\nb.').includes('decode'))
  assert.ok(!labels('s.', 's = "text"\ns.').includes('decode'))
})

test('classes defined in the code: instances, typed parameters, self. and inheritance', () => {
  const cls = 'class Animal:\n    kind = "x"\n    def __init__(self, name: str):\n        self.name = name\n        self.legs: int = 4\n    def speak(self):\n        return ""\n    @property\n    def label(self):\n        return self.name\n\nclass Dog(Animal):\n    def fetch(self):\n        pass\n'
  const at = (code) => (suggest(code.split('\n').pop(), code, data, code)?.options || []).map((o) => o.label)
  assert.deepEqual(at(`${cls}a = Animal("x")\na.`), ['kind', 'name', 'legs', 'speak', 'label'])
  assert.deepEqual(at(`${cls}d = Dog("rex")\nd.`), ['fetch', 'kind', 'name', 'legs', 'speak', 'label'])
  assert.deepEqual(at(`${cls}def f(pet: Dog):\n    pet.`)[0], 'fetch')
  assert.ok(at(`${cls}p: Animal = make()\np.`).includes('speak'))
  assert.deepEqual(at('class Animal:\n    def __init__(self):\n        self.name = 1\n    def speak(self):\n        self.'), ['name', 'speak'])
  assert.ok(!at(`${cls}a = Animal()\na.`).includes('__init__'), 'dunder methods stay hidden')
})
