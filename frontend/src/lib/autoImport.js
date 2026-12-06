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

// ---------------------------------------------------------------- the Playground's own files (folders too)
const baseOf = (p) => p.split('/').pop().replace(/\.\w+$/, '').replace(/[^\w$]/g, '_')
const dirOf = (p) => (p && p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '')

/** The Python module a project file is: shapes/area.py → 'shapes.area', shapes/__init__.py → 'shapes'.
 * null for main.py, non-.py files and paths Python can't import (a folder or file with '-' in its name). */
export function pythonModuleOf(path) {
  if (!path || !path.endsWith('.py')) return null
  let m = path.slice(0, -3)
  if (m.endsWith('/__init__')) m = m.slice(0, -9)
  if (m === 'main' || m === '__init__' || !/^[A-Za-z_]\w*(\/[A-Za-z_]\w*)*$/.test(m)) return null
  return m.replace(/\//g, '.')
}

/** The project file a Python module name is: 'shapes.area' → shapes/area.py, 'shapes' → shapes/__init__.py. */
export function resolvePythonModule(mod, files = []) {
  const p = (mod || '').replace(/\./g, '/')
  return files.find((f) => f.name === `${p}.py`) || files.find((f) => f.name === `${p}/__init__.py`)
}

/** The relative import path from one file to another, as JS/TS want it:
 * (main.mjs, lib/math.js) → './lib/math.js' · (lib/a.ts, util.ts) → '../util' (TypeScript drops the .ts). */
export function jsSpecifier(lang, from, to) {
  const a = dirOf(from || '').split('/').filter(Boolean)
  const b = to.split('/')
  const file = b.pop()
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  const up = a.length - i
  const rel = [...Array(up).fill('..'), ...b.slice(i), lang === 'typescript' ? file.replace(/\.ts$/, '') : file].join('/')
  return up ? rel : `./${rel}`
}

/** The project file a relative import in `from` points at ('./lib/math.js', '../util', './lib' → lib/index.ts). */
export function resolveJsSpecifier(from, spec, files = []) {
  if (!spec || !spec.startsWith('.')) return undefined
  const parts = dirOf(from || '').split('/').filter(Boolean)
  for (const s of spec.split('/')) { if (s === '..') parts.pop(); else if (s && s !== '.') parts.push(s) }
  const p = parts.join('/')
  const ext = ['ts', 'tsx', 'js', 'jsx', 'mjs']
  const want = [p, ...ext.map((x) => `${p}.${x}`), ...ext.map((x) => `${p}/index.${x}`)]
  for (const w of want) { const f = files.find((x) => x.name === w); if (f) return f }
  return undefined
}

const PY_SIG = /^(?:async\s+)?def\s+([A-Za-z]\w*)\s*(\([^)]*\))/

/** The Playground's Python files as completion data (same shape as pythonCompletions.json's modules), so
 * `import sha…`, `from shapes.` and `from shapes.area import …` suggest your own packages, modules and names. */
export function projectPythonModules(files = [], current = null) {
  const mods = {}
  const add = (name, doc) => (mods[name] ||= { doc, members: [] })
  const member = (mod, entry) => { if (!mods[mod].members.some((m) => m[0] === entry[0])) mods[mod].members.push(entry) }
  for (const f of files) {
    if (!f || f.name === current) continue
    const mod = pythonModuleOf(f.name)
    if (!mod) continue
    const parts = mod.split('.')
    for (let i = 1; i < parts.length; i++) {          // every folder above it is a package; its submodules are members
      const pkg = parts.slice(0, i).join('.')
      add(pkg, `Your package (${parts.slice(0, i).join('/')}/)`)
      member(pkg, [parts[i], 'm', '', `Your module ${parts.slice(0, i + 1).join('.')}`])
    }
    add(mod, `Your file ${f.name}`)
    for (const line of String(f.content || '').split('\n')) {
      const d = PY_SIG.exec(line)
      if (d) { member(mod, [d[1], 'f', d[2], '']); continue }
      const c = /^class\s+([A-Za-z]\w*)/.exec(line)
      if (c) { member(mod, [c[1], 'c', '', '']); continue }
      const v = /^([A-Za-z]\w*)\s*(?::[^=]+)?=(?!=)/.exec(line)
      if (v) member(mod, [v[1], 'v', '', ''])
    }
  }
  return mods
}

/** Modules of the Playground's other files: [{ name, module, kind, file, what }] — what auto-import can add. */
export function projectImportTable(lang, files, current) {
  const out = []
  for (const f of files || []) {
    if (!f || f.name === current) continue
    if (lang === 'python') {
      const mod = pythonModuleOf(f.name)
      if (!mod) continue
      const dot = mod.lastIndexOf('.')
      if (dot < 0) out.push({ name: mod, module: mod, kind: 'module', file: f.name, what: 'module' })
      else out.push({ name: mod.slice(dot + 1), module: mod.slice(0, dot), kind: 'from', file: f.name, what: 'module' })   // from shapes import area
      for (const e of pythonExports(f.content)) out.push({ name: e.name, module: mod, kind: 'from', file: f.name, what: e.kind })
    } else if ((lang === 'javascript' || lang === 'typescript') && /\.(m?js|ts)$/.test(f.name)) {
      const spec = jsSpecifier(lang, current || (lang === 'typescript' ? 'main.ts' : 'main.mjs'), f.name)
      for (const e of jsExports(f.content)) out.push({ name: e.name, module: spec, kind: 'from', file: f.name, what: e.kind })
    }
  }
  return out
}

/** The import line that uses a project file from `current`, for the file explorer's "Copy import" / hint:
 * python `from shapes.area import square` (or `import shapes.area`), JS `import { add } from './lib/math.js'`,
 * bash `source ./lib/greet.sh`. `name` = one exported name (optional). */
