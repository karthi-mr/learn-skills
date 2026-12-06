// Python editor suggestions:  node --test src/lib/pythonComplete.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fullPythonData } from './pythonData.testutil.mjs'
import { analyse, contextAt, suggest } from './pythonComplete.js'

const data = fullPythonData()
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

// ---------------------------------------------------------------- FastAPI / pydantic / SQLAlchemy (the web-API projects)
import { keywordOptions, keywordParams, keywordTarget, libraryBases } from './pythonComplete.js'
const pydoc = (source) => JSON.parse(readFileSync(new URL(`../../public/pydocs/${source}.json`, import.meta.url), 'utf8'))
/** What the editor offers at the end of `code`: the keyword arguments of the call the cursor is in. */
const kwargs = (code) => {
  const t = keywordTarget(code, code.length, data)
  if (!t) return []
  const sig = t.sig?.includes('…') ? pydoc(t.source).__sigs__?.[t.name] || t.sig : t.sig
  return keywordOptions(t, sig).map((o) => o.label)
}
const API = `from datetime import date, datetime
from enum import Enum
from typing import Annotated

from fastapi import FastAPI, HTTPException, Path, Query, Request, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator

app = FastAPI(title="Task Manager API")

class Priority(str, Enum):
    low = "low"
    high = "high"

class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=100)
    priority: Priority = Priority.low
    due: date | None = None
`

test('the FastAPI, pydantic, SQLAlchemy and testing libraries are in the data', () => {
  for (const m of ['fastapi', 'fastapi.responses', 'fastapi.security', 'fastapi.testclient', 'pydantic', 'pydantic_settings', 'sqlalchemy', 'sqlalchemy.orm', 'httpx', 'pytest', 'jwt', 'bcrypt', 'redis', 'yaml']) assert.ok(data.modules[m], m)
  for (const c of ['fastapi.FastAPI', 'fastapi.APIRouter', 'fastapi.Request', 'fastapi.testclient.TestClient', 'httpx.Response', 'pydantic.BaseModel', 'sqlalchemy.orm.Session']) assert.ok(data.classes[c], c)
  assert.ok(labels('from fastapi import ').includes('Depends'))
  assert.ok(labels('from pydantic import Fi').includes('Field'))
  assert.ok(labels('from fastapi.responses import ').includes('JSONResponse'))
  assert.ok(labels('status.', `${API}status.`).includes('HTTP_404_NOT_FOUND'))
  // pydantic's docstrings open with a docs banner: the one-line description skips it
  assert.equal(data.modules.pydantic.members.find((m) => m[0] === 'Field')[3], 'Create a field for objects that can be configured.')
})

test('keyword arguments inside a call: Field(, Query(, app.get(, HTTPException(', () => {
  const field = kwargs(`${API}    done: bool = Field(`)
  for (const k of ['default=', 'min_length=', 'max_length=', 'description=', 'gt=', 'ge=', 'pattern=', 'examples=']) assert.ok(field.includes(k), k)
  assert.ok(!kwargs(`${API}    x: int = Field(ge=0, `).includes('ge='))                        // given already: not again
  assert.deepEqual(kwargs(`${API}    x: int = Field(ge=`), [])                                    // typing the value: nothing
  assert.ok(kwargs(`${API}def f(limit: int = Query(`).includes('le='))
  assert.ok(kwargs(`${API}@app.get("/tasks", `).includes('response_model='))
  assert.ok(kwargs(`${API}@app.post("/tasks", status_code=201, `).includes('summary='))
  assert.ok(kwargs(`${API}raise HTTPException(`).includes('detail='))
  assert.ok(kwargs(`${API}app = FastAPI(`).includes('title='))
  // your own model: its fields; an enum: not by keyword; your own function: its parameters
  assert.deepEqual(kwargs(`${API}t = TaskCreate(`), ['title=', 'priority=', 'due='])
  assert.deepEqual(kwargs(`${API}p = Priority(`), [])
  assert.deepEqual(kwargs(`${API}def make(name, size: int = 3, *args, **opts):\n    pass\nmake(`), ['name=', 'size='])
  assert.deepEqual(keywordParams('(x, /, y, *, z=1, **kw)').map((p) => p.name), ['y', 'z'])
})

