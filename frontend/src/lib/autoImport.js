// Auto-import, like VS Code: type `Counter`, `defaultdict`, `Path`, `readFileSync`… (or a name another file of the
// Playground defines) and the suggestion adds the import line for you; an "undefined name" problem offers the same
// import as a quick fix. Pure functions of the code text → tested in Node (autoImport.test.mjs).
//
// An import entry: { name, module, kind: 'from' | 'module' | 'alias' | 'default', alias? }
//   from    → from collections import Counter          · import { readFileSync } from 'node:fs'
//   module  → import math                               · (JavaScript: not used)
//   alias   → import numpy as np
//   default → (JavaScript) import fs from 'node:fs'

// ---------------------------------------------------------------- Python
// Names people use straight after `from x import …` (the module list itself comes from pythonCompletions.json)
const PY_FROM = {
  collections: ['Counter', 'defaultdict', 'deque', 'OrderedDict', 'namedtuple', 'ChainMap'],
  dataclasses: ['dataclass', 'field', 'asdict', 'astuple', 'replace'],
  datetime: ['datetime', 'date', 'time', 'timedelta', 'timezone'],
  pathlib: ['Path'],
  typing: ['Any', 'Optional', 'Union', 'Callable', 'Iterable', 'Iterator', 'Generator', 'Sequence', 'Mapping', 'TypedDict',
    'Literal', 'Protocol', 'TypeVar', 'Generic', 'NamedTuple', 'cast', 'Self', 'ClassVar', 'Final'],
  functools: ['lru_cache', 'cache', 'reduce', 'partial', 'wraps', 'cached_property', 'total_ordering'],
  itertools: ['chain', 'combinations', 'permutations', 'product', 'groupby', 'islice', 'count', 'cycle', 'accumulate',
    'zip_longest', 'pairwise', 'repeat', 'starmap', 'takewhile', 'dropwhile'],
  random: ['randint', 'choice', 'choices', 'shuffle', 'sample', 'uniform'],
  math: ['sqrt', 'pi', 'floor', 'ceil', 'inf', 'gcd', 'isclose', 'log', 'hypot', 'prod', 'factorial'],
  statistics: ['mean', 'median', 'mode', 'stdev', 'pstdev', 'variance'],
  copy: ['deepcopy'],
  heapq: ['heappush', 'heappop', 'heapify', 'nlargest', 'nsmallest', 'heappushpop'],
  bisect: ['bisect_left', 'bisect_right', 'insort'],
  enum: ['Enum', 'IntEnum', 'StrEnum', 'auto', 'Flag'],
  abc: ['ABC', 'abstractmethod'],
  contextlib: ['contextmanager', 'suppress', 'redirect_stdout', 'closing', 'ExitStack'],
  time: ['sleep', 'perf_counter', 'monotonic'],
  decimal: ['Decimal'],
  fractions: ['Fraction'],
  string: ['ascii_lowercase', 'ascii_uppercase', 'ascii_letters', 'digits', 'punctuation'],
  operator: ['itemgetter', 'attrgetter'],
  pprint: ['pprint'],
  textwrap: ['dedent', 'indent', 'wrap'],
  uuid: ['uuid4'],
  zoneinfo: ['ZoneInfo'],
  'concurrent.futures': ['ThreadPoolExecutor', 'ProcessPoolExecutor', 'as_completed'],
  'urllib.parse': ['urlparse', 'urlencode', 'quote'],
  'collections.abc': [],
}
const PY_ALIASES = { np: 'numpy', pd: 'pandas', plt: 'matplotlib.pyplot', sns: 'seaborn' }
const PY_NO_IMPORT = new Set(['builtins', 'collections.abc', 'os.path', 'numpy.random', 'numpy.linalg'])

/** Every Python name auto-import knows: plain modules (from the completion data), aliases and `from` names. */
export function pythonImportTable(data) {
  const out = []
  for (const mod of Object.keys(data?.modules || {})) {
    if (!mod.includes('.') && !PY_NO_IMPORT.has(mod)) out.push({ name: mod, module: mod, kind: 'module' })
  }
  for (const [alias, mod] of Object.entries(PY_ALIASES)) out.push({ name: alias, module: mod, kind: 'alias', alias })
  for (const [mod, names] of Object.entries(PY_FROM)) for (const n of names) out.push({ name: n, module: mod, kind: 'from' })
  return out
}