export function importLineFor(lang, current, path, name = null) {
  if (lang === 'jsx' || lang === 'tsx') {                        // the React tab: esbuild finds the file without its extension
    if (path.endsWith('.css')) return `import '${jsSpecifier('javascript', current, path)}'`
    if (path.endsWith('.json')) return `import ${baseOf(path)} from '${jsSpecifier('javascript', current, path)}'`
    if (!/\.(jsx|tsx|js|ts)$/.test(path)) return null
    const spec = jsSpecifier('javascript', current, path).replace(/\.(jsx|tsx|js|ts)$/, '')
    if (name?.startsWith('default:')) return `import ${name.slice(8)} from '${spec}'`
    return name ? `import { ${name} } from '${spec}'` : `import * as ${baseOf(path)} from '${spec}'`
  }
  if (lang === 'python' || lang === 'notebook') {
    const mod = pythonModuleOf(path)
    if (!mod) return null
    return name ? `from ${mod} import ${name}` : `import ${mod}`
  }
  if (lang === 'javascript' || lang === 'typescript') {
    if (!/\.(m?js|ts)$/.test(path)) return null
    const spec = jsSpecifier(lang, current, path)
    return name ? `import { ${name} } from '${spec}'` : `import * as ${path.split('/').pop().replace(/\.\w+$/, '').replace(/[^\w$]/g, '_')} from '${spec}'`
  }
  if (lang === 'bash') {
    if (!path.endsWith('.sh')) return null
    const back = dirOf(current || '').split('/').filter(Boolean).map(() => '..')
    return `source ${back.length ? back.join('/') : '.'}/${path}`
  }
  return null
}

/** The names a project file exports (functions, classes, values) for the explorer's import menu. */
export function fileExports(lang, file) {
  if (!file) return []
  if (lang === 'jsx' || lang === 'tsx') {
    if (!/\.(jsx|tsx|js|ts)$/.test(file.name)) return []
    const code = String(file.content || '')
    const d = /^\s*export\s+default\s+(?:async\s+)?(?:function\*?|class)\s+([A-Za-z_$][\w$]*)/m.exec(code) || /^\s*export\s+default\s+([A-Za-z_$][\w$]*)\s*;?\s*$/m.exec(code)
    const named = jsExports(code)
    const fallback = file.name.split('/').pop().replace(/\.\w+$/, '').replace(/[^\w$]/g, '_')
    const hasDefault = d || /^\s*export\s+default\b/m.test(code)
    return [...(hasDefault ? [{ name: `default:${d ? d[1] : fallback}`, kind: 'default export' }] : []), ...named]
  }
  if (lang === 'python' || lang === 'notebook') return file.name.endsWith('.py') ? pythonExports(file.content) : []
  if (lang === 'javascript' || lang === 'typescript') return /\.(m?js|ts)$/.test(file.name) ? jsExports(file.content) : []
  if (lang === 'bash') return [...String(file.content || '').matchAll(/^(?:function\s+)?([A-Za-z_][\w-]*)\s*\(\)\s*\{?/gm)].map((m) => ({ name: m[1], kind: 'function' }))
  return []
}

/** The edit adding `entry`'s import to `code` in `lang`. */
export const addImport = (lang, code, entry) => (lang === 'python' ? addPythonImport(code, entry) : addJsImport(code, entry))
export const importText = (lang, entry) => (lang === 'python' ? pythonImportText(entry) : jsImportText(entry))
export const boundNames = (lang, code) => (lang === 'python' ? pythonBoundNames(code) : jsBoundNames(code))

/** The edit adding a whole import line (the file explorer's "Import into …"): under the file's other imports, or
 * after its opening comments / docstring / shebang. null when the line is already there. */
export function insertImportLine(lang, code, line) {
  const lines = code.split('\n')
  if (lines.some((l) => l.trim() === line)) return null
  const isImport = lang === 'python' ? (l) => /^(import|from)\s/.test(l)
    : lang === 'bash' ? (l) => /^(source|\.)\s/.test(l)
      : (l) => /^import[\s{*'"]/.test(l)
  const isHeader = (l) => /^\s*$/.test(l) || /^\s*(#|\/\/|\/\*|\*)/.test(l) || (lang === 'bash' && /^set\s/.test(l)) || /^['"]use strict['"]/.test(l)
  let lastImport = -1
  let opening = -1                             // the last line of the comments / docstring at the very top
  let inDoc = null
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    if (inDoc) { if (l.includes(inDoc)) { inDoc = null; if (lastImport < 0) opening = i } continue }
    if (lang === 'python' && /^\s*("""|''')/.test(l) && lastImport < 0) {
      const q = l.trim().slice(0, 3)
      if (l.trim().length < 6 || !l.trim().endsWith(q)) inDoc = q
      opening = i
      continue
    }
    if (isImport(l)) { lastImport = i; continue }
    if (isHeader(l)) { if (lastImport < 0 && l.trim() && opening === i - 1) opening = i; continue }
    break
  }
  const after = lastImport >= 0 ? lastImport : opening
  const at = after < 0 ? 0 : lines.slice(0, after + 1).join('\n').length + 1
  if (at > code.length) return { from: code.length, to: code.length, insert: `${code.endsWith('\n') || !code ? '' : '\n'}${line}\n` }
  const next = lines[after + 1]
  const gap = lastImport < 0 && next !== undefined && next.trim() !== '' ? '\n' : ''
  return { from: at, to: at, insert: `${after >= 0 && lastImport < 0 && lines[after].trim() ? '\n' : ''}${line}\n${gap}` }
}