test('pydantic models, FastAPI objects, sessions and test clients get their methods', () => {
  assert.deepEqual(libraryBases(`${API}class Base(BaseModel):\n    pass\nclass Task(Base):\n    id: int\n`, analyse(API).names).Task, ['pydantic.BaseModel'])
  const t = labels('t.', `${API}t = TaskCreate(title="x")\nt.`)
  for (const k of ['title', 'priority', 'model_dump', 'model_copy']) assert.ok(t.includes(k), k)     // its fields, then BaseModel's
  assert.ok(labels('TaskCreate.', `${API}TaskCreate.`).includes('model_validate'))
  assert.ok(labels('self.', `${API}    @field_validator("title")\n    def check(cls, v):\n        self.`).includes('model_dump'))
  assert.ok(labels('app.', `${API}app.`).includes('include_router'))
  assert.ok(labels('request.', `${API}def h(request: Request):\n    request.`).includes('headers'))
  const db = 'from typing import Annotated\nfrom fastapi import Depends\nfrom sqlalchemy.orm import Session\ndef h(db: Annotated[Session, Depends(get_db)]):\n    db.'
  assert.ok(labels('db.', db).includes('commit'))
  const client = 'from fastapi.testclient import TestClient\nclient = TestClient(app)\nr = client.get("/")\nr.'
  assert.ok(labels('r.', client).includes('status_code') && labels('r.', client).includes('json'))
  assert.ok(labels('monkeypatch.', 'def test_x(monkeypatch):\n    monkeypatch.').includes('setattr'))
})


test('the data is split: a small core, and a package file fetched when code imports it', async () => {
  const { readPackage } = await import('./pythonData.testutil.mjs')
  const { loadPackages, packagesFor, setPackageLoader } = await import('./pythonComplete.js')
  const core = JSON.parse(readFileSync(new URL('./pythonCompletions.json', import.meta.url), 'utf8'))
  assert.ok(core.modules.numpy && core.modules.numpy.members.length === 0)          // named (import suggestions)…
  assert.ok(core.modules.builtins.members.length > 100 && core.classes.str)         // …built-ins whole
  assert.ok(core.packages.includes('pandas') && core.packages.includes('fastapi'))
  const pk = (code) => packagesFor(code, core.packages).sort()
  assert.deepEqual(pk('import math'), ['io', 'math'])                                // io: open() returns a text file
  assert.deepEqual(pk('import numpy as np, os\nfrom pandas import DataFrame'), ['io', 'numpy', 'os', 'pandas'])
  assert.ok(pk('from fastapi.testclient import TestClient').includes('httpx'))      // client.get() → httpx.Response
  assert.ok(pk('from fastapi import ').includes('fastapi'))                          // half-typed import line
  assert.ok(pk('df = pd.read_csv("x.csv")').includes('pandas'))                     // a notebook cell: the usual alias
  assert.ok(pk('def test_x(monkeypatch):\n    pass').includes('pytest'))
  assert.ok(!pk('x = 1').includes('pandas'))
  const asked = []
  setPackageLoader(async (name) => { asked.push(name); return readPackage(name) }, core)
  const data = await loadPackages(['math', 'math', 'nosuchpackage'])
  assert.ok(data.modules.math.members.some((m) => m[0] === 'sqrt'))
  await loadPackages(['math'])
  assert.deepEqual(asked.filter((n) => n === 'math'), ['math'])                      // fetched once
})

test('a parameter typed with your model inside Annotated[…] / Optional[…] / | None gets its fields', async () => {
  const { pythonLookup } = await import('./pythonDocs.js')
  const models = `from typing import Annotated, Optional
from fastapi import Depends, FastAPI, Query
from pydantic import BaseModel, Field

app = FastAPI()

class Base(BaseModel):
    limit: int = Field(default=20, le=100, ge=1)
    """How many to return."""

class FilterParams(Base):
    completed: bool | None = Field(default=None)
`
  const fields = (code) => labels('    filter.', code).slice(0, 2).sort().reverse()          // its two fields come first
  // a def header over several lines, as FastAPI code usually has it
  const multi = `${models}\n@app.get("/tasks")\ndef fetch_all_tasks(\n    filter: Annotated[FilterParams, Query()],\n    page: int = 1,\n):\n    filter.`
  assert.deepEqual(fields(multi), ['limit', 'completed'])                          // its own field and the parent's
  // the list order: your fields first, BaseModel's model_* next, pydantic's deprecated v1 methods (dict, json…) last
  const boost = Object.fromEntries(suggest('    filter.', multi, data).options.map((o) => [o.label, o.boost || 0]))
  assert.deepEqual([boost.limit, boost.completed, boost.model_dump, boost.dict, boost.json, boost.construct], [1, 1, 0, -1, -1, -1])
  for (const ann of ['Annotated[FilterParams, Depends()]', 'Optional[FilterParams]', 'FilterParams | None = None', "'FilterParams'"]) {
    assert.deepEqual(fields(`${models}\ndef f(filter: ${ann}):\n    filter.`), ['limit', 'completed'], ann)
  }
  assert.deepEqual(fields(`${models}\nfilter: Annotated[FilterParams, Query()] = None\nfilter.`.replace(/\n {4}filter\.$/, '')), ['limit', 'completed'])
  // hover on a field: its declaration and the docstring below it; inherited ones say where they come from
  const code = multi.replace(/filter\.$/, 'filter.limit')
  const card = pythonLookup(code, code.length - 2, data, [])
  assert.deepEqual([card.code, card.doc, card.where], ['limit: int = Field(default=20, le=100, ge=1)', 'How many to return.', 'FilterParams (from Base)'])
})