const PY_IMPORT_LINE = /^(?:from\s+([\w.]+)\s+import\s+(.+)|import\s+(.+))$/

/** Names the code already binds at the top level or anywhere with def/class/assignment/import/for/with/params. */
export function pythonBoundNames(code) {
  const names = new Set()
  for (const raw of code.split('\n')) {
    const line = raw.replace(/#.*$/, '')
    const t = line.trim()
    const imp = PY_IMPORT_LINE.exec(t)
    if (imp) {
      const list = (imp[2] ?? imp[3]).replace(/[()]/g, '').split(',')
      for (const part of list) {
        const m = /^\s*([\w.]+)(?:\s+as\s+(\w+))?\s*$/.exec(part)
        if (m) names.add(m[2] || (imp[2] != null ? m[1] : m[1].split('.')[0]))
      }
      continue
    }
    for (const m of t.matchAll(/\b(?:def|class)\s+(\w+)/g)) names.add(m[1])
    for (const m of t.matchAll(/\bfor\s+([\w\s,]+?)\s+in\b/g)) m[1].split(',').forEach((n) => n.trim() && names.add(n.trim()))
    for (const m of t.matchAll(/\bas\s+(\w+)/g)) names.add(m[1])
    const assign = /^([\w\s,*]+?)\s*(?::[^=]+)?=(?!=)/.exec(t)
    if (assign) assign[1].split(',').forEach((n) => { const v = n.replace('*', '').trim(); if (/^\w+$/.test(v)) names.add(v) })
    const params = /\bdef\s+\w+\s*\(([^)]*)/.exec(t)
    if (params) params[1].split(',').forEach((p) => { const v = /^\s*\**(\w+)/.exec(p); if (v) names.add(v[1]) })
    const lambda = /\blambda\s+([^:]*):/.exec(t)
    if (lambda) lambda[1].split(',').forEach((p) => { const v = /^\s*\**(\w+)/.exec(p); if (v) names.add(v[1]) })
  }
  return names
}

/** Top-level names a Python file defines (functions, classes, constants) — what other files can import from it. */
export function pythonExports(code) {
  const out = []
  for (const line of code.split('\n')) {
    let m = /^(?:async\s+)?def\s+([A-Za-z]\w*)/.exec(line) || /^class\s+([A-Za-z]\w*)/.exec(line)
    if (m) { out.push({ name: m[1], kind: line.startsWith('class') ? 'class' : 'function' }); continue }
    m = /^([A-Za-z]\w*)\s*(?::[^=]+)?=(?!=)/.exec(line)
    if (m) out.push({ name: m[1], kind: 'variable' })
  }
  return out.filter((e, i, all) => all.findIndex((x) => x.name === e.name) === i)
}

export const pythonImportText = (e) => (
  e.kind === 'module' ? `import ${e.module}` : e.kind === 'alias' ? `import ${e.module} as ${e.alias}` : `from ${e.module} import ${e.name}`
)

/** The edit that adds the import for `entry` to Python `code`: {from, to, insert} (character offsets), or null when
 * it's already imported. Joins an existing `from module import …` line; otherwise goes under the last import at the top
 * (after a docstring / shebang / __future__ line), with a blank line before the code. */
export function addPythonImport(code, entry) {
  const lines = code.split('\n')
  const offsets = []
  let pos = 0
  for (const l of lines) { offsets.push(pos); pos += l.length + 1 }
  if (pythonBoundNames(code).has(entry.kind === 'alias' ? entry.alias : entry.name)) return null
  if (entry.kind === 'from') {
    const re = new RegExp(`^from\\s+${entry.module.replace(/\./g, '\\.')}\\s+import\\s+([^()\\\\#]+?)\\s*(#.*)?$`)
    for (let i = 0; i < lines.length; i++) {
      const m = re.exec(lines[i])
      if (m && !m[1].includes('*')) {
        const end = offsets[i] + lines[i].indexOf(m[1]) + m[1].length
        return { from: end, to: end, insert: `, ${entry.name}` }
      }
    }
  }
  // where the import block ends: shebang / encoding / docstring / comments / imports at the top
  let last = -1
  let i = 0
  if (lines[0]?.startsWith('#!')) { last = 0; i = 1 }
  const doc = /^\s*("""|''')/.exec(lines[i] || '')
  if (doc) {
    const q = doc[1]
    const rest = lines[i].slice(lines[i].indexOf(q) + 3)
    let j = i
    if (!rest.includes(q)) { j += 1; while (j < lines.length && !lines[j].includes(q)) j++ }
    last = j; i = j + 1
  }
  let sawImport = false
  for (; i < lines.length; i++) {
    const t = lines[i].trim()
    if (/^(import|from)\s/.test(t)) { last = i; sawImport = true; continue }
    if (t === '' || t.startsWith('#')) { if (!sawImport && t.startsWith('#') && last === i - 1) last = i; continue }
    break
  }
  const text = pythonImportText(entry)
  if (last < 0) {
    const first = lines.findIndex((l) => l.trim() !== '')
    return { from: 0, to: 0, insert: first < 0 ? `${text}\n` : `${text}\n\n` }
  }
  const at = offsets[last] + lines[last].length
  if (sawImport) return { from: at, to: at, insert: `\n${text}` }
  const next = lines[last + 1]                    // after a docstring / comments: keep a blank line before the code
  return { from: at, to: at, insert: `\n${text}${next !== undefined && next.trim() !== '' ? '\n' : ''}` }
}

// ---------------------------------------------------------------- JavaScript / TypeScript
const JS_NAMED = {
  'node:fs': ['readFileSync', 'writeFileSync', 'existsSync', 'readdirSync', 'mkdirSync', 'appendFileSync', 'statSync', 'rmSync', 'createReadStream', 'createWriteStream'],
  'node:fs/promises': ['readFile', 'writeFile', 'readdir', 'mkdir', 'appendFile', 'stat', 'rm'],
  'node:path': ['join', 'resolve', 'basename', 'dirname', 'extname', 'relative', 'sep'],
  'node:crypto': ['randomUUID', 'createHash', 'randomBytes', 'randomInt'],
  'node:readline': ['createInterface'],
  'node:readline/promises': [],
  'node:util': ['inspect', 'promisify', 'format', 'parseArgs'],
  'node:events': ['EventEmitter', 'once'],
  'node:timers/promises': [],
  'node:os': ['EOL', 'cpus', 'homedir', 'tmpdir', 'platform'],
  'node:url': ['fileURLToPath', 'pathToFileURL'],
  'node:child_process': ['execSync', 'spawn'],
  'node:assert': [],
  'node:test': ['test', 'describe', 'it'],
  'node:perf_hooks': [],
}
const JS_DEFAULT = { fs: 'node:fs', path: 'node:path', os: 'node:os', crypto: 'node:crypto', readline: 'node:readline', assert: 'node:assert', util: 'node:util', events: 'node:events' }

export function jsImportTable() {
  const out = []
  for (const [mod, names] of Object.entries(JS_NAMED)) for (const n of names) out.push({ name: n, module: mod, kind: 'from' })
  for (const [n, mod] of Object.entries(JS_DEFAULT)) out.push({ name: n, module: mod, kind: 'default' })
  return out
}

/** Names a JS/TS file exports: `export function f`, `export const x`, `export class C`, `export { a, b as c }`, default. */
export function jsExports(code) {
  const out = []
  for (const m of code.matchAll(/^\s*export\s+(?:async\s+)?(function\*?|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][\w$]*)/gm)) {
    out.push({ name: m[2], kind: m[1].startsWith('function') ? 'function' : m[1] === 'class' ? 'class' : ['interface', 'type'].includes(m[1]) ? 'type' : 'variable' })
  }
  for (const m of code.matchAll(/^\s*export\s*\{([^}]*)\}/gm)) {
    for (const part of m[1].split(',')) {
      const n = /(?:\w+\s+as\s+)?([A-Za-z_$][\w$]*)\s*$/.exec(part.trim())
      if (n && n[1] !== 'default') out.push({ name: n[1], kind: 'variable' })
    }
  }
  return out.filter((e, i, all) => all.findIndex((x) => x.name === e.name) === i)
}

/** Names already declared or imported in JS/TS code. */
export function jsBoundNames(code) {
  const names = new Set()
  for (const m of code.matchAll(/^\s*import\s+([\s\S]*?)\s+from\s+['"][^'"]+['"]/gm)) {
    const spec = m[1]
    const def = /^([A-Za-z_$][\w$]*)/.exec(spec.trim())
    if (def && def[1] !== 'type') names.add(def[1])
    const ns = /\*\s+as\s+([A-Za-z_$][\w$]*)/.exec(spec)
    if (ns) names.add(ns[1])
    const named = /\{([^}]*)\}/.exec(spec)
    if (named) for (const p of named[1].split(',')) { const n = /(?:[\w$]+\s+as\s+)?([A-Za-z_$][\w$]*)\s*$/.exec(p.replace(/^\s*type\s+/, '').trim()); if (n) names.add(n[1]) }
  }
  for (const m of code.matchAll(/\b(?:function\*?|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][\w$]*)/g)) names.add(m[1])
  for (const m of code.matchAll(/\b(?:const|let|var)\s*[{[]([^}\]=]*)[}\]]/g)) for (const p of m[1].split(',')) { const n = /([A-Za-z_$][\w$]*)\s*$/.exec(p.split(':').pop().trim()); if (n) names.add(n[1]) }
  return names
}

export const jsImportText = (e) => (e.kind === 'default' ? `import ${e.name} from '${e.module}'` : `import { ${e.name} } from '${e.module}'`)

/** The edit that adds a JS/TS import: joins `import { … } from 'module'`, else goes under the last import at the top. */
export function addJsImport(code, entry) {
  if (jsBoundNames(code).has(entry.name)) return null
  const semi = /^\s*import\b.*;\s*$/m.test(code) ? ';' : ''
  if (entry.kind === 'from') {
    const re = new RegExp(`^(\\s*import\\s*(?:[A-Za-z_$][\\w$]*\\s*,\\s*)?)\\{([^}]*)\\}(\\s*from\\s*['"]${entry.module.replace(/[./]/g, '\\$&')}['"])`, 'm')
    const m = re.exec(code)
    if (m) {
      const inner = m[2]
      const at = m.index + m[1].length + 1 + inner.replace(/\s+$/, '').length
      const trimmed = inner.trim()
      return { from: at, to: at, insert: trimmed ? (trimmed.endsWith(',') ? ` ${entry.name}` : `, ${entry.name}`) : ` ${entry.name} ` }
    }
  }
  const text = jsImportText(entry) + semi
  let last = null
  for (const m of code.matchAll(/^\s*import\s[\s\S]*?(?:from\s*)?['"][^'"]+['"];?[^\S\n]*$/gm)) last = m
  if (last) { const at = last.index + last[0].length; return { from: at, to: at, insert: `\n${text}` } }
  const first = code.search(/\S/)
  return { from: 0, to: 0, insert: first < 0 ? `${text}\n` : `${text}\n\n` }
}

// ---------------------------------------------------------------- both
/** Modules of the Playground's other files: [{ name, module, kind: 'from', file, what }] for names they define. */
export function projectImportTable(lang, files, current) {
  const out = []
  for (const f of files || []) {
    if (!f || f.name === current) continue
    if (lang === 'python' && f.name.endsWith('.py')) {
      const mod = f.name.slice(0, -3)
      if (mod === 'main') continue
      out.push({ name: mod, module: mod, kind: 'module', file: f.name })
      for (const e of pythonExports(f.content)) out.push({ name: e.name, module: mod, kind: 'from', file: f.name, what: e.kind })
    } else if ((lang === 'javascript' || lang === 'typescript') && /\.(m?js|ts)$/.test(f.name)) {
      const spec = lang === 'typescript' ? `./${f.name.replace(/\.ts$/, '')}` : `./${f.name}`
      for (const e of jsExports(f.content)) out.push({ name: e.name, module: spec, kind: 'from', file: f.name, what: e.kind })
    }
  }
  return out
}

/** The edit adding `entry`'s import to `code` in `lang`. */
export const addImport = (lang, code, entry) => (lang === 'python' ? addPythonImport(code, entry) : addJsImport(code, entry))
export const importText = (lang, entry) => (lang === 'python' ? pythonImportText(entry) : jsImportText(entry))
export const boundNames = (lang, code) => (lang === 'python' ? pythonBoundNames(code) : jsBoundNames(code))
