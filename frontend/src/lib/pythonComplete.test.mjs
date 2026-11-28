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