test('your models from another file (from schemas import FilterParams) get their fields too', async () => {
  const { withImportedClasses } = await import('./pythonComplete.js')
  const files = [
    { name: 'main.py', content: '' },
    { name: 'app/schemas.py', content: `from pydantic import BaseModel, Field


class Base(BaseModel):
    limit: int = Field(default=20, le=100, ge=1)


class FilterParams(Base):
    completed: bool | None = None

    def is_done(self):
        return self.completed
` },
  ]
  const main = (imp) => `from typing import Annotated
from fastapi import FastAPI, Query
${imp}

app = FastAPI()

@app.get("/tasks")
def fetch_all_tasks(
    filter: Annotated[FilterParams, Query()],
):
    filter.`
  for (const imp of ['from schemas import FilterParams', 'from app.schemas import FilterParams', 'from .schemas import (FilterParams)']) {
    const code = main(imp)
    const full = withImportedClasses(code, files, 'main.py')
    const got = labels('    filter.', full)
    for (const n of ['completed', 'limit', 'is_done', 'model_dump']) assert.ok(got.includes(n), `${imp}: ${n}`)
    assert.ok(full.startsWith(code))                                               // added after, never before the cursor
  }
  // an alias, and nothing added when nothing is imported from your files
  const aliased = withImportedClasses(main('from schemas import FilterParams as FP').replace('FilterParams, Query', 'FP, Query'), files, 'main.py')
  assert.ok(labels('    filter.', aliased).includes('completed'))
  assert.equal(withImportedClasses('import os\nos.', files, 'main.py'), 'import os\nos.')
  // FilterParams( → its fields as keyword arguments
  const call = `${main('from schemas import FilterParams').replace(/\n {4}filter\.$/, '\n    return FilterParams(')}`
  const t = keywordTarget(withImportedClasses(call, files, 'main.py'), call.length, data)
  assert.deepEqual(keywordOptions(t, t.sig).map((o) => o.label).sort(), ['completed=', 'limit='])
})

test("a notebook cell knows the models the other cells define (the kernel doesn't know a parameter's type)", async () => {
  const { withImportedClasses } = await import('./pythonComplete.js')
  const cells = ['from pydantic import BaseModel\n\nclass FilterParams(BaseModel):\n    completed: bool = False\n    limit: int = 20\n', 'x = 1']
  const code = 'from typing import Annotated\nfrom fastapi import Query\n\ndef f(filter: Annotated[FilterParams, Query()]):\n    filter.'
  const full = withImportedClasses(code, [], null, cells)
  assert.ok(full.startsWith(code))
  assert.deepEqual(labels('    filter.', full).slice(0, 2).sort(), ['completed', 'limit'])
  // a class this cell defines itself wins over another cell's
  assert.equal(withImportedClasses('class FilterParams:\n    pass\n', [], null, cells), 'class FilterParams:\n    pass\n')
})

test('relative imports: from .x / ..x resolve from the current file, not by name alone', async () => {
  const { absolutePythonModule, withImportedClasses } = await import('./pythonComplete.js')
  assert.equal(absolutePythonModule('.schemas', 'app/routers/items.py'), 'app.routers.schemas')
  assert.equal(absolutePythonModule('..models', 'app/routers/items.py'), 'app.models')
  assert.equal(absolutePythonModule('.', 'app/main.py'), 'app')
  assert.equal(absolutePythonModule('.x', 'main.py'), null)              // the top folder isn't a package
  assert.equal(absolutePythonModule('..x', 'app/main.py'), null)
  assert.equal(absolutePythonModule('os.path', 'main.py'), 'os.path')
  const files = [
    { name: 'schemas.py', content: 'class Task:\n    top: int\n' },
    { name: 'app/schemas.py', content: 'class Task:\n    inner: int\n' },
    { name: 'app/routers/items.py', content: '' },
  ]
  assert.match(withImportedClasses('from .schemas import Task\n', files, 'app/main.py'), /inner: int/)
  assert.match(withImportedClasses('from ..schemas import Task\n', files, 'app/routers/items.py'), /inner: int/)
  assert.match(withImportedClasses('from schemas import Task\n', files, 'app/main.py'), /top: int/)
})
