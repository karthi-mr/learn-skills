// Hover docs, like VS Code: rest the mouse on a name to see its signature and a one-line description.
//   Python: built-ins (print, len…), modules and their members (math.sqrt, np.mean, after `import numpy as np` or
//           `from collections import Counter`), and your own functions and classes (with their docstring) — in this
//           file or another file of the Playground.
//   JavaScript / TypeScript: common globals (console.log, Math.max, JSON.parse…), Node built-ins you can import, and
//           your own functions and classes (with their /** JSDoc */) — in this file or another one.
// Pure functions of (code, position, data) → tested in Node (hoverDocs.test.mjs).
import { resolveJsSpecifier, resolvePythonModule } from './autoImport.js'
import { importedDeclarations, typeBefore } from './jsComplete.js'
import { jsMemberDoc } from './jsDocs.js'

/** The dotted name under `pos`: { from, to, name, base } — base is what comes before the last dot ('np', 'os.path'). */
export function wordAt(code, pos) {
  const isW = (c) => c !== undefined && /[\w$]/.test(c)
  let s = pos
  let e = pos
  while (isW(code[s - 1])) s--
  while (isW(code[e])) e++
  if (s === e || /^\d/.test(code.slice(s, e))) return null
  let b = s
  while (code[b - 1] === '.' && isW(code[b - 2])) { b -= 1; while (isW(code[b - 1])) b-- }
  const full = code.slice(b, e)
  const name = code.slice(s, e)
  return { from: s, to: e, name, base: b < s ? full.slice(0, full.length - name.length - 1) : null }
}

