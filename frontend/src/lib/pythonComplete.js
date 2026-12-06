// Python suggestions for the code editors: module names after `import` / `from`, a module's members after `math.`,
// `np.`, `pd.` (following `import numpy as np` and `from x import y`), and methods of common objects — `df.` after
// `df = pd.read_csv(...)`, `s.` for strings, `ax.` after `fig, ax = plt.subplots()`, `df["col"].` for a Series…
// The data (scripts/make_python_completions.py) comes from the sandbox's own Python, so it matches what runs.
// Inside a call it suggests the keyword arguments: `Field(min_l` → min_length=, `app.get("/", resp` → response_model=,
// `TaskCreate(ti` → title= (your own pydantic model / dataclass fields).
// Pure functions of (code before the cursor, data) → testable in Node; the CodeMirror adapter is at the bottom.
import { APP_VERSION } from '../version.js'
import { callAt } from './signatureHelp.js'
import { pythonModuleOf } from './autoImport.js'
import { plainAnnotation, pythonClassInit, pythonDefinition, pythonMember } from './hoverDocs.js'

const KIND = { f: 'function', c: 'class', m: 'namespace', v: 'constant', p: 'property' }
// pydantic v1 names BaseModel keeps for old code (model_dump, model_validate… replace them): listed after the rest
const PYDANTIC_V1 = new Set(['construct', 'copy', 'dict', 'from_orm', 'json', 'parse_file', 'parse_obj', 'parse_raw', 'schema', 'schema_json', 'update_forward_refs', 'validate'])

