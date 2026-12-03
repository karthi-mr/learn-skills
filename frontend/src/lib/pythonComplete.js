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

export function analyse(code) {
  const own = userClasses(code)
  const userType = (text) => {                                  // Person(...) or a Person annotation → 'user:Person'
    const n = text?.trim().replace(/^["']|["']$/g, '').match(/^([A-Za-z_]\w*)\s*(\(|$)/)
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
    if ((m = line.match(/^\s*(\w+)\s*:\s*([^=]+?)\s*(?:=\s*(.+))?$/)) && !NOT_NAMES.has(m[1]) && m[2].trim()) {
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
  if (ctx.kind === 'attr' && (ctx.base === 'self' || ctx.base === 'cls')) {          // self. → the class the cursor is in
    const cls = enclosingClass(upto)
    return cls && classes[cls]?.length ? { options: classes[cls], prefix: ctx.prefix } : null
  }
  if (ctx.kind === 'attr' && types[ctx.base]?.startsWith('user:')) {
    const members = classes[types[ctx.base].slice(5)]
    return members?.length ? { options: members, prefix: ctx.prefix } : null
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
let dataPromise = null
/** The completion data (module members, signatures, docs) — also used for hover docs and auto-import. */
export const loadData = () => (dataPromise ||= import('./pythonCompletions.json').then((m) => m.default))

// `syntaxTree` comes from @codemirror/language; passed in so this module stays loadable in Node tests.
/** `extra()` → more modules in the same shape as the data's (the Playground's own files and packages). */
export function makePythonCompletions(syntaxTree, extra = null) {
  return async function pythonModuleCompletions(context) {
    const line = context.state.doc.lineAt(context.pos)
    const before = line.text.slice(0, context.pos - line.from)
    const ctx = contextAt(before)
    if (!ctx) return null
    // never inside a string or a comment (the 'text'.method case is outside the quotes, so it still works)
    const node = syntaxTree(context.state).resolveInner(context.pos, -1)
    if (/String|Comment/.test(node.name) || /String|Comment/.test(node.parent?.name || '')) return null
    return complete(context, before, extra)
  }
}

async function complete(context, before, extra) {
  const base = await loadData()
  const more = extra ? extra() : null
  const data = more && Object.keys(more).length ? { ...base, modules: { ...more, ...base.modules } } : base
  const code = context.state.doc.toString()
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