// ---------------------------------------------------------------- Python
function pyImports(code) {
  const alias = {}            // local name → module          (import numpy as np · import math)
  const from = {}             // local name → [module, name]  (from collections import Counter as C)
  for (const raw of code.split('\n')) {
    const t = raw.replace(/#.*$/, '').trim()
    let m = /^import\s+(.+)$/.exec(t)
    if (m) for (const part of m[1].split(',')) { const p = /^([\w.]+)(?:\s+as\s+(\w+))?$/.exec(part.trim()); if (p) alias[p[2] || p[1]] = p[1] }
    m = /^from\s+([\w.]+)\s+import\s+(.+)$/.exec(t)
    if (m) for (const part of m[2].replace(/[()]/g, '').split(',')) { const p = /^(\w+)(?:\s+as\s+(\w+))?$/.exec(part.trim()); if (p) from[p[2] || p[1]] = [m[1], p[1]] }
  }
  return { alias, from }
}

/** The docstring that starts at line `at` (an index in `lines`), cleaned like Python's inspect.cleandoc: the
 * common indent removed, blank lines at the ends dropped. '' when the line doesn't start one. */
export function docstringAt(lines, at) {
  const first = (lines[at] || '').trim()
  const m = /^[rRuUbB]{0,2}("""|'''|"|')/.exec(first)
  if (!m) return ''
  const q = m[1]
  const rest = first.slice(m[0].length)
  const end = rest.indexOf(q)
  if (end >= 0) return rest.slice(0, end).trim()                 // all on one line
  if (q.length === 1) return ''
  const body = [rest]
  for (let i = at + 1; i < lines.length && i < at + 400; i++) {
    const k = lines[i].indexOf(q)
    if (k >= 0) { body.push(lines[i].slice(0, k)); break }
    body.push(lines[i])
  }
  const indents = body.slice(1).filter((l) => l.trim()).map((l) => /^[ \t]*/.exec(l)[0].length)
  const cut = indents.length ? Math.min(...indents) : 0
  const out = [body[0].trim(), ...body.slice(1).map((l) => l.slice(cut).trimEnd())]
  while (out.length && !out[0]) out.shift()
  while (out.length && !out[out.length - 1]) out.pop()
  return out.join('\n')
}

/** A def / class in Python code: its header and its whole docstring. */
export function pythonDefinition(code, name) {
  const lines = code.split('\n')
  const re = new RegExp(`^(\\s*)((?:async\\s+)?def\\s+${name}\\s*\\(|class\\s+${name}\\b)`)
  for (let i = 0; i < lines.length; i++) {
    const m = re.exec(lines[i])
    if (!m) continue
    let header = lines[i].trim()
    let j = i
    while (!/:\s*(#.*)?$/.test(header) && j + 1 < lines.length && j - i < 6) { j++; header += ' ' + lines[j].trim() }
    header = header.replace(/:\s*(#.*)?$/, '')
    return { code: header, doc: docstringAt(lines, j + 1) }
  }
  return null
}

/** A method of your own class: its header ("def greet(self, to: str) -> str") and whole docstring, or null. */
export function pythonMember(code, cls, name) {
  const lines = code.split('\n')
  const start = lines.findIndex((l) => new RegExp(`^\\s*class\\s+${cls}\\b`).test(l))
  if (start < 0) return null
  const base = /^\s*/.exec(lines[start])[0].length
  const re = new RegExp(`^(\\s*)(?:async\\s+)?def\\s+${name}\\s*\\(`)
  let level = null                                       // the indent of the class body
  for (let i = start + 1; i < lines.length; i++) {
    const t = lines[i]
    if (!t.trim() || /^\s*#/.test(t)) continue
    const ind = /^\s*/.exec(t)[0].length
    if (ind <= base) break                               // the class ended
    if (level == null) level = ind
    const m = re.exec(t)
    if (!m || m[1].length !== level) continue
    let header = t.trim()
    let j = i
    while (!/:\s*(#.*)?$/.test(header) && j + 1 < lines.length && j - i < 12) { j++; header += ' ' + lines[j].trim() }
    header = header.replace(/:\s*(#.*)?$/, '').replace(/\(\s+/, '(').replace(/,\s*\)/, ')')
    const deco = i > 0 ? lines[i - 1].trim() : ''
    return { code: header, doc: docstringAt(lines, j + 1), isStatic: deco === '@staticmethod', isClassMethod: deco === '@classmethod' }
  }
  return null
}

/** The class of `name` at `pos`: p = Person(…) · p: Person · self (inside a class) → 'Person', or null. */
export function pythonClassOf(code, name, pos = code.length) {
  if (name === 'self' || name === 'cls') {
    const before = code.slice(0, pos).split('\n')
    for (let i = before.length - 1; i >= 0; i--) {
      const m = /^(\s*)class\s+(\w+)/.exec(before[i])
      if (m) return m[2]
    }
    return null
  }
  const n = name.replace(/\$/g, '')
  const before = code.slice(0, pos)
  let cls = null
  let at = -1
  const re = new RegExp(`^\\s*${n}\\s*(?::\\s*([A-Za-z_]\\w*)\\s*)?(?:=\\s*([A-Za-z_]\\w*)\\s*\\(|$)`, 'gm')
  for (const m of before.matchAll(re)) { cls = m[1] || m[2] || cls; at = m.index }
  // an annotation anywhere on the line, a parameter's too: (filter: Annotated[FilterParams, Query()]) · t: Task | None = None
  const ann = new RegExp(`(?:^|[(,])[ \\t]*${n}[ \\t]*:[ \\t]*`, 'gm')
  for (const m of before.matchAll(ann)) {
    if (m.index < at) continue
    let depth = 0
    let end = m.index + m[0].length
    for (; end < before.length; end++) {
      const c = before[end]
      if ('([{'.includes(c)) depth++
      else if (')]}'.includes(c)) { if (depth === 0) break; depth-- }
      else if ((c === ',' || c === '=' || c === '\n') && depth === 0) break
    }
    const t = plainAnnotation(before.slice(m.index + m[0].length, end))
    if (/^[A-Za-z_]\w*$/.test(t)) cls = t
  }
  return cls && /^[A-Z]/.test(cls) || (cls && pythonDefinition(code, cls)?.code.startsWith('class ')) ? cls : null
}

// ---------------------------------------------------------------- what calling your own class takes
// pydantic models (BaseModel, SQLModel, BaseSettings), dataclasses, TypedDict and NamedTuple get their __init__ from
// their fields, like Pylance shows it: the parents' fields first (a field redefined keeps its place), then the class's
// own; `Field(default=…)`, `Field(None)`, `default_factory=list` give defaults, `Field(...)` / no value is required.
const MODEL_BASES = /^(?:BaseModel|SQLModel|BaseSettings|RootModel|GenericModel|TypedDict|NamedTuple)$/
const KEYWORD_ONLY = /^(?:BaseModel|SQLModel|BaseSettings|RootModel|GenericModel|TypedDict)$/
const TRIPLE = /("""|''')/

// split "a, b=(1, 2), c" at top-level commas
function splitArgs(text) {
  const out = []
  let depth = 0
  let cur = ''
  let q = null
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) { cur += c; if (c === '\\') cur += text[++i] ?? ''; else if (c === q) q = null; continue }
    if (c === '"' || c === "'") { q = c; cur += c; continue }
    if ('([{'.includes(c)) depth++
    else if (')]}'.includes(c)) depth--
    if (c === ',' && depth === 0) { out.push(cur.trim()); cur = '' } else cur += c
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}
// the index of the top-level `=` of an assignment ("x: int = 3"): not `==`, `<=`, or one inside brackets / strings
function assignAt(text) {
  let depth = 0
  let q = null
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) { if (c === '\\') i++; else if (c === q) q = null; continue }
    if (c === '"' || c === "'") q = c
    else if ('([{'.includes(c)) depth++
    else if (')]}'.includes(c)) depth--
    else if (c === '=' && depth === 0 && text[i + 1] !== '=' && !'=!<>'.includes(text[i - 1])) return i
  }
  return -1
}
const shorten = (v) => (v.length > 40 ? `${v.slice(0, 37)}…` : v)

// "Field(default=None, max_length=500)" → { default: 'None' } · "Field(max_length=5)" → required · field(init=False) → skip
function fieldValue(value) {
  const v = value.trim()
  const call = /^(?:[\w.]*\.)?(Field|field|PrivateAttr)\s*\(([\s\S]*)\)$/.exec(v)
  if (!call) return { default: shorten(v) }
  if (call[1] === 'PrivateAttr') return { skip: true }
  const kw = {}
  const pos = []
  for (const a of splitArgs(call[2])) { const k = /^(\w+)\s*=(?!=)\s*([\s\S]+)$/.exec(a); if (k) kw[k[1]] = k[2].trim(); else pos.push(a) }
  if (kw.init === 'False') return { skip: true }
  const out = { alias: kw.alias ? kw.alias.replace(/^['"]|['"]$/g, '') : null }
  const def = kw.default ?? (call[1] === 'Field' ? pos[0] : undefined)
  if (def !== undefined && !['...', 'Ellipsis', 'PydanticUndefined'].includes(def)) return { ...out, default: shorten(def) }
  if (kw.default_factory) return { ...out, default: /^[\w.]+$/.test(kw.default_factory) ? `${kw.default_factory}()` : '…' }
  return out
}

/** A class in `code`, or else in one of `files`: { src, lines, at, indent } or null */
function findClass(code, name, files = []) {
  const re = new RegExp(`^([ \\t]*)class\\s+${name}\\b`)
  for (const src of [code, ...files.map((f) => f.content || '')]) {
    const lines = src.split('\n')
    const at = lines.findIndex((l) => re.test(l))
    if (at >= 0) return { src, lines, at, indent: re.exec(lines[at])[1].length }
  }
  return null
}

// a class's bases, decorators, docstring, fields and whether it has an __init__ of its own
function classParts(found) {
  const { lines, at, indent } = found
  let header = lines[at].trim()
  let j = at
  while (!/:\s*(#.*)?$/.test(header) && j + 1 < lines.length && j - at < 8) { j++; header += ' ' + lines[j].trim() }
  const inner = /^class\s+\w+\s*(?:\[[^\]]*\])?\s*\(([\s\S]*)\)\s*:/.exec(header)?.[1] || ''
  const bases = splitArgs(inner).filter((b) => !/^\w+\s*=/.test(b))           // not table=True, metaclass=…
  const decorators = []
  for (let i = at - 1; i >= 0 && /^\s*@/.test(lines[i]); i--) decorators.push(lines[i].trim())
  const fields = []
  let hasInit = false
  let level = null
  let inDoc = null                                         // inside a triple-quoted string (a docstring)
  for (let i = j + 1; i < lines.length; i++) {
    const t = lines[i]
    if (inDoc) { if (t.split(inDoc).length % 2 === 0) inDoc = null; continue }
    if (!t.trim() || /^\s*#/.test(t)) continue
    const ind = /^\s*/.exec(t)[0].length
    if (ind <= indent) break                               // the class ended
    if (level == null) level = ind
    const quote = TRIPLE.exec(t)?.[1]
    if (quote && t.split(quote).length % 2 === 0) { inDoc = quote; continue }
    if (ind !== level) continue
    if (/^\s*(?:async\s+)?def\s+__init__\s*\(/.test(t)) hasInit = true
    const m = /^\s*([A-Za-z_]\w*)\s*:(?!=)\s*(.*)$/.exec(t)
    if (!m) continue
    let rest = m[2]
    let depth = (rest.match(/[([{]/g) || []).length - (rest.match(/[)\]}]/g) || []).length
    for (let k = i + 1; depth > 0 && k < lines.length && k - i < 30; k++) {      // a value over several lines
      rest += ' ' + lines[k].trim()
      depth += (lines[k].match(/[([{]/g) || []).length - (lines[k].match(/[)\]}]/g) || []).length
      i = k
    }
    rest = rest.replace(/\s+#.*$/, '').trim()
    const eq = assignAt(rest)
    const annotation = (eq < 0 ? rest : rest.slice(0, eq)).trim()
    if (m[1].startsWith('_') || m[1] === 'model_config' || /^(?:typing\.)?ClassVar\b/.test(annotation)) continue
    const val = eq < 0 ? {} : fieldValue(rest.slice(eq + 1))
    let k = i + 1                                          // a docstring right below a field documents it
    while (k < lines.length && !lines[k].trim()) k++
    const doc = /^\s*[rRuU]?("|')/.test(lines[k] || '') && /^\s*/.exec(lines[k])[0].length === level ? docstringAt(lines, k) : ''
    if (!val.skip) fields.push({ name: val.alias || m[1], field: m[1], annotation, default: val.default ?? null, value: eq < 0 ? '' : rest.slice(eq + 1).trim(), doc })
  }
  return { bases, decorators, fields, hasInit, doc: docstringAt(lines, j + 1) }
}

const mergeFields = (into, more) => {
  for (const f of more) { const k = into.findIndex((x) => x.name === f.name); if (k >= 0) into[k] = f; else into.push(f) }
}

/** What calling your class takes, from its code and the code of the classes it inherits from (this file, or `files`):
 * → { sig: '(*, title: str, done: bool = False)', method: false, kind: 'pydantic model', doc } for a model / dataclass,
 *   { sig: '(self, name: str)', method: true, kind: null, doc } for a class with an __init__ (its own or a parent's),
 *   or null (a plain class, or a class that isn't in the code). */
export function pythonClassInit(code, name, files = []) {
  const seen = new Set()
  const walk = (cls, home) => {                             // → { fields, model, keywordOnly, init, doc }
    if (seen.has(cls)) return null
    seen.add(cls)
    const found = (home && findClass(home, cls)) || findClass(code, cls, files)
    if (!found) return null
    const parts = classParts(found)
    const dc = parts.decorators.find((d) => /^@(?:[\w.]*\.)?dataclass\b/.test(d))
    let model = dc ? 'dataclass' : null
    let keywordOnly = dc ? /kw_only\s*=\s*True/.test(dc) : false
    let init = null
    let doc = parts.doc
    const fields = []
    for (const b of [...parts.bases].reverse()) {           // the parents' fields come first
      const last = b.split('.').pop().replace(/\[.*$/, '')
      if (MODEL_BASES.test(last)) {
        model ||= { TypedDict: 'TypedDict', NamedTuple: 'NamedTuple', SQLModel: 'SQLModel model' }[last] || 'pydantic model'
        keywordOnly ||= KEYWORD_ONLY.test(last)
        continue
      }
      const parent = walk(last, found.src)
      if (!parent) continue
      model ||= parent.model
      keywordOnly ||= parent.keywordOnly
      init ||= parent.init
      doc ||= parent.doc
      mergeFields(fields, parent.fields)
    }
    mergeFields(fields, parts.fields)
    if (parts.hasInit) init = { src: found.src, cls }
    return { fields, model, keywordOnly, init, doc }
  }
  const info = walk(name, null)
  if (!info) return null
  if (info.init && (!info.model || info.init.cls === name)) {   // an __init__ of its own (or a plain parent's) wins
    const m = pythonMember(info.init.src, info.init.cls, '__init__')
    if (m) return { sig: m.code.replace(/^.*?\(/, '('), method: true, kind: null, doc: info.doc }
  }
  if (!info.model) return null
  const params = info.fields.map((f) => `${f.name}${f.annotation ? `: ${f.annotation}` : ''}${f.default != null ? ` = ${f.default}` : ''}`)
  return { sig: `(${info.keywordOnly && params.length ? '*, ' : ''}${params.join(', ')})`, method: false, kind: info.model, doc: info.doc }
}

// the hover card of your class: "class Task(*, title: str, …)" — what calling it takes — and its docstring (or a
// parent's); without one, what kind of class it is and what it inherits from
function classCard(def, src, name, files) {
  if (!def?.code.startsWith('class ')) return def
  const init = pythonClassInit(src, name, files)
  if (!init) return def
  const sig = init.method ? init.sig.replace(/^\(\s*self\s*,?\s*/, '(') : init.sig
  const bases = /^class\s+\w+\s*\((.*)\)\s*$/.exec(def.code)?.[1]
  const note = [init.kind && `A ${init.kind}`, bases && `${init.kind ? 'inherits' : 'Inherits'} from ${bases}`].filter(Boolean).join(' — ')
  return { ...def, code: `class ${name}${sig}`, doc: def.doc || init.doc || (note ? `${note}.` : '') }
}

/** The class an annotation names, unwrapped: "Annotated[FilterParams, Query()]" · "Optional[Task]" · "Task | None" ·
 * "'Task'" → 'FilterParams' / 'Task' (or the text as it is when there's nothing to unwrap) */
export function plainAnnotation(text) {
  let a = (text || '').trim().replace(/^["']|["']$/g, '')
  for (let i = 0; i < 4; i++) {
    let m = /^(?:typing\.|typing_extensions\.)?Annotated\[([\s\S]+)\]$/.exec(a)
    if (m) { a = splitArgs(m[1])[0] || a; continue }
    m = /^(?:typing\.)?Optional\[([\s\S]+)\]$/.exec(a)
    if (m) { a = m[1].trim(); continue }
    m = /^(?:typing\.)?Union\[([\s\S]+)\]$/.exec(a)
    if (m) { a = splitArgs(m[1]).find((x) => x !== 'None') || a; continue }
    const parts = splitTop(a, '|')
    if (parts.length > 1) { a = parts.find((x) => x !== 'None') || a; continue }
    break
  }
  return a.replace(/^["']|["']$/g, '')
}
function splitTop(text, sep) {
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

/** A field of your class (or one it inherits): "limit: int = Field(default=20, le=100, ge=1)" → { code, doc } or null */
export function pythonField(code, cls, name, files = []) {
  const seen = new Set()
  const walk = (c, home) => {
    if (seen.has(c)) return null
    seen.add(c)
    const found = (home && findClass(home, c)) || findClass(code, c, files)
    if (!found) return null
    const parts = classParts(found)
    const f = parts.fields.find((x) => x.field === name)
    if (f) return { code: `${name}: ${f.annotation}${f.value ? ` = ${f.value}` : ''}`, doc: f.doc || '', where: c }
    for (const b of parts.bases) { const hit = walk(b.split('.').pop().replace(/\[.*$/, ''), found.src); if (hit) return hit }
    return null
  }
  return walk(cls, null)
}

const memberOf = (data, mod, name) => {
  const hit = data?.modules?.[mod]?.members?.find((x) => x[0] === name)
  return hit ? { kind: hit[1], sig: hit[2], doc: hit[3] } : null
}
const KIND_WORD = { f: 'def', c: 'class', m: 'module', v: '', p: '' }
// source / name: where pythonDocs.js finds the whole docstring
const pyCard = (name, where, m) => ({
  source: where || 'builtins', name,
  code: m.kind === 'm' ? `module ${where ? `${where}.` : ''}${name}` : `${KIND_WORD[m.kind] ? `${KIND_WORD[m.kind]} ` : ''}${name}${m.sig || ''}`,
  doc: m.doc || '', where: where && where !== 'builtins' ? where : null,
})

export function pythonHover(code, pos, data, files = []) {
  const w = wordAt(code, pos)
  if (!w) return null
  const { alias, from } = pyImports(code)
  if (w.base) {
    const head = w.base.split('.')[0]
    const mod = alias[head] ? [alias[head], ...w.base.split('.').slice(1)].join('.') : w.base
    const m = memberOf(data, mod, w.name)
    if (m) return { ...pyCard(w.name, mod, m), from: w.from, to: w.to }
    // module.function from another Playground file (import utils · utils.add)
    const file = resolvePythonModule(mod, files)
    const def = file && classCard(pythonDefinition(file.content, w.name), file.content, w.name, files)
    return def ? { ...def, where: file.name, from: w.from, to: w.to } : null
  }
  const own = classCard(pythonDefinition(code, w.name), code, w.name, files)
  if (own) return { ...own, from: w.from, to: w.to }
  if (from[w.name]) {
    const [mod, real] = from[w.name]
    const m = memberOf(data, mod, real)
    if (m) return { ...pyCard(real, mod, m), from: w.from, to: w.to }
    const file = resolvePythonModule(mod, files)
    const def = file && classCard(pythonDefinition(file.content, real), file.content, real, files)
    if (def) return { ...def, where: file.name, from: w.from, to: w.to }
  }
  if (alias[w.name] && data?.modules?.[alias[w.name]]) return { code: `module ${alias[w.name]}`, doc: data.modules[alias[w.name]].doc || '', source: alias[w.name], name: '', from: w.from, to: w.to }
  const b = memberOf(data, 'builtins', w.name)
  if (b) return { ...pyCard(w.name, null, b), from: w.from, to: w.to }
  return null
}

// ---------------------------------------------------------------- JavaScript / TypeScript
const JS_DOCS = {
  'console.log': ['console.log(...data)', 'Prints values to the output, separated by spaces.'],
  'console.error': ['console.error(...data)', 'Prints values to the error output (stderr).'],
  'console.table': ['console.table(data)', 'Prints an array or object as a table.'],
  'console.time': ['console.time(label?)', 'Starts a timer; console.timeEnd(label) prints how long it ran.'],
  'Math.max': ['Math.max(...values: number[]): number', 'The largest of the numbers (-Infinity for none).'],
  'Math.min': ['Math.min(...values: number[]): number', 'The smallest of the numbers (Infinity for none).'],
  'Math.round': ['Math.round(x: number): number', 'Rounds to the nearest integer (.5 rounds up).'],
  'Math.floor': ['Math.floor(x: number): number', 'Rounds down to an integer.'],
  'Math.ceil': ['Math.ceil(x: number): number', 'Rounds up to an integer.'],
  'Math.random': ['Math.random(): number', 'A random number from 0 (inclusive) to 1 (exclusive).'],
  'Math.abs': ['Math.abs(x: number): number', 'The absolute value.'],
  'Math.sqrt': ['Math.sqrt(x: number): number', 'The square root.'],
  'JSON.parse': ['JSON.parse(text: string, reviver?): any', 'Turns JSON text into a value. Throws SyntaxError on bad JSON.'],
  'JSON.stringify': ['JSON.stringify(value, replacer?, space?): string', 'Turns a value into JSON text; `space` indents it.'],
  'Object.keys': ['Object.keys(obj): string[]', "The object's own enumerable property names."],
  'Object.values': ['Object.values(obj): any[]', "The object's own enumerable property values."],
  'Object.entries': ['Object.entries(obj): [string, any][]', '[key, value] pairs of the object.'],
  'Object.fromEntries': ['Object.fromEntries(entries): object', 'Builds an object from [key, value] pairs.'],
  'Object.assign': ['Object.assign(target, ...sources)', 'Copies properties onto target and returns it.'],
  'Object.freeze': ['Object.freeze(obj)', 'Makes the object read-only (shallow).'],
  'Array.from': ['Array.from(iterable, mapFn?): any[]', 'A new array from an iterable or array-like value.'],
  'Array.isArray': ['Array.isArray(value): boolean', 'true when the value is an array.'],
  'Promise.all': ['Promise.all(promises): Promise<any[]>', 'Waits for all; rejects as soon as one rejects.'],
  'Promise.allSettled': ['Promise.allSettled(promises)', "Waits for all, never rejects: each result's status says how it ended."],
  'Promise.race': ['Promise.race(promises)', 'Settles like the first promise to settle.'],
  'Promise.resolve': ['Promise.resolve(value)', 'A promise already fulfilled with value.'],
  'Number.isInteger': ['Number.isInteger(value): boolean', 'true for whole numbers.'],
  'Number.parseFloat': ['Number.parseFloat(text): number', 'Reads a decimal number from the start of the text.'],
  parseInt: ['parseInt(text: string, radix?: number): number', 'Reads an integer from the start of the text (NaN if none).'],
  parseFloat: ['parseFloat(text: string): number', 'Reads a decimal number from the start of the text.'],
  setTimeout: ['setTimeout(fn, ms?, ...args): Timeout', 'Calls fn once after ms milliseconds.'],
  setInterval: ['setInterval(fn, ms?, ...args): Timeout', 'Calls fn every ms milliseconds until clearInterval.'],
  structuredClone: ['structuredClone(value)', 'A deep copy of the value.'],
  fetch: ['fetch(url, options?): Promise<Response>', 'Makes an HTTP request (no network in the sandbox).'],
  String: ['String(value?: any): string', 'Converts a value to a string.'],
  Number: ['Number(value?: any): number', 'Converts a value to a number (NaN if it is not one).'],
  Boolean: ['Boolean(value?: any): boolean', 'true for truthy values.'],
  isNaN: ['isNaN(value): boolean', 'true when the value converts to NaN.'],
}
const NODE_DOCS = {
  readFileSync: ['readFileSync(path, encoding?): string | Buffer', 'Reads a whole file. readFileSync(0, "utf8") reads the program input (stdin).'],
  writeFileSync: ['writeFileSync(path, data)', 'Writes (replaces) a file.'],
  existsSync: ['existsSync(path): boolean', 'true when the path exists.'],
  readdirSync: ['readdirSync(path): string[]', 'The names in a folder.'],
  join: ['join(...parts): string', 'Joins path segments with the right separator.'],
  basename: ['basename(path, ext?): string', 'The last part of a path.'],
  randomUUID: ['randomUUID(): string', 'A random UUID (v4).'],
  createInterface: ['createInterface({ input, output })', 'Reads input line by line (readline).'],
}

/** Docs of a JS global ('Math.max', 'parseInt') → { code, doc } or null (completion details use it). */
export const jsGlobalDoc = (key) => (Object.prototype.hasOwnProperty.call(JS_DOCS, key) ? { code: JS_DOCS[key][0], doc: JS_DOCS[key][1] } : null)

/** A JSDoc comment's lines (the `*` margin already gone, indents kept) → text for lib/docstring.js: the
 * description as written, then one line per tag — "@param name {type} — what it is", "@returns {type} — …" — and
 * each @example with its code lines as they are (they become separate highlighted cards). */
export function jsDocText(lines) {
  const desc = []
  const tags = []
  let cur = null                                     // the tag that continuation lines belong to
  let example = null
  const link = (t) => t.replace(/\{@link(?:code|plain)?\s+([^}|\s]+)(?:[|\s]+([^}]*))?\}/g, (_m, a, b) => (b ? `${b} (\`${a}\`)` : `\`${a}\``))
  // a one-line comment may hold tags too: /** Says hi. @param {string} to - who */
  const all = lines.flatMap((l) => (/\S\s+@(param|returns?|throws|example|arg|argument|type|see|deprecated)\b/.test(l) && !example ? l.split(/\s+(?=@\w)/) : [l]))
  for (const raw of all) {
    const l = raw.replace(/\s+$/, '')
    const t = l.trim()
    if (example && !/^@\w/.test(t)) { example.push(l); continue }
    if (/^@\w/.test(t)) {
      example = null
      const m = /^@(\w+)\s*(?:\{([^}]*)\}\s*)?(.*)$/.exec(t)
      const [, tag, type = '', rest0] = m
      let rest = link(rest0 || '')
      if (tag === 'example') {
        example = []
        tags.push({ example, caption: rest })
        cur = null
        continue
      }
      if (/^(param|arg|argument|prop|property)$/.test(tag)) {
        const p = /^(\[[^\]]+\]|[\w$.]+)\s*(?:-\s*)?(.*)$/.exec(rest)
        if (p) {
          const opt = /^\[([^=\]]+)(?:=([^\]]*))?\]$/.exec(p[1])
          const name = opt ? opt[1].trim() : p[1]
          const kind = [type, opt ? (opt[2] != null ? `optional, default ${opt[2].trim()}` : 'optional') : ''].filter(Boolean).join(', ')
          rest = `${name}${kind ? ` {${kind}}` : ''}${p[2] ? ` — ${p[2]}` : ''}`
        }
        cur = { text: `@${tag} ${rest}` }
      } else if (/^(returns?|throws?|exception|yields?)$/.test(tag)) {
        rest = rest.replace(/^-\s*/, '')
        cur = { text: `@${tag === 'throw' ? 'throws' : tag}${type ? ` {${type}}` : ''}${rest ? ` — ${rest}` : ''}` }
      } else cur = { text: `@${tag}${type ? ` {${type}}` : ''}${rest ? ` ${rest}` : ''}` }
      tags.push(cur)
    } else if (cur && t) cur.text += ` ${link(t)}`
    else if (!tags.length) { cur = null; desc.push(link(l)) }
  }
  while (desc.length && !desc[desc.length - 1].trim()) desc.pop()
  while (desc.length && !desc[0].trim()) desc.shift()
  const out = [desc.join('\n')]
  const tagText = []
  for (const tg of tags) {
    if (tg.example) {
      while (tg.example.length && !tg.example[tg.example.length - 1].trim()) tg.example.pop()
      tagText.push(`@example${tg.caption ? ` ${tg.caption}` : ''}`, ...tg.example)
    } else tagText.push(tg.text)
  }
  if (tagText.length) out.push(tagText.join('\n'))
  return out.filter(Boolean).join('\n\n')
}

// the JSDoc comment that ends on the line above `i` → its text for docstring.js ('' when there is none)
function jsDocAbove(lines, i) {
  let j = i - 1
  while (j >= 0 && /^\s*@\w+/.test(lines[j]) && !/\*\//.test(lines[j])) j--       // decorators between comment and code
  if (j < 0 || !/\*\/\s*$/.test(lines[j])) return ''
  const block = []
  while (j >= 0 && !/\/\*\*/.test(lines[j])) { block.unshift(lines[j]); j-- }
  if (j < 0) return ''
  block.unshift(lines[j])
  const body = block.join('\n').replace(/^\s*\/\*\*\s?/, '').replace(/\s*\*\/\s*$/, '').split('\n').map((l) => l.replace(/^\s*\* ?/, ''))
  return jsDocText(body)
}

// The header that starts on line i, its parameter list joined when it spans lines: "function add(a, b = 2)"
function headerFrom(lines, i) {
  let text = lines[i].trim()
  let depth = 0
  const count = (t) => { for (const c of t.replace(/(['"`])(?:\\.|(?!\1).)*\1/g, '')) { if ('(['.includes(c)) depth++; else if (')]'.includes(c)) depth-- } }
  count(text)
  for (let j = i + 1; depth > 0 && j < lines.length && j - i < 40; j++) {
    const t = lines[j].trim()
    count(t)
    text += (/[([]$/.test(text) || /^[)\]]/.test(t) ? '' : ' ') + t
  }
  return text.replace(/,\s*\)/, ')')
}

const reName = (name) => name.replace(/\$/g, '\\$')

/** A function / class / const arrow function in JS/TS code: header and its JSDoc comment. A class also gets
 * `ctor`: "Person(name, age)" — the signature `new Person(…)` takes, with the constructor's own JSDoc. */
export function jsDefinition(code, name) {
  const lines = code.split('\n')
  const n = reName(name)
  const re = new RegExp(`^\\s*(?:export\\s+)?(?:default\\s+)?(?:declare\\s+)?(?:abstract\\s+)?(?:(?:async\\s+)?function\\*?\\s+${n}\\s*[(<]|class\\s+${n}\\b|(?:const|let|var)\\s+${n}\\s*(?::[^=]+)?=\\s*(?:async\\s*)?(?:function\\b|\\(|[\\w$]+\\s*=>|<)|(?:interface|type)\\s+${n}\\b)`)
  for (let i = 0; i < lines.length; i++) {
    if (!re.test(lines[i])) continue
    let header = headerFrom(lines, i).replace(/^export\s+(default\s+)?/, '')
    if (!/^(declare\s+)?(interface|type)\s/.test(header)) header = header.replace(/\s*\{[^{}]*\}?\s*$/, '')      // the body of a one-line function
    if (/=>/.test(header) || /^(const|let|var)\s/.test(header)) header = header.replace(/\s*=>\s*.*$/, ' => …')
    const doc = jsDocAbove(lines, i)
    const out = { code: header.replace(/\s*\{\s*$/, ''), doc }
    if (/^(abstract\s+)?class\s/.test(header)) {
      const ctor = jsMember(code, name, 'constructor')
      out.ctor = { code: ctor ? `${name}${ctor.params}` : `${name}()`, doc: ctor?.doc || doc }
    }
    return out
  }
  return null
}

// The body of class `cls` → the line range of its top level ([first, last] line indexes), or null
function classLines(lines, cls) {
  const re = new RegExp(`^\\s*(?:export\\s+)?(?:default\\s+)?(?:abstract\\s+)?class\\s+${reName(cls)}\\b`)
  const start = lines.findIndex((l) => re.test(l))
  if (start < 0) return null
  let depth = 0
  let opened = false
  for (let i = start; i < lines.length; i++) {
    for (const c of lines[i].replace(/(['"`])(?:\\.|(?!\1).)*\1/g, '').replace(/\/\/.*$/, '')) {
      if (c === '{') { depth++; opened = true } else if (c === '}') depth--
    }
    if (opened && depth <= 0) return [start, i]
  }
  return [start, lines.length - 1]
}

/** A field of your interface / class / type / JSDoc @typedef `cls`: { code: "limit: number = 20", doc, where } — the
 * declaration and the comment above it; a field it inherits (`extends Base`) says where it comes from. */
export function jsField(code, cls, name, seen = new Set()) {
  if (seen.has(cls) || seen.size > 10) return null
  seen.add(cls)
  const lines = code.split('\n')
  const head = new RegExp(`^\\s*(?:export\\s+)?(?:default\\s+)?(?:declare\\s+)?(?:abstract\\s+)?(interface|class|type)\\s+${reName(cls)}\\b`)
  const start = lines.findIndex((l) => head.test(l))
  if (start < 0) {                                       // /** @typedef {Object} Cls  @property {T} name  description */
    const td = new RegExp(`/\\*\\*(?:(?!\\*/)[\\s\\S])*@typedef\\s+\\{[^}]*\\}\\s+${reName(cls)}\\b(?:(?!\\*/)[\\s\\S])*\\*/`).exec(code)
    const p = td && new RegExp(`@prop(?:erty)?\\s+\\{([^}]*)\\}\\s+\\[?${reName(name)}(?:=([^\\]]*))?\\]?\\s*(?:-\\s*)?([^\\n*]*)`).exec(td[0])
    return p ? { code: `${name}: ${p[1].trim()}${p[2] ? ` = ${p[2].trim()}` : ''}`, doc: p[3].trim(), where: cls } : null
  }
  let depth = 0
  let opened = false
  // the whole name (`id` isn't `idx`), then its type / value / end: `id: string`, `id?: T`, `id = 1`, `id;`
  const field = new RegExp(`^\\s*(?:(?:public|private|protected|readonly|static|declare|override)\\s+)*['"]?${reName(name)}(?![\\w$])['"]?\\s*[?!]?\\s*(?:[:=;,]|$)`)
  const isMethod = (t) => new RegExp(`^\\s*${reName(name)}\\s*[(<]`).test(t)
  const tidy = (t) => t.trim().replace(/^(?:(?:public|private|protected|static|declare|override)\s+)+/, '').replace(/[;,]\s*$/, '')
  // fields on the declaration's own line: interface Props { label: string; onClick?: () => void }
  const sameLine = lines[start].replace(/\/\/.*$/, '')
  const brace = sameLine.indexOf('{')
  if (brace >= 0) {
    let d = 0
    let part = ''
    for (const c of `${sameLine.slice(brace + 1)};`) {
      if ('([{<'.includes(c)) d++
      else if (')]}>'.includes(c) && !(c === '>' && part.endsWith('='))) { if (d === 0) break; d-- }   // the closing } ends it
      if ((c === ';' || c === ',') && d === 0) {
        if (field.test(part) && !isMethod(part)) return { code: tidy(part), doc: '', where: cls }
        part = ''
      } else part += c
    }
    if (part.trim() && field.test(part) && !isMethod(part)) return { code: tidy(part), doc: '', where: cls }
  }
  for (let i = start; i < lines.length; i++) {
    const text = lines[i].replace(/(['"`])(?:\\.|(?!\1).)*\1/g, '""').replace(/\/\/.*$/, '')
    const top = depth === 1
    if (opened && top && field.test(lines[i]) && !isMethod(lines[i])) {
      return { code: tidy(lines[i]), doc: jsDocAbove(lines, i), where: cls }
    }
    for (const c of text) { if (c === '{') { depth++; opened = true } else if (c === '}') depth-- }
    if (opened && depth <= 0) {
      const ext = /\bextends\s+([A-Za-z_$][\w$]*)/.exec(lines.slice(start, i + 1).join(' ').split('{')[0])
      const up = ext && jsField(code, ext[1], name, seen)
      return up ? { ...up, where: `${cls} (from ${up.where})` } : null
    }
  }
  return null
}

/** A method (or the constructor) of class `cls` in `code`: { code: "Person.greet(to)", params: "(to)", doc }. */
export function jsMember(code, cls, name) {
  const lines = code.split('\n')
  const range = classLines(lines, cls)
  if (!range) return null
  const at = lines[range[0]].indexOf('{')                   // members on the class line itself: class P { constructor(n) {} }
  if (at >= 0) lines[range[0]] = lines[range[0]].slice(at + 1)
  range[0] -= 1
  const re = new RegExp(`^\\s*(?:(?:public|private|protected|static|async|override|readonly|get|set)\\s+)*\\*?${reName(name)}\\s*(?:<[^>]*>)?\\s*\\(`)
  const arrow = new RegExp(`^\\s*(?:(?:public|private|protected|static|readonly)\\s+)*${reName(name)}\\s*(?::[^=]+)?=\\s*(?:async\\s*)?\\(`)
  for (let i = range[0] + 1; i <= range[1]; i++) {
    if (!re.test(lines[i]) && !arrow.test(lines[i])) continue
    const header = headerFrom(lines, i)
    const open = header.indexOf('(', header.indexOf(name) + name.length)
    let depth = 0
    let close = -1
    for (let k = open; k < header.length; k++) {
      if (header[k] === '(') depth++
      else if (header[k] === ')' && --depth === 0) { close = k; break }
    }
    const params = header.slice(open, close + 1)
    const ret = /^\s*:\s*([^{=]+?)\s*(?:\{|=>|$)/.exec(header.slice(close + 1))?.[1] || ''
    const isStatic = /^\s*(?:\w+\s+)*static\s/.test(lines[i])
    return { code: `${name === 'constructor' ? `constructor` : `${cls}.${name}`}${params}${ret ? `: ${ret}` : ''}`, params, doc: jsDocAbove(lines, i), isStatic }
  }
  return null
}

export function jsHover(code, pos, files = [], current = null) {
  const w = wordAt(code, pos)
  if (!w) return null
  const key = w.base ? `${w.base}.${w.name}` : w.name
  if (JS_DOCS[key]) return { code: JS_DOCS[key][0], doc: JS_DOCS[key][1], from: w.from, to: w.to }
  // x.method — a method of your own class, or of a built-in type ('text'.split, items.map, ages.get…)
  if (code[w.from - 1] === '.') {
    const extra = importedDeclarations(code, files, current)               // types imported from your other files
    const t = typeBefore(code.slice(0, w.from), code, extra)
    if (t?.cls) {
      const all = extra ? `${code}\n${extra}` : code
      const m = jsMember(all, t.cls, w.name)
      if (m) return { code: m.code, doc: m.doc, from: w.from, to: w.to, method: true }
      const f = jsField(all, t.cls, w.name)                                  // filter.limit → "limit: number = 20"
      return f ? { ...f, from: w.from, to: w.to } : null
    }
    if (t?.type) {
      const d = jsMemberDoc(t.type, w.name)
      return d ? { ...d, from: w.from, to: w.to, method: true } : null
    }
    if (w.base && /^[A-Z]/.test(w.base) && !w.base.includes('.')) {         // a static method: Person.create(…)
      const m = jsMember(code, w.base, w.name)
      if (m) return { code: m.code, doc: m.doc, from: w.from, to: w.to }
    }
    return null
  }
  if (w.base) return null
  const own = jsDefinition(code, w.name)
  if (own) return { ...own, from: w.from, to: w.to }
  // imported from another Playground file or from Node
  const imp = new RegExp(`import\\s*\\{[^}]*\\b${w.name.replace(/\$/g, '\\$')}\\b[^}]*\\}\\s*from\\s*['"]([^'"]+)['"]`).exec(code)
  const def = new RegExp(`import\\s+${w.name.replace(/\$/g, '\\$')}\\s*(?:,\\s*\\{[^}]*\\})?\\s*from\\s*['"]([^'"]+)['"]`).exec(code)
  const spec = imp?.[1] || def?.[1]
  if (spec) {
    if (spec.startsWith('.')) {
      const file = resolveJsSpecifier(current || '', spec, files)
      const d = file && (jsDefinition(file.content, w.name) || (def && jsDefaultExport(file.content)))
      if (d) return { ...d, where: file.name, from: w.from, to: w.to }
    } else if (NODE_DOCS[w.name]) return { code: NODE_DOCS[w.name][0], doc: NODE_DOCS[w.name][1], where: spec, from: w.from, to: w.to }
  }
  return null
}

// `export default function name(…)` / `export default class X` → its definition
function jsDefaultExport(code) {
  const m = /^\s*export\s+default\s+(?:async\s+)?(?:function\*?|class)\s+([\w$]+)/m.exec(code)
  return m ? jsDefinition(code, m[1]) : null
}