// What a call returns, for guessing variables' types: qualified function → class name in data.classes
const RETURNS = {
  'pandas.read_csv': 'pandas.DataFrame', 'pandas.read_excel': 'pandas.DataFrame', 'pandas.read_json': 'pandas.DataFrame',
  'pandas.read_parquet': 'pandas.DataFrame', 'pandas.read_sql': 'pandas.DataFrame', 'pandas.DataFrame': 'pandas.DataFrame',
  'pandas.concat': 'pandas.DataFrame', 'pandas.merge': 'pandas.DataFrame', 'pandas.pivot_table': 'pandas.DataFrame',
  'pandas.Series': 'pandas.Series', 'pandas.to_datetime': 'pandas.Series', 'pandas.Timestamp': 'pandas.Timestamp',
  'numpy.array': 'numpy.ndarray', 'numpy.arange': 'numpy.ndarray', 'numpy.zeros': 'numpy.ndarray', 'numpy.ones': 'numpy.ndarray',
  'numpy.linspace': 'numpy.ndarray', 'numpy.full': 'numpy.ndarray', 'numpy.eye': 'numpy.ndarray', 'numpy.empty': 'numpy.ndarray',
  'numpy.random.rand': 'numpy.ndarray', 'numpy.random.randn': 'numpy.ndarray', 'numpy.random.randint': 'numpy.ndarray',
  'numpy.random.default_rng': 'numpy.random.Generator', 'numpy.asarray': 'numpy.ndarray',
  'datetime.datetime': 'datetime.datetime', 'datetime.datetime.now': 'datetime.datetime', 'datetime.datetime.strptime': 'datetime.datetime',
  'datetime.datetime.fromisoformat': 'datetime.datetime', 'datetime.date': 'datetime.date', 'datetime.date.today': 'datetime.date',
  'datetime.timedelta': 'datetime.timedelta', 'pathlib.Path': 'pathlib.Path', 'pathlib.Path.cwd': 'pathlib.Path', 'pathlib.Path.home': 'pathlib.Path',
  'collections.Counter': 'collections.Counter', 'collections.defaultdict': 'collections.defaultdict', 'collections.deque': 'collections.deque',
  'collections.OrderedDict': 'collections.OrderedDict', 're.match': 're.Match', 're.search': 're.Match', 're.fullmatch': 're.Match',
  're.compile': 're.Pattern', 'requests.get': 'requests.Response', 'requests.post': 'requests.Response',
  'decimal.Decimal': 'decimal.Decimal', 'fractions.Fraction': 'fractions.Fraction', 'open': 'io.TextIOWrapper',
  'str': 'str', 'list': 'list', 'dict': 'dict', 'set': 'set', 'tuple': 'tuple', 'int': 'int', 'float': 'float',
  'sorted': 'list', 'input': 'str', 'bool': 'int', 'bytes': 'bytes', 'frozenset': 'set', 'enumerate': null, 'reversed': null,
  // FastAPI, pydantic, SQLAlchemy, httpx, redis — the web-API projects
  'fastapi.FastAPI': 'fastapi.FastAPI', 'fastapi.APIRouter': 'fastapi.APIRouter', 'fastapi.BackgroundTasks': 'fastapi.BackgroundTasks',
  'fastapi.Response': 'fastapi.Response', 'fastapi.HTTPException': 'fastapi.HTTPException',
  'fastapi.testclient.TestClient': 'fastapi.testclient.TestClient', 'starlette.testclient.TestClient': 'fastapi.testclient.TestClient',
  'httpx.Client': 'httpx.Client', 'httpx.get': 'httpx.Response', 'httpx.post': 'httpx.Response',
  'sqlalchemy.create_engine': 'sqlalchemy.engine.Engine', 'sqlalchemy.orm.Session': 'sqlalchemy.orm.Session',
  'sqlalchemy.select': 'sqlalchemy.sql.Select', 'sqlalchemy.Select': 'sqlalchemy.sql.Select',
  'redis.Redis': 'redis.Redis', 'redis.from_url': 'redis.Redis', 'redis.Redis.from_url': 'redis.Redis',
  'concurrent.futures.ThreadPoolExecutor': 'concurrent.futures.ThreadPoolExecutor',
}
// methods whose result has a known type (a few common chains)
const METHOD_RETURNS = {
  'pandas.DataFrame': { head: 'pandas.DataFrame', tail: 'pandas.DataFrame', copy: 'pandas.DataFrame', dropna: 'pandas.DataFrame', fillna: 'pandas.DataFrame',
    sort_values: 'pandas.DataFrame', query: 'pandas.DataFrame', assign: 'pandas.DataFrame', merge: 'pandas.DataFrame', groupby: 'pandas.core.groupby.DataFrameGroupBy',
    describe: 'pandas.DataFrame', reset_index: 'pandas.DataFrame', set_index: 'pandas.DataFrame', drop: 'pandas.DataFrame', rename: 'pandas.DataFrame',
    pivot_table: 'pandas.DataFrame', sample: 'pandas.DataFrame', drop_duplicates: 'pandas.DataFrame', to_numpy: 'numpy.ndarray' },
  'pandas.Series': { head: 'pandas.Series', sort_values: 'pandas.Series', value_counts: 'pandas.Series', unique: 'numpy.ndarray', to_numpy: 'numpy.ndarray',
    dropna: 'pandas.Series', fillna: 'pandas.Series', apply: 'pandas.Series', map: 'pandas.Series', astype: 'pandas.Series' },
  str: { upper: 'str', lower: 'str', strip: 'str', title: 'str', replace: 'str', split: 'list', join: 'str', format: 'str' },
  'fastapi.testclient.TestClient': Object.fromEntries(['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'request'].map((m) => [m, 'httpx.Response'])),
  'httpx.Client': Object.fromEntries(['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'request'].map((m) => [m, 'httpx.Response'])),
  'sqlalchemy.sql.Select': Object.fromEntries(['where', 'filter', 'filter_by', 'order_by', 'limit', 'offset', 'join', 'outerjoin', 'group_by', 'having', 'distinct'].map((m) => [m, 'sqlalchemy.sql.Select'])),
  'sqlalchemy.orm.Session': { execute: 'sqlalchemy.engine.Result' },
  'sqlalchemy.engine.Engine': { connect: null },
  'concurrent.futures.ThreadPoolExecutor': { submit: 'concurrent.futures.Future' },
}
// pytest fixtures a test takes by name (no annotation needed)
const FIXTURES = { monkeypatch: 'pytest.MonkeyPatch' }

// Built-in type names typed on their own (`dict.`, `str.`) → class in data.classes (bool has int's methods)
const BUILTIN_CLASSES = { str: 'str', int: 'int', bool: 'int', float: 'float', bytes: 'bytes', bytearray: 'bytes', list: 'list', dict: 'dict',
  set: 'set', frozenset: 'set', tuple: 'tuple' }

// Type annotations → class name in data.classes (typing aliases and builtins; bool has int's methods)
const ANNOTATIONS = {
  str: 'str', int: 'int', float: 'float', bool: 'int', complex: 'float', bytes: 'bytes', bytearray: 'bytes',
  list: 'list', dict: 'dict', set: 'set', frozenset: 'set', tuple: 'tuple',
  List: 'list', Sequence: 'list', MutableSequence: 'list', Dict: 'dict', Mapping: 'dict', MutableMapping: 'dict',
  Set: 'set', FrozenSet: 'set', AbstractSet: 'set', Tuple: 'tuple', Text: 'str', AnyStr: 'str',
  DefaultDict: 'collections.defaultdict', Deque: 'collections.deque', Counter: 'collections.Counter', OrderedDict: 'collections.OrderedDict',
}
const NOT_NAMES = new Set(['else', 'try', 'finally', 'lambda', 'case', 'match', 'except', 'class', 'def', 'if', 'elif', 'while', 'for', 'with', 'return'])

/** `str`, `list[int]`, `Optional[str]`, `str | None`, `"Path"`, `pd.DataFrame` → class name (or null) */
export function typeOfAnnotation(annotation, names = {}) {
  let a = annotation.trim().replace(/^["']|["']$/g, '')
  let m = a.match(/^(?:typing\.)?Annotated\[(.+)\]$/s)          // Annotated[Session, Depends(get_db)] → Session
  if (m) a = splitTop(m[1])[0] || a
  m = a.match(/^(?:typing\.)?Optional\[(.+)\]$/)
  if (m) a = m[1].trim()
  if ((m = a.match(/^(?:typing\.)?Union\[(.+)\]$/))) a = splitTop(m[1]).find((x) => x !== 'None') || a
  if (splitTop(a, '|').length > 1) a = splitTop(a, '|').find((x) => x !== 'None') || a
  const head = a.replace(/\[.*$/s, '').trim()
  const bare = head.replace(/^typing\./, '').replace(/^collections\.abc\./, '')
  if (ANNOTATIONS[bare]) return ANNOTATIONS[bare]
  return qualify(head, names) || (/^[A-Za-z_][\w.]*$/.test(head) && head.includes('.') ? head : null)
}

// split on a separator at bracket depth 0: "a, b[c, d]" → ["a", "b[c, d]"]
function splitTop(text, sep = ',') {
  const out = []
  let depth = 0
  let cur = ''
  for (const ch of text) {
    if ('([{'.includes(ch)) depth++
    else if (')]}'.includes(ch)) depth--
    if (ch === sep && depth === 0) { out.push(cur.trim()); cur = '' } else cur += ch
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

// ------------------------------------------------------------------------------------------ the code
/** Classes defined in the code → { Name: { members: [{label, type}], bases: [...] } } (methods, self.x attributes and
 * class-level fields; a base class defined in the code adds its members too). A class still being typed counts. */
export function userClasses(code) {
  const lines = code.split('\n')
  const classes = {}
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(\s*)class\s+([A-Za-z_]\w*)\s*(?:\(([^)]*)\))?\s*:/)
    if (!m) continue
    const indent = m[1].length
    const members = new Map()
    const add = (name, kind) => { if (!members.has(name) && !/^__.*__$/.test(name)) members.set(name, kind) }
    let bodyIndent = null
    let decorator = ''
    for (let j = i + 1; j < lines.length; j++) {
      const line = lines[j].replace(/#.*$/, '')
      if (!line.trim()) continue
      const ind = line.match(/^\s*/)[0].length
      if (ind <= indent) break
      bodyIndent ??= ind
      let k
      if (ind === bodyIndent) {
        if ((k = line.match(/^\s*@(\w+)/))) { decorator = k[1]; continue }
        if ((k = line.match(/^\s*(?:async\s+)?def\s+(\w+)/))) add(k[1], decorator === 'property' ? 'property' : 'method')
        else if ((k = line.match(/^\s*(\w+)\s*(?::[^=]+)?=(?!=)/)) || (k = line.match(/^\s*(\w+)\s*:\s*\S/))) add(k[1], 'property')
        decorator = ''
      }
      for (const a of line.matchAll(/\bself\.(\w+)\s*(?::[^=]+)?=(?!=)/g)) add(a[1], 'property')
    }
    classes[m[2]] = { members: [...members].map(([label, type]) => ({ label, type, detail: m[2] })), bases: (m[3] || '').split(',').map((b) => b.trim()).filter(Boolean) }
  }
  const all = (name, seen = new Set()) => {                      // own members first, then inherited ones
    const c = classes[name]
    if (!c || seen.has(name)) return []
    seen.add(name)
    const out = [...c.members]
    for (const b of c.bases) for (const x of all(b, seen)) if (!out.some((o) => o.label === x.label)) out.push(x)
    return out
  }
  return Object.fromEntries(Object.keys(classes).map((n) => [n, all(n)]))
}

// a def header written over several lines, joined into one ("def f(\n    a: int,\n    b: Task,\n):" → one line);
// its own lines stay too, so nothing that matched before stops matching
function logicalLines(lines) {
  const out = []
  const after = {}                                       // line index → the joined header, read after that line
  for (let i = 0; i < lines.length; i++) {
    out.push(lines[i])
    if (after[i]) out.push(after[i])
    if (!/^\s*(?:async\s+)?def\s+\w+\s*\(/.test(lines[i])) continue
    let text = lines[i].replace(/#.*$/, '')
    let depth = (text.match(/\(/g) || []).length - (text.match(/\)/g) || []).length
    let j = i
    while (depth > 0 && j + 1 < lines.length && j - i < 40) {
      j++
      const t = lines[j].replace(/#.*$/, '').trim()
      text += ' ' + t
      depth += (t.match(/\(/g) || []).length - (t.match(/\)/g) || []).length
    }
    if (j > i) after[j] = text.replace(/\(\s+/, '(').replace(/,\s*\)/, ')')
  }
  return out
}

export function analyse(code) {
  const own = userClasses(code)
  const userType = (text) => {                                  // Person(...) or a Person annotation → 'user:Person'
    const n = plainAnnotation(text || '').match(/^([A-Za-z_]\w*)\s*(\(|$)/)
    return n && own[n[1]] ? `user:${n[1]}` : null
  }
  const names = {}                        // local name → qualified module/class/function name
  const types = {}                        // variable → class name in data.classes
  const lines = code.split('\n')
  for (const raw of lines) {
    const line = raw.replace(/#.*$/, '')
    let m
    if ((m = line.match(/^\s*import\s+(.+)$/))) {
      for (const part of m[1].split(',')) {
        const p = part.trim().match(/^([\w.]+)(?:\s+as\s+(\w+))?$/)
        if (!p) continue
        if (p[2]) names[p[2]] = p[1]
        else names[p[1].split('.')[0]] = p[1].split('.')[0]
      }
    } else if ((m = line.match(/^\s*from\s+([\w.]+)\s+import\s+\(?(.+?)\)?\s*$/))) {
      for (const part of m[2].split(',')) {
        const p = part.trim().match(/^(\w+)(?:\s+as\s+(\w+))?$/)
        if (p && !own[p[2] || p[1]]) names[p[2] || p[1]] = `${m[1]}.${p[1]}`     // your class (this file or another one) wins
      }
    }
  }
  for (const raw of logicalLines(lines)) {
    const line = raw.replace(/#.*$/, '')
    let m
    if ((m = line.match(/^\s*(\w+)\s*,\s*(\w+)\s*=\s*(\w+)\.subplots\s*\(/)) && qualify(m[3], names) === 'matplotlib.pyplot') {
      types[m[1]] = 'matplotlib.figure.Figure'
      types[m[2]] = 'matplotlib.axes.Axes'
      continue
    }
    // def f(name: str, items: list[int] = None) -> …:  → each annotated parameter
    if ((m = line.match(/^\s*(?:async\s+)?def\s+\w+\s*\((.*)\)\s*(?:->.*)?:\s*$/))) {
      for (const param of splitTop(m[1])) {
        const p = param.match(/^\*{0,2}(\w+)\s*:\s*(.+?)(?:\s*=.*)?$/s)
        if (!p && FIXTURES[param.trim()]) { types[param.trim()] = FIXTURES[param.trim()]; continue }
        if (!p || p[1] === 'self' || p[1] === 'cls') continue
        const t = typeOfAnnotation(p[2], names) || userType(p[2])
        if (t) types[p[1]] = t
      }
      continue
    }
    // with open(path) as f:  /  with Path("x").open() as f:
    if ((m = line.match(/^\s*(?:async\s+)?with\s+(.+?)\s+as\s+(\w+)\s*:/))) {
      const t = typeOfExpression(m[1].trim(), names, types)
      if (t) types[m[2]] = t
      continue
    }
    // name: Type   or   name: Type = value — the annotation wins over a guess from the value
    if ((m = line.replace(/,\s*$/, '').match(/^\s*(\w+)\s*:\s*([^=]+?)\s*(?:=\s*(.+))?$/)) && !NOT_NAMES.has(m[1]) && m[2].trim()) {   // a parameter on its own line ends in ','
      const t = typeOfAnnotation(m[2], names) || userType(m[2]) || (m[3] ? typeOfExpression(m[3].trim(), names, types) || userType(m[3]) : null)
      if (t) types[m[1]] = t
      continue
    }
    if (!(m = line.match(/^\s*(\w+)\s*=\s*(.+)$/)) || /^\s*(if|while|for|return|elif)\b/.test(line)) continue
    const [, name, rhs0] = m
    const rhs = rhs0.trim()
    const t = typeOfExpression(rhs, names, types) || userType(rhs) || (/^\w+$/.test(rhs) ? types[rhs] : null)
    if (t) types[name] = t
  }
  return { names, types, classes: own }
}

function qualify(dotted, names) {
  const [head, ...rest] = dotted.split('.')
  const base = names[head]
  return base ? [base, ...rest].join('.') : null
}

function typeOfExpression(rhs, names, types) {
  if (/^(?:rb|br|b)["']/i.test(rhs)) return 'bytes'
  if (/^[rbuf]*["']/i.test(rhs)) return 'str'
  if (/^\(\s*\)$/.test(rhs) || (/^\(.*,.*\)$/.test(rhs) && splitTop(rhs.slice(1, -1)).length > 1)) return 'tuple'
  if (/^\[/.test(rhs)) return 'list'
  if (/^\{\s*\}$/.test(rhs) || /^\{[^}]*:/.test(rhs)) return 'dict'
  if (/^\{/.test(rhs)) return 'set'
  if (/^-?\d+\.\d*$/.test(rhs)) return 'float'
  if (/^-?\d+$/.test(rhs)) return 'int'
  // call chains: pd.read_csv(...).head(), df.groupby(...), sorted(...), Path("x")
  const call = rhs.match(/^([\w.]+)\s*\(/)
  if (!call) return null
  const dotted = call[1]
  const q = qualify(dotted, names)
  let t = (q && RETURNS[q]) || RETURNS[dotted] || null
  if (!t) {                              // variable.method(...)
    const [v, meth] = dotted.split('.')
    if (types[v] && meth) t = METHOD_RETURNS[types[v]]?.[meth] || null
  }
  return t
}

// What the text before the cursor asks for → { kind, prefix, … } or null
export function contextAt(before) {
  let m
  if ((m = before.match(/^\s*import\s+(?:[\w.]+(?:\s+as\s+\w+)?\s*,\s*)*([\w.]*)$/))) return { kind: 'module', prefix: m[1] }
  if ((m = before.match(/^\s*from\s+([\w.]*)$/))) return { kind: 'module', prefix: m[1] }
  if ((m = before.match(/^\s*from\s+([\w.]+)\s+import\s+(?:\(?\s*(?:\w+(?:\s+as\s+\w+)?\s*,\s*)*)(\w*)$/))) return { kind: 'from', module: m[1], prefix: m[2] }
  if ((m = before.match(/(\w+)\[[^\]\n]*\]\.(\w*)$/))) return { kind: 'subscript', base: m[1], prefix: m[2] }
  if ((m = before.match(/((?:[A-Za-z_]\w*\.)*[A-Za-z_]\w*)\.(\w*)$/))) return { kind: 'attr', base: m[1], prefix: m[2] }
  if ((m = before.match(/(["'])\.(\w*)$/))) return { kind: 'attr-literal', type: 'str', prefix: m[2] }
  return null
}

// → { options: [{label, type, detail, info}], prefix } or null
export function suggest(before, code, data, upto = code) {
  const ctx = contextAt(before)
  if (!ctx) return null
  const fromMembers = (list) => list.map(([name, k, sig, doc]) => ({ label: name, type: KIND[k] || 'variable', detail: sig || undefined, info: doc || undefined }))
  if (ctx.kind === 'module') {
    const names = Object.keys(data.modules).filter((n) => n !== 'builtins')   // builtins: hover docs only
    const options = names.filter((n) => n.startsWith(ctx.prefix.split('.').slice(0, -1).join('.')))
      .map((n) => ({ label: n, type: 'namespace', info: data.modules[n].doc || undefined }))
    return { options, prefix: ctx.prefix }
  }
  if (ctx.kind === 'from') {
    const mod = data.modules[ctx.module]
    return mod ? { options: fromMembers(mod.members), prefix: ctx.prefix, source: ctx.module } : null
  }
  if (ctx.kind === 'attr-literal') return { options: fromMembers(data.classes.str || []), prefix: ctx.prefix, source: 'str' }
  const { names, types, classes } = analyse(code)
  const own = (cls) => {                                // your class's members, then a library base's (BaseModel → model_dump…)
    const out = (classes[cls] || []).map((o) => ({ ...o, boost: 1 }))       // yours first (completed, limit…)
    for (const q of libraryBases(code, names)[cls] || []) {
      const v1 = /pydantic|sqlmodel/i.test(q)                         // pydantic's deprecated v1 methods (dict, json…) last
      for (const o of fromMembers(data.classes[q] || [])) {
        if (!out.some((x) => x.label === o.label)) out.push(v1 && PYDANTIC_V1.has(o.label) ? { ...o, boost: -1 } : o)
      }
    }
    return out
  }
  if (ctx.kind === 'attr' && (ctx.base === 'self' || ctx.base === 'cls')) {          // self. → the class the cursor is in
    const cls = enclosingClass(upto)
    const members = cls ? own(cls) : []
    return members.length ? { options: members, prefix: ctx.prefix } : null
  }
  if (ctx.kind === 'attr' && types[ctx.base]?.startsWith('user:')) {
    const members = own(types[ctx.base].slice(5))
    return members.length ? { options: members, prefix: ctx.prefix } : null
  }
  if (ctx.kind === 'attr' && classes[ctx.base] && !names[ctx.base]) {              // TaskCreate. → model_validate, your methods…
    const members = own(ctx.base)
    return members.length ? { options: members, prefix: ctx.prefix } : null
  }
  if (ctx.kind === 'subscript') {
    const t = types[ctx.base]
    const elem = t === 'pandas.DataFrame' ? 'pandas.Series' : null
    return elem && data.classes[elem] ? { options: fromMembers(data.classes[elem]), prefix: ctx.prefix, source: elem } : null
  }
  // attribute access: module path, class path, or a variable of a known type
  const parts = ctx.base.split('.')
  let members = null
  let source = null                       // the module / class they're from (its whole docstrings: pythonDocs.js)
  const q = qualify(ctx.base, names)
  if (q && data.modules[q]) { members = data.modules[q].members; source = q }
  else if (q && data.classes[q]) { members = data.classes[q]; source = q }
  else if (types[parts[0]]) {
    let t = types[parts[0]]
    for (const p of parts.slice(1)) t = METHOD_RETURNS[t]?.[p] || null   // rarely needed: attribute chains
    members = t ? data.classes[t] : null
    source = t
  } else if (data.modules[ctx.base] && names[parts[0]]) { members = data.modules[ctx.base].members; source = ctx.base }
  else if (parts.length === 1 && BUILTIN_CLASSES[ctx.base]) { members = data.classes[BUILTIN_CLASSES[ctx.base]]; source = BUILTIN_CLASSES[ctx.base] }   // dict. str. list. → the type's own methods
  return members ? { options: fromMembers(members), prefix: ctx.prefix, source } : null
}

/** Library classes your classes inherit from, through your own classes too:
 * `class Base(BaseModel)` + `class TaskCreate(Base)` → { Base: ['pydantic.BaseModel'], TaskCreate: ['pydantic.BaseModel'] } */
export function libraryBases(code, names) {
  const direct = {}
  for (const m of code.matchAll(/^[ \t]*class\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*:/gm)) direct[m[1]] = splitTop(m[2]).filter((b) => !b.includes('='))
  const out = {}
  const walk = (cls, seen = new Set()) => {
    if (seen.has(cls)) return []
    seen.add(cls)
    const found = []
    for (const b of direct[cls] || []) {
      if (direct[b]) found.push(...walk(b, seen))
      else { const q = qualify(b, names); if (q) found.push(q) }
    }
    return found
  }
  for (const cls of Object.keys(direct)) out[cls] = [...new Set(walk(cls))]
  return out
}

// ------------------------------------------------------------------------------------------ keyword arguments
/** The parameters a signature takes by keyword: "(default=…, *, min_length: int | None = None, **extra)" →
 * [{ name, annotation, default }] — not self / cls, *args / **kwargs, or the positional-only ones before `/`. */
export function keywordParams(sig) {
  if (!sig) return []
  const open = sig.indexOf('(')
  let depth = 0
  let close = -1
  for (let i = open; i < sig.length; i++) {
    if ('([{'.includes(sig[i])) depth++
    else if (')]}'.includes(sig[i])) { depth--; if (depth === 0) { close = i; break } }
  }
  const inner = sig.slice(open + 1, close < 0 ? sig.length : close).replace(/…$/, '')
  const parts = splitTop(inner)
  const slash = parts.indexOf('/')
  const out = []
  parts.forEach((part, i) => {
    if (i <= slash || part.startsWith('*') || part === '/') return
    const m = part.match(/^(\w+)\s*(?::\s*(.+?))?\s*(?:=\s*(.+))?$/s)
    if (!m || m[1] === 'self' || m[1] === 'cls') return
    out.push({ name: m[1], annotation: (m[2] || '').trim(), default: (m[3] || '').trim() })
  })
  return out
}

/** Inside a call, typing an argument name: which function / class it is and what's typed so far.
 * → { prefix, used: [names already given], source, name, sig } (library) or { prefix, used, fields } (your class), or null */
export function keywordTarget(code, pos, data) {
  const call = callAt(code, pos)
  if (!call) return null
  const m = call.argText.match(/^\s*(\w*)$/)
  if (!m) return null                                  // after `=`, or in the middle of a value
  const inside = code.slice(call.open + 1, pos)
  const used = [...inside.matchAll(/(?:^|[,(]\s*)(\w+)\s*=(?!=)/g)].map((x) => x[1])
  const { names, types, classes } = analyse(code)
  const base = { prefix: m[1], used }
  if (!call.base && classes[call.name] && !names[call.name]) {   // TaskCreate(  → its fields (pydantic model, dataclass)
    const init = pythonMember(code, call.name, '__init__')
    if (init) return { ...base, sig: init.code.replace(/^.*?\(/, '(') }        // a class with its own __init__
    const made = pythonClassInit(code, call.name)                              // a model / dataclass: its fields, typed
    if (made?.sig && made.sig !== '()') return { ...base, sig: made.sig }
    if ((libraryBases(code, names)[call.name] || []).some((b) => /^enum\./.test(b))) return null   // Priority("high") — not by keyword
    const own = (classes[call.name] || []).filter((x) => x.type === 'property' && !/^model_config$/.test(x.label))
    return own.length ? { ...base, fields: own.map((x) => x.label), cls: call.name } : null
  }
  if (!call.base && !names[call.name]) {                        // your own function: def make(a, b=1)
    const def = pythonDefinition(code, call.name)
    if (def?.code.startsWith('def ') || def?.code.startsWith('async def ')) return { ...base, sig: def.code.replace(/^.*?\(/, '(') }
  }
  const dotted = call.base ? `${call.base}.${call.name}` : call.name
  const q = qualify(dotted, names)
  const find = (list, name) => (list || []).find((x) => x[0] === name)
  if (q) {                                           // pydantic.Field, fastapi.Query, fastapi.FastAPI (its constructor)
    const dot = q.lastIndexOf('.')
    const mod = q.slice(0, dot)
    const hit = find(data.modules[mod]?.members, q.slice(dot + 1))
    if (hit) return { ...base, source: mod, name: hit[0], sig: hit[2] }
    const cls = data.classes[mod] && find(data.classes[mod], q.slice(dot + 1))   // fastapi.FastAPI.get
    if (cls) return { ...base, source: mod, name: cls[0], sig: cls[2] }
  }
  const [v, ...rest] = dotted.split('.')
  let t = types[v]
  if (t && !t.startsWith('user:') && rest.length) {        // app.get(  client.post(  db.execute(
    for (const p of rest.slice(0, -1)) t = METHOD_RETURNS[t]?.[p] || null
    const hit = t && find(data.classes[t], rest.at(-1))
    if (hit) return { ...base, source: t, name: hit[0], sig: hit[2] }
  }
  return null
}

/** The options for `keywordTarget`'s result, given the whole signature: `min_length=` … (ones already given left out) */
export function keywordOptions(target, sig = target.sig) {
  if (target.fields) {
    return target.fields.filter((n) => !target.used.includes(n)).map((n) => ({ label: `${n}=`, type: 'property', detail: `${target.cls} field`, boost: 2 }))
  }
  return keywordParams(sig).filter((p) => !target.used.includes(p.name)).map((p) => ({
    label: `${p.name}=`, type: 'property', boost: 2,
    detail: [p.annotation, p.default && `= ${p.default.length > 40 ? `${p.default.slice(0, 37)}…` : p.default}`].filter(Boolean).join(' ') || undefined,
  }))
}

// The innermost class whose body contains the end of `upto` (the text before the cursor)
function enclosingClass(upto) {
  const lines = upto.split('\n')
  let indent = lines[lines.length - 1].match(/^\s*/)[0].length
  for (let i = lines.length - 2; i >= 0; i--) {
    const l = lines[i]
    if (!l.trim() || /^\s*#/.test(l)) continue
    const ind = l.match(/^\s*/)[0].length
    if (ind >= indent) continue
    const m = l.match(/^\s*class\s+([A-Za-z_]\w*)/)
    if (m) return m[1]
    indent = ind
  }
  return null
}

// ------------------------------------------------------------------------------------- CodeMirror adapter
// The data comes in parts (scripts/split_python_completions.py): the core — every module's name and doc line, the
// built-ins — is bundled with the editor; each package's members and classes (numpy, pandas, fastapi, os…) are a
// small file of their own under /pycomplete/, fetched the first time code imports that package, then kept. All
// of them fill in one shared object, so anything holding the data sees a package as soon as it's in.
let dataPromise = null
const loaded = new Map()                                // package → promise of it being merged in
// ?v=<release>: the files are cached for good (nginx), and a new release asks for new ones
let fetchPackage = (name) => fetch(`/pycomplete/${name}.json?v=${APP_VERSION}`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
let loadCore = () => import('./pythonCompletions.json').then((m) => m.default)
/** Tests (Node) read the core and the package files from disk instead. */
export function setPackageLoader(fn, core = null) {
  fetchPackage = fn
  if (core) { loadCore = async () => core; dataPromise = null; loaded.clear(); lastCode = null }
}

/** The core data: module names and docs, built-ins (no package members yet — see loadDataFor). */
export const loadData = () => (dataPromise ||= loadCore()
  .then((d) => ({ ...d, modules: { ...d.modules }, classes: { ...d.classes } })))

// other packages whose classes a package's calls return (TestClient().get() → httpx.Response; starlette's TestClient
// is fastapi's), worked out from the type tables above
const top = (name) => (name && name.includes('.') ? name.split('.')[0] : null)
const DEPENDS = (() => {
  const deps = {}
  const add = (from, to) => { const a = top(from), b = top(to); if (b && a !== b) (deps[a || 'builtins'] ||= new Set()).add(b) }
  for (const [k, v] of Object.entries(RETURNS)) add(k, v)
  for (const [cls, methods] of Object.entries(METHOD_RETURNS)) for (const v of Object.values(methods)) add(cls, v)
  return deps
})()
// names commonly used without their own import line in sight (a notebook cell after `import pandas as pd` ran above)
const USUAL_ALIASES = { np: 'numpy', pd: 'pandas', plt: 'matplotlib', sns: 'seaborn', mpl: 'matplotlib', sp: 'scipy', tf: 'tensorflow' }

/** The packages code needs: what it imports (`import x`, `from x.y import z`, even half-typed), names it uses with a
 * dot that are packages (`math.`), the usual aliases, pytest for tests — and what those depend on. */
export function packagesFor(code, packages) {
  const known = new Set(packages)
  const want = new Set()
  for (const m of code.matchAll(/^[ \t]*from[ \t]+([A-Za-z_]\w*)/gm)) want.add(m[1])
  for (const m of code.matchAll(/^[ \t]*import[ \t]+([^\n#;]+)/gm)) {
    for (const part of m[1].split(',')) { const n = part.trim().match(/^([A-Za-z_]\w*)/); if (n) want.add(n[1]) }
  }
  for (const m of code.matchAll(/\b([A-Za-z_]\w*)\s*\./g)) want.add(USUAL_ALIASES[m[1]] || m[1])
  if (/\bdef\s+test_|\bmonkeypatch\b/.test(code)) want.add('pytest')
  for (const fixture of Object.values(FIXTURES)) if (code.includes(fixture.split('.').pop())) want.add(top(fixture))
  const out = new Set()
  const visit = (p) => { if (!p || out.has(p) || !known.has(p)) return; out.add(p); for (const d of DEPENDS[p] || []) visit(d) }
  for (const p of want) visit(p)
  for (const d of DEPENDS.builtins || []) visit(d)
  return [...out]
}

/** Load these packages into the shared data (each once) → the data. */
export async function loadPackages(names) {
  const data = await loadData()
  await Promise.all(names.map((name) => {
    if (!loaded.has(name)) {
      loaded.set(name, fetchPackage(name).then((part) => {
        if (!part) { loaded.delete(name); return }          // try again next time (offline, a deploy in between)
        Object.assign(data.modules, part.modules)
        Object.assign(data.classes, part.classes)
      }))
    }
    return loaded.get(name)
  }))
  return data
}

let lastCode = null, lastNames = []                     // suggestions, hints and hover often ask about the same text
/** The data with everything `code` needs loaded — what suggestions, hover cards and parameter hints use. */
export async function loadDataFor(code) {
  const data = await loadData()
  if (code !== lastCode) { lastCode = code; lastNames = packagesFor(code, data.packages || []) }
  return loadPackages(lastNames)
}

// `syntaxTree` comes from @codemirror/language; passed in so this module stays loadable in Node tests.
/** `extra()` → more modules in the same shape as the data's (the Playground's own files and packages). */
/** A relative module as the absolute name it means from file `current`: ('.schemas', 'app/routers/items.py') →
 * 'app.routers.schemas', ('..models', same) → 'app.models', ('.', 'app/main.py') → 'app'. Absolute names pass through;
 * null when there's no file to be relative to, or the dots go above the top folder. */
export function absolutePythonModule(mod, current) {
  const dots = /^\.*/.exec(mod || '')[0].length
  if (!dots) return mod || null
  if (!current) return null
  const pkg = current.split('/').slice(0, -1)
  if (dots - 1 >= pkg.length) return null               // the top folder isn't a package: `.x` there is an error
  pkg.length -= dots - 1
  const rest = mod.slice(dots)
  return [...pkg, ...(rest ? rest.split('.') : [])].join('.') || null
}

/** Your classes from your other files: `from schemas import FilterParams` (or `from .models import Task as T`) →
 * `code` with those classes (and the bases they take from the same file, and that file's imports) added at the end,
 * so `filter.`, `FilterParams(` and the rest know their fields as if they were defined here. Nothing is added before
 * the cursor, so positions stay as they are. `files` = [{ name, content }], `current` = this file's name. */
export function withImportedClasses(code, files = [], current = null, cells = []) {
  if (!files?.length && !cells?.length) return code
  const byModule = {}
  for (const f of files || []) { const m = f && f.name !== current && pythonModuleOf(f.name); if (m) byModule[m] = String(f.content || '') }
  const fileOf = (mod) => {
    const target = absolutePythonModule(mod, current)
    if (target && byModule[target] != null) return byModule[target]
    const bare = mod.replace(/^\.+/, '')
    if (!bare) return null
    if (byModule[bare] != null) return byModule[bare]
    const hit = Object.keys(byModule).find((m) => m.endsWith(`.${bare}`))
    return hit ? byModule[hit] : null
  }
  const added = []
  const seen = new Set()
  const take = (src, name, alias) => {                 // a top-level class block (decorators included), and its bases
    const key = `${name}:${alias}`
    if (seen.has(key) || seen.size > 40) return
    seen.add(key)
    const lines = src.split('\n')
    const at = lines.findIndex((l) => new RegExp(`^class\\s+${name}\\b`).test(l))
    if (at < 0) return
    let from = at
    while (from > 0 && /^@/.test(lines[from - 1])) from--
    let to = at + 1
    while (to < lines.length && (!lines[to].trim() || /^\s/.test(lines[to]))) to++
    const block = lines.slice(from, to)
    if (alias !== name) block[at - from] = block[at - from].replace(new RegExp(`^class\\s+${name}\\b`), `class ${alias}`)
    const bases = /^class\s+\w+\s*\(([^)]*)\)/.exec(lines[at])?.[1] || ''
    for (const b of bases.split(',').map((x) => x.trim().split('[')[0])) if (/^[A-Za-z_]\w*$/.test(b)) take(src, b, b)
    added.push(block.join('\n'))
  }
  const imports = new Set()
  for (const m of code.matchAll(/^[ \t]*from[ \t]+(\.*[\w.]*)[ \t]+import[ \t]+\(?([^)\n]*)/gm)) {
    const src = fileOf(m[1])
    if (!src) continue
    for (const l of src.split('\n')) if (/^(from\s+\S+\s+)?import\s/.test(l)) imports.add(l)
    for (const part of m[2].split(',')) {
      const [name, alias] = part.trim().split(/\s+as\s+/)
      if (/^[A-Za-z_]\w*$/.test(name || '')) take(src, name, alias || name)
    }
  }
  // a notebook's other cells: every class they define (and their imports), as the kernel would have them
  for (const cell of cells || []) {
    const src = String(cell || '')
    const names = [...src.matchAll(/^class\s+([A-Za-z_]\w*)/gm)].map((m) => m[1]).filter((n) => !new RegExp(`^class\\s+${n}\\b`, 'm').test(code))
    if (!names.length) continue
    for (const l of src.split('\n')) if (/^(from\s+\S+\s+)?import\s/.test(l)) imports.add(l)
    for (const n of names) take(src, n, n)
  }
  if (!added.length) return code
  return `${code}\n\n${[...imports].join('\n')}\n\n${added.join('\n\n')}\n`
}

export function makePythonCompletions(syntaxTree, extra = null, project = null) {
  return async function pythonModuleCompletions(context) {
    const line = context.state.doc.lineAt(context.pos)
    const before = line.text.slice(0, context.pos - line.from)
    const ctx = contextAt(before)
    // never inside a string or a comment (the 'text'.method case is outside the quotes, so it still works)
    const node = syntaxTree(context.state).resolveInner(context.pos, -1)
    if (/String|Comment/.test(node.name) || /String|Comment/.test(node.parent?.name || '')) return null
    // your other files' classes this file imports (from schemas import FilterParams) count as if defined here
    const { files, fileName, cells } = project?.() || {}
    const code = withImportedClasses(context.state.doc.toString(), files, fileName, cells?.())
    if (!ctx) return keywords(context, code)
    // relative imports: `from .` / `from ..mod` → your modules beside this file; `from .schemas import ` → its names
    if (ctx.kind === 'module' && ctx.prefix.startsWith('.') && /^\s*from\s/.test(before)) {
      const dots = /^\.*/.exec(ctx.prefix)[0]
      const pkg = absolutePythonModule(dots, fileName)
      const mods = Object.keys(extra?.() || {})
      const options = (pkg === null ? [] : mods)
        .filter((m) => (pkg ? m.startsWith(`${pkg}.`) : true) && m !== pkg)
        .map((m) => `${dots}${pkg ? m.slice(pkg.length + 1) : m}`)
        .map((label) => ({ label, type: 'namespace' }))
      return options.length ? { from: context.pos - ctx.prefix.length, options, validFor: /^[\w.]*$/ } : null
    }
    if (ctx.kind === 'from' && ctx.module.startsWith('.')) {
      const abs = absolutePythonModule(ctx.module, fileName)
      if (!abs) return null
      return complete(context, before.replace(/^(\s*from\s+)\.+[\w.]*/, `$1${abs}`), extra, code)
    }
    return complete(context, before, extra, code)
  }
}

// keyword arguments of the call the cursor is in: as soon as you type a letter (or on Ctrl+Space right after `(` / `,`)
async function keywords(context, code = context.state.doc.toString()) {
  const word = context.matchBefore(/\w*/)
  if (!context.explicit && !word?.text) return null
  const data = await loadDataFor(code)
  const target = keywordTarget(code, context.pos, data)
  if (!target) return null
  let sig = target.sig
  if (sig?.includes('…')) {                            // the data shortens long signatures: the whole one is in pydocs
    const { fullSignature } = await import('./pythonDocs.js')
    sig = (await fullSignature(target.source, target.name)) || sig
  }
  const options = keywordOptions(target, sig)
  return options.length ? { from: context.pos - target.prefix.length, options, validFor: /^\w*$/ } : null
}

async function complete(context, before, extra, code = context.state.doc.toString()) {
  const base = await loadDataFor(code)
  const more = extra ? extra() : null
  const data = more && Object.keys(more).length ? { ...base, modules: { ...more, ...base.modules } } : base
  const res = suggest(before, code, data, context.state.doc.sliceString(0, context.pos))
  if (!res || !res.options.length) return null
  // the details beside the list: the whole docstring (fetched when the option is highlighted), else its first line
  // your own class (p. / self.): the method's signature and docstring from the code
  const options = res.source ? res.options.map((o) => ({ ...o, info: () => docNode(res.source, o.label, o.info) }))
    : res.options.map((o) => (o.type === 'method' && o.detail && !o.info ? { ...o, info: () => ownNode(code, o.detail, o.label) } : o))
  return { from: context.pos - res.prefix.length, options, validFor: /^[\w.]*$/ }
}

async function ownNode(code, cls, name) {
  const [{ pythonMember }, { renderDoc, renderSignature }] = await Promise.all([import('./hoverDocs.js'), import('../components/docView.js')])
  const m = pythonMember(code, cls, name)
  if (!m) return null
  const dom = document.createElement('div')
  dom.className = 'cm-doc-full'
  const head = renderSignature(m.code)
  head.classList.add('cm-doc-sig')
  dom.append(head)
  if (m.doc) dom.append(renderDoc(m.doc))
  return dom
}

async function docNode(source, name, short) {
  const [{ fullDoc }, { renderDoc }] = await Promise.all([import('./pythonDocs.js'), import('../components/docView.js')])
  const text = (await fullDoc(source, name)) || short
  if (!text) return null
  const dom = renderDoc(text)                           // formatted like VS Code
  dom.classList.add('cm-doc-full')
  return dom
}
