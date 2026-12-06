// Whole docstrings (VS Code style): your own defs' docstrings, JSDoc comments, and where a method's docs live.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fullPythonData } from './pythonData.testutil.mjs'
import { docstringAt, jsDefinition, pythonClassInit, pythonDefinition, pythonHover } from './hoverDocs.js'
import { keywordOptions, keywordTarget } from './pythonComplete.js'
import { pythonLookup } from './pythonDocs.js'

const data = fullPythonData()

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

test('big doc files are sharded: a hover fetches only the shard that has the name', async () => {
  const { readFileSync: read, readdirSync } = await import('node:fs')
  const { fnv1a, fullDoc, fullSignature, setDocsLoader } = await import('./pythonDocs.js')
  const dir = new URL('../../public/pydocs/', import.meta.url)
  const fetched = []
  setDocsLoader(async (f) => { fetched.push(f); try { return JSON.parse(read(new URL(`${f}.json`, dir), 'utf8')) } catch { return {} } })
  assert.equal(fnv1a('array'), 2321067302)                                       // same as scripts/shard_python_docs.py
  // every shard holds exactly the names that hash to it
  for (const f of readdirSync(dir).filter((n) => /~\d+\.json$/.test(n))) {
    const [, source, k] = f.match(/^(.*)~(\d+)\.json$/)
    const n = JSON.parse(read(new URL(`${source}.json`, dir), 'utf8')).__shards__
    for (const name of Object.keys(JSON.parse(read(new URL(f, dir), 'utf8')))) assert.equal(fnv1a(name) % n, Number(k), `${f}: ${name}`)
  }
  assert.match(await fullDoc('numpy', 'array'), /Create an array/)
  assert.ok(fetched.includes('numpy') && fetched.filter((f) => f.startsWith('numpy~')).length === 1)
  assert.match(await fullDoc('scipy.stats', 'ttest_ind'), /T-test/i)
  assert.match(await fullDoc('pandas.DataFrame', 'merge'), /Merge DataFrame/)
  assert.ok((await fullSignature('pandas.DataFrame', 'merge')).length > 72)        // long signatures stay in the index
  assert.match(await fullDoc('math', 'sqrt') ?? 'whole in its first line', /./)    // small files are unchanged
})

// ---------------------------------------------------------------- calling your own class
const TASKS = `from datetime import date, datetime
from enum import Enum
from pydantic import BaseModel, Field, field_validator

class Priority(str, Enum):
    low = "low"

class TaskCreate(BaseModel):
    title: str = Field(min_length=3, max_length=100)
    description: str | None = Field(default=None, max_length=500)
    priority: Priority = Field(default=Priority.low)
    due_date: date | None
    tags: list[str] = Field(max_length=5)

    @field_validator("title")
    @classmethod
    def title_no_space(cls, v: str) -> str:
        v = v.strip()
        return v

class Task(TaskCreate):
    id: int
    completed: bool = Field(default=False)
    created_at: datetime

class TaskUpdate(BaseModel):
    """Only the fields to change."""
    title: str | None = Field(default=None, min_length=3, max_length=100)
    tags: list[str] = Field(max_length=5, default=[])
    completed: bool | None = Field(default=None)
`

test('a pydantic model takes its fields by keyword — its parents\' first, with types and defaults', () => {
  assert.deepEqual(pythonClassInit(TASKS, 'Task'), {
    sig: '(*, title: str, description: str | None = None, priority: Priority = Priority.low, due_date: date | None, tags: list[str], id: int, completed: bool = False, created_at: datetime)',
    method: false, kind: 'pydantic model', doc: '',
  })
  assert.equal(pythonClassInit(TASKS, 'TaskUpdate').sig, '(*, title: str | None = None, tags: list[str] = [], completed: bool | None = None)')
  assert.equal(pythonClassInit(TASKS, 'Priority'), null)                       // an enum isn't called with fields
  // hover: what calling it takes, and its docstring — or what it is when it has none
  const at = (code, word) => code.lastIndexOf(word) + 1
  const code = `${TASKS}\nt = Task(`
  const card = pythonHover(code, at(code, 'Task('), data)
  assert.equal(card.code, `class Task${pythonClassInit(TASKS, 'Task').sig}`)
  assert.equal(card.doc, 'A pydantic model — inherits from TaskCreate.')
  const upd = `${TASKS}\nTaskUpdate(`
  assert.equal(pythonHover(upd, at(upd, 'TaskUpdate('), data).doc, 'Only the fields to change.')
  // keyword suggestions: each field with its type and default
  const opts = keywordOptions(keywordTarget(code + 'ti', code.length + 2, data))
  assert.deepEqual(opts.slice(0, 3).map((o) => [o.label, o.detail]), [['title=', 'str'], ['description=', 'str | None = None'], ['priority=', 'Priority = Priority.low']])
  assert.equal(opts.length, 8)
})

test('dataclasses, SQLModel, aliases, docstrings, several lines, __init__, and a model from another file', () => {
  const dc = `from dataclasses import dataclass, field

@dataclass
class Point:
    """A point.

    x: not a field — this is the docstring
    """
    x: float
    y: float = 0.0
    tags: list[str] = field(default_factory=list)
    cache: dict = field(init=False, default_factory=dict)
    _hidden: int = 0

@dataclass(kw_only=True)
class Point3(Point):
    z: float = field(
        default=1.0,
        metadata={"unit": "m"},
    )
`
  assert.deepEqual(pythonClassInit(dc, 'Point'), { sig: '(x: float, y: float = 0.0, tags: list[str] = list())', method: false, kind: 'dataclass', doc: 'A point.\n\nx: not a field — this is the docstring' })
  assert.equal(pythonClassInit(dc, 'Point3').sig, '(*, x: float, y: float = 0.0, tags: list[str] = list(), z: float = 1.0)')
  const sql = 'from sqlmodel import SQLModel, Field\n\nclass Hero(SQLModel, table=True):\n    id: int | None = Field(default=None, primary_key=True)\n    name: str = Field(index=True)\n    secret: str = Field(alias="secretName")\n    model_config = {"x": 1}\n'
  assert.deepEqual(pythonClassInit(sql, 'Hero'), { sig: '(*, id: int | None = None, name: str, secretName: str)', method: false, kind: 'SQLModel model', doc: '' })
  const own = 'class Person:\n    """Someone."""\n    name: str\n\n    def __init__(self, name: str, age: int = 0):\n        self.name = name\n\nclass Child(Person):\n    pass\n'
  assert.deepEqual(pythonClassInit(own, 'Person'), { sig: '(self, name: str, age: int = 0)', method: true, kind: null, doc: 'Someone.' })
  assert.equal(pythonClassInit(own, 'Child').sig, '(self, name: str, age: int = 0)')       // a parent's __init__
  assert.equal(pythonHover(own + 'Person(', own.length + 2, data).code, 'class Person(name: str, age: int = 0)')
  assert.equal(pythonClassInit('class Plain:\n    x = 1\n', 'Plain'), null)
  // a model in another file of the project (from app.schemas import Task)
  const files = [{ name: 'app/schemas.py', content: TASKS }]
  const main = 'from app.schemas import Task\n\nTask('
  const card = pythonHover(main, main.lastIndexOf('Task(') + 1, data, files)
  assert.equal(card.code, `class Task${pythonClassInit(TASKS, 'Task').sig}`)
  assert.equal(card.where, 'app/schemas.py')
  assert.equal(pythonClassInit(main, 'Task', files).sig, pythonClassInit(TASKS, 'Task').sig)
})
