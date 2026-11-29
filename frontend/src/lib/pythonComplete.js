// Python suggestions for the code editors: module names after `import` / `from`, a module's members after `math.`,
// `np.`, `pd.` (following `import numpy as np` and `from x import y`), and methods of common objects — `df.` after
// `df = pd.read_csv(...)`, `s.` for strings, `ax.` after `fig, ax = plt.subplots()`, `df["col"].` for a Series…
// The data (scripts/make_python_completions.py) comes from the sandbox's own Python, so it matches what runs.
// Pure functions of (code before the cursor, data) → testable in Node; the CodeMirror adapter is at the bottom.

const KIND = { f: 'function', c: 'class', m: 'namespace', v: 'constant', p: 'property' }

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
}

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
  let m = a.match(/^(?:typing\.)?Optional\[(.+)\]$/)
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
export function analyse(code) {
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
        if (p) names[p[2] || p[1]] = `${m[1]}.${p[1]}`
      }
    }
  }
  for (const raw of lines) {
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
        if (!p || p[1] === 'self' || p[1] === 'cls') continue
        const t = typeOfAnnotation(p[2], names)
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
    if ((m = line.match(/^\s*(\w+)\s*:\s*([^=]+?)\s*(?:=\s*(.+))?$/)) && !NOT_NAMES.has(m[1]) && m[2].trim()) {
      const t = typeOfAnnotation(m[2], names) || (m[3] ? typeOfExpression(m[3].trim(), names, types) : null)
      if (t) types[m[1]] = t
      continue
    }
    if (!(m = line.match(/^\s*(\w+)\s*=\s*(.+)$/)) || /^\s*(if|while|for|return|elif)\b/.test(line)) continue
    const [, name, rhs0] = m
    const rhs = rhs0.trim()
    const t = typeOfExpression(rhs, names, types)
    if (t) types[name] = t
  }
  return { names, types }
}

function qualify(dotted, names) {
  const [head, ...rest] = dotted.split('.')
  const base = names[head]
  return base ? [base, ...rest].join('.') : null
}

function typeOfExpression(rhs, names, types) {
  if (/^[rbuf]*["']/.test(rhs)) return 'str'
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
export function suggest(before, code, data) {
  const ctx = contextAt(before)
  if (!ctx) return null
  const fromMembers = (list) => list.map(([name, k, sig, doc]) => ({ label: name, type: KIND[k] || 'variable', detail: sig || undefined, info: doc || undefined }))
  if (ctx.kind === 'module') {
    const names = Object.keys(data.modules)
    const options = names.filter((n) => n.startsWith(ctx.prefix.split('.').slice(0, -1).join('.')))
      .map((n) => ({ label: n, type: 'namespace', info: data.modules[n].doc || undefined }))
    return { options, prefix: ctx.prefix }
  }
  if (ctx.kind === 'from') {
    const mod = data.modules[ctx.module]
    return mod ? { options: fromMembers(mod.members), prefix: ctx.prefix } : null
  }
  if (ctx.kind === 'attr-literal') return { options: fromMembers(data.classes.str || []), prefix: ctx.prefix }
  const { names, types } = analyse(code)
  if (ctx.kind === 'subscript') {
    const t = types[ctx.base]
    const elem = t === 'pandas.DataFrame' ? 'pandas.Series' : null
    return elem && data.classes[elem] ? { options: fromMembers(data.classes[elem]), prefix: ctx.prefix } : null
  }
  // attribute access: module path, class path, or a variable of a known type
  const parts = ctx.base.split('.')
  let members = null
  const q = qualify(ctx.base, names)
  if (q && data.modules[q]) members = data.modules[q].members
  else if (q && data.classes[q]) members = data.classes[q]
  else if (types[parts[0]]) {
    let t = types[parts[0]]
    for (const p of parts.slice(1)) t = METHOD_RETURNS[t]?.[p] || null   // rarely needed: attribute chains
    members = t ? data.classes[t] : null
  } else if (data.modules[ctx.base] && names[parts[0]]) members = data.modules[ctx.base].members
  return members ? { options: fromMembers(members), prefix: ctx.prefix } : null
}

// ------------------------------------------------------------------------------------- CodeMirror adapter
let dataPromise = null
const loadData = () => (dataPromise ||= import('./pythonCompletions.json').then((m) => m.default))

// `syntaxTree` comes from @codemirror/language; passed in so this module stays loadable in Node tests.
export function makePythonCompletions(syntaxTree) {
  return async function pythonModuleCompletions(context) {
    const line = context.state.doc.lineAt(context.pos)
    const before = line.text.slice(0, context.pos - line.from)
    const ctx = contextAt(before)
    if (!ctx) return null
    // never inside a string or a comment (the 'text'.method case is outside the quotes, so it still works)
    const node = syntaxTree(context.state).resolveInner(context.pos, -1)
    if (/String|Comment/.test(node.name) || /String|Comment/.test(node.parent?.name || '')) return null
    return complete(context, before)
  }
}

async function complete(context, before) {
  const data = await loadData()
  const code = context.state.doc.toString()
  const res = suggest(before, code, data)
  if (!res || !res.options.length) return null
  return { from: context.pos - res.prefix.length, options: res.options, validFor: /^[\w.]*$/ }
}
