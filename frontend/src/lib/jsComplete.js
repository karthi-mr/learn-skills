// JavaScript / TypeScript suggestions for typed variables: after `const n: string = …` (or `let n = 'text'`,
// `function f(items: number[])`, `const m = new Map()`…), typing `n.` lists String's methods, `items.` Array's, and so
// on. Members come from the running JavaScript engine's own prototypes, so they're always real.
// Pure functions of (code, text before the cursor) → testable in Node; the CodeMirror adapter is at the bottom.

import { resolveJsSpecifier } from './autoImport.js'

const PROTOS = {
  String: String.prototype, Number: Number.prototype, Boolean: Boolean.prototype, BigInt: BigInt.prototype,
  Array: Array.prototype, Map: Map.prototype, Set: Set.prototype, WeakMap: WeakMap.prototype, WeakSet: WeakSet.prototype,
  Date: Date.prototype, RegExp: RegExp.prototype, Promise: Promise.prototype, Error: Error.prototype, Function: Function.prototype,
  Object: Object.prototype,
}
const STATIC = { Math, JSON, Object, Array, Number, String, Promise, Date, Reflect, Intl, console }

const memo = {}
/** [{ label, type: 'method' | 'property', detail }] for a type name like 'String' */
export function membersOf(type) {
  if (memo[type]) return memo[type]
  const proto = PROTOS[type]
  if (!proto) return []
  const seen = new Set()
  const out = []
  for (let p = proto; p && p !== (type === 'Object' ? null : Object.prototype); p = Object.getPrototypeOf(p)) {
    for (const name of Object.getOwnPropertyNames(p)) {
      if (seen.has(name) || name === 'constructor' || name.startsWith('__')) continue
      seen.add(name)
      let kind = 'property'
      try {
        const d = Object.getOwnPropertyDescriptor(p, name)
        if (typeof d?.value === 'function') kind = 'method'
      } catch { /* ignore */ }
      out.push({ label: name, type: kind, detail: kind === 'method' ? `${type}.prototype.${name}()` : `${type} property` })
    }
  }
  memo[type] = out.sort((a, b) => a.label.localeCompare(b.label))
  return memo[type]
}

/** The type an annotation is about: `Partial<T>`, `Readonly<T>`, `Required<T>`, `NonNullable<T>`, `T | null`,
 * `T | undefined`, `(T)`, `readonly T` → T (like Python's Annotated[…] / Optional[…] / `| None`). */
export function plainType(annotation) {
  let a = String(annotation || '').trim()
  for (let k = 0; k < 6; k++) {
    const before = a
    const parts = splitTop(a.replace(/^\|/, ''), '|').filter((x) => x && !['null', 'undefined', 'void'].includes(x))
    if (parts.length === 1) a = parts[0]
    a = a.replace(/^\((.*)\)$/s, '$1').replace(/^readonly\s+(?=\w+\s*<)/, '').trim()
    const w = /^(?:Partial|Readonly|Required|NonNullable|Awaited)\s*<(.*)>$/s.exec(a)
    if (w) a = w[1].trim()
    if (a === before) break
  }
  return a
}

/** TypeScript annotation → runtime type name: 'string' → 'String', 'number[]' / 'Array<T>' → 'Array'… */
export function typeOfAnnotation(annotation) {
  let a = plainType(annotation)
  if (/\[\]$/.test(a) || /^(Readonly)?Array\s*</.test(a) || /^readonly\s+\w+\[\]$/.test(a)) return 'Array'
  const head = a.replace(/<.*$/s, '').trim()
  const map = { string: 'String', number: 'Number', boolean: 'Boolean', bigint: 'BigInt', String: 'String', Number: 'Number', Boolean: 'Boolean',
    Map: 'Map', ReadonlyMap: 'Map', Set: 'Set', ReadonlySet: 'Set', WeakMap: 'WeakMap', WeakSet: 'WeakSet', Date: 'Date', RegExp: 'RegExp',
    Promise: 'Promise', Error: 'Error', Function: 'Function', Array: 'Array', object: 'Object', Object: 'Object', Record: 'Object' }
  return map[head] || null
}

/** Initial value → runtime type name: 'text', `x`, 42, [..], new Map(), /re/, .split(), .length… */
export function typeOfValue(value, types = {}) {
  const v = value.trim().replace(/;$/, '')
  if (/^(['"`])(?:\\.|(?!\1)[^\\])*\1$/s.test(v)) return 'String'          // a whole string literal (a chain like 'a,b'.split() is handled below)
  if (/^-?(\d[\d_]*\.?\d*(e-?\d+)?|0x[\da-f]+|NaN|Infinity)$/i.test(v)) return 'Number'
  if (/^\d+n$/.test(v)) return 'BigInt'
  if (/^(true|false)$/.test(v)) return 'Boolean'
  if (/^\[/.test(v)) return 'Array'
  if (/^\/[^/*].*\/[dgimsuyv]*$/.test(v)) return 'RegExp'
  let m = v.match(/^new\s+(\w+)/)
  if (m) return PROTOS[m[1]] ? m[1] : null
  if (/^(async\s+)?(function\b|\([^)]*\)\s*=>|\w+\s*=>)/.test(v)) return 'Function'
  if (/^(String|Number|Boolean|parseInt|parseFloat)\s*\(/.test(v)) return { String: 'String', Number: 'Number', Boolean: 'Boolean', parseInt: 'Number', parseFloat: 'Number' }[v.match(/^\w+/)[0]]
  if (/^(Array\.(from|of)|Object\.(keys|values|entries))\s*\(/.test(v)) return 'Array'
  if (/^JSON\.stringify\s*\(/.test(v)) return 'String'
  if (/^(fetch|Promise\.(all|allSettled|race|any|resolve|reject))\s*\(/.test(v)) return 'Promise'
  if (/^Date\.now\s*\(/.test(v) || /^Math\.\w+\s*\(/.test(v)) return 'Number'
  // method chains: x.split(','), arr.map(...), s.toUpperCase(), n.toFixed(2), x.length
  m = v.match(/\.(\w+)\s*(\(|$)[^.]*$/)
  if (m) {
    const RET = { split: 'Array', map: 'Array', filter: 'Array', slice: null, concat: null, flat: 'Array', flatMap: 'Array', sort: 'Array', reverse: 'Array', keys: null,
      join: 'String', toUpperCase: 'String', toLowerCase: 'String', trim: 'String', trimStart: 'String', trimEnd: 'String', replace: 'String', replaceAll: 'String',
      padStart: 'String', padEnd: 'String', repeat: 'String', toFixed: 'String', toString: 'String', toISOString: 'String', toLocaleString: 'String', charAt: 'String', at: null,
      length: 'Number', indexOf: 'Number', findIndex: 'Number', getTime: 'Number', charCodeAt: 'Number', reduce: null, includes: 'Boolean', startsWith: 'Boolean',
      endsWith: 'Boolean', some: 'Boolean', every: 'Boolean', has: 'Boolean', test: 'Boolean', then: 'Promise', catch: 'Promise', finally: 'Promise', match: 'Array' }
    if (m[1] in RET && RET[m[1]]) return RET[m[1]]
    const base = v.match(/^(\w+)\./)
    if ((m[1] === 'slice' || m[1] === 'concat') && base && types[base[1]]) return types[base[1]]
  }
  if (/^\w+$/.test(v) && types[v]) return types[v]
  return null
}

// The text between a `{` at `open` and its matching `}` (strings skipped), or null if it isn't closed yet
function braceBody(src, open) {
  let depth = 0
  let quote = null
  for (let i = open; i < src.length; i++) {
    const ch = src[i]
    if (quote) { if (ch === '\\') i++; else if (ch === quote) quote = null; continue }
    if ('\'"`'.includes(ch)) quote = ch
    else if (ch === '{') depth++
    else if (ch === '}' && --depth === 0) return src.slice(open + 1, i)
  }
  return null
}

// Member names of an object literal / interface / type / class body → [{ label, type }]
function membersOfBody(body, isClass = false) {
  const out = new Map()
  const add = (name, kind) => { if (name && name !== 'constructor' && !out.has(name)) out.set(name, kind) }
  let depth = 0
  let flat = ''
  for (const ch of body) {                      // keep only the top level of the body
    if ('{(['.includes(ch)) { if (depth === 0) flat += ch; depth++; continue }
    if ('})]'.includes(ch)) { depth--; if (depth === 0) flat += ch; continue }
    if (depth === 0) flat += ch
  }
  for (const part of flat.split(/[,;\n]/)) {
    if (isClass && /^\s*static\b/.test(part)) continue                   // static members belong to the class, not its instances
    const t = part.trim().replace(/^(?:public|private|protected|readonly|static|async|get|set|declare|override|\*|\s)+(?=[\w$#])/, '')
    let m
    if ((m = t.match(/^([A-Za-z_$#][\w$]*)\??\s*(?:<[^>]*>)?\s*\(/))) add(m[1], 'method')
    else if ((m = t.match(/^([A-Za-z_$#][\w$]*)\??\s*:\s*(?:\([^)]*\)\s*=>|(?:async\s+)?function\b|(?:async\s*)?\(\s*\)?\s*=>)/))) add(m[1], 'method')
    else if ((m = t.match(/^['"]?([A-Za-z_$#][\w$]*)['"]?\s*[?:=]/))) add(m[1], 'property')
    else if ((m = t.match(/^([A-Za-z_$][\w$]*)$/))) add(m[1], 'property')     // shorthand { name, age }
  }
  if (isClass) {
    for (const m of body.matchAll(/\bthis\.([A-Za-z_$#][\w$]*)\s*=(?!=)/g)) add(m[1], 'property')
    // constructor(public page: number, private readonly db: Db) → page and db are fields too (TypeScript)
    const ctor = /\bconstructor\s*\(([^)]*)\)/.exec(body)
    for (const p of ctor ? splitTop(ctor[1]) : []) {
      const m = /^(?:public|private|protected|readonly|override|\s)+\s([A-Za-z_$][\w$]*)/.exec(` ${p}`)
      if (m && /^\s*(public|private|protected|readonly|override)\b/.test(p)) add(m[1], 'property')
    }
  }
  return [...out].map(([label, type]) => ({ label, type }))
}

/** Shapes declared in the code: interface / type X = { } / class X { } → { X: [members] }; in JavaScript, a JSDoc
 * `@typedef {Object} X` with its `@property {T} name` lines too. */
export function shapes(code, { partial = false } = {}) {
  const out = {}
  for (const c of code.matchAll(/\/\*\*([\s\S]*?)\*\//g)) {
    const t = /@typedef\s+\{\s*(?:Object|object)\s*\}\s+([A-Za-z_$][\w$]*)/.exec(c[1])
    if (!t) continue
    const props = [...c[1].matchAll(/@prop(?:erty)?\s+\{([^}]*)\}\s+\[?([A-Za-z_$][\w$]*)/g)]
    out[t[1]] = props.map((p) => ({ label: p[2], type: /=>|^\s*function\b/i.test(p[1]) ? 'method' : 'property' }))
  }
  const src = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
  for (const m of src.matchAll(/\b(interface|class|type)\s+([A-Z_$][\w$]*)(?:\s*<[^>{]*>)?[^{=]*?(=\s*)?\{/g)) {
    if (m[1] === 'type' && !m[3]) continue
    const open = m.index + m[0].length - 1
    const body = braceBody(src, open) ?? (partial ? src.slice(open + 1) : null)   // partial: the class the cursor is still inside
    if (body != null) {
      const own = membersOfBody(body, m[1] === 'class')
      const ext = m[0].match(/\bextends\s+([A-Z_$][\w$]*)/)            // interface B extends A / class B extends A
      out[m[2]] = ext && out[ext[1]] ? [...own, ...out[ext[1]].filter((x) => !own.some((o) => o.label === x.label))] : own
    }
  }
  return out
}

/** variable name → runtime type name, from declarations, parameters and class fields in the code.
 * Variables whose shape is declared in the code (object literals, interfaces, classes) get `{ members }` instead. */
// the function a JSDoc comment documents, up to its body's `{`: function f(…) {, const f = (…) => {, method(…) {
const JSDOC_FN = /^\s*(?:(?:export\s+)?(?:default\s+)?(?:async\s+)?function\b[^{(]*|(?:export\s+)?(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=\s*(?:async\s+)?(?:function\b[^{(]*)?|(?:(?:static|async|get|set|public|private|protected)\s+)*[A-Za-z_$#][\w$]*\s*)\([^()]*\)[^{;]*?\{/

export function analyse(code, extra = '', at = code.length) {
  const types = {}
  const src = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
  // your interfaces / classes / types here, plus `extra`: the ones you import from your other files (importedDeclarations)
  const declared = shapes(extra ? `${code}\n${extra}` : code)
  const shapeOf = (annotation) => {
    const name = plainType(annotation).replace(/<.*$/s, '').trim()
    return name && declared[name] ? { members: declared[name], cls: name } : null
  }
  // let / const / var  name: Type = value   (also destructuring-free simple declarations)
  for (const m of src.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::\s*([^=;\n]+?))?\s*(?:=\s*([^;\n]+))?(?:;|\n|$)/g)) {
    let t = (m[2] && (typeOfAnnotation(m[2]) || shapeOf(m[2]))) || (m[3] && typeOfValue(m[3], types))
    if (!t && m[3]) {
      const n = m[3].trim().match(/^new\s+([A-Z_$][\w$]*)/)
      if (n) t = shapeOf(n[1])
      else if (m[3].trim().startsWith('{')) {                                        // an object literal (may span lines)
        const body = braceBody(src, m.index + m[0].indexOf('{', m[0].indexOf('=')))
        if (body != null) t = { members: membersOfBody(body) }
      }
    }
    if (t) types[m[1]] = t
  }
  // parameters: function f(a: string, b: number[] = []) / (x: Date) => / method(y: Map<string, number>)
  // (a return type stays on its line: `label(): string` in an interface must not swallow the next function's parameters)
  for (const m of src.matchAll(/\(([^()]*)\)\s*(?::[ \t]*[^={;()\n]+)?\s*(?:=>|\{)/g)) {
    for (const param of splitTop(m[1])) {
      const p = param.match(/^(?:\.\.\.)?(?:public|private|protected|readonly|\s)*([A-Za-z_$][\w$]*)\??\s*:\s*(.+?)(?:\s*=.*)?$/s)
      if (p) { const t = typeOfAnnotation(p[2]) || shapeOf(p[2]); if (t) types[p[1]] = t }
      else {
        const d = param.match(/^([A-Za-z_$][\w$]*)\s*=\s*(.+)$/s)            // default value: (sep = ',')
        if (d) { const t = typeOfValue(d[2], types); if (t) types[d[1]] = t }
      }
    }
  }
  // JavaScript's annotations (they win over what the value looks like): JSDoc `@type {FilterParams}` on the next
  // declaration, and `@param {FilterParams} filter` — only inside the function the comment documents, so another
  // function's `filter` keeps its own type. `at` = where the cursor is (no function known → only an untyped name).
  for (const c of code.matchAll(/\/\*\*([\s\S]*?)\*\/\s*(?:(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*))?/g)) {
    const params = [...c[1].matchAll(/@param\s+\{([^}]+)\}\s+\[?([A-Za-z_$][\w$]*)/g)]
    if (params.length) {
      const after = c.index + c[0].indexOf('*/') + 2          // the code right after the comment
      const fn = JSDOC_FN.exec(code.slice(after))
      let inside = null                                   // null: we can't tell which function → don't override
      if (fn) {
        const open = after + fn[0].length - 1
        const body = braceBody(code, open)                // unclosed (the cursor is in it) → to the end
        inside = at >= after && at <= (body == null ? code.length : open + body.length + 1)
      }
      for (const p of params) {
        if (inside === false || (inside === null && types[p[2]])) continue
        const t = typeOfAnnotation(p[1]) || shapeOf(p[1])
        if (t) types[p[2]] = t
      }
    }
    const ty = /@type\s+\{([^}]+)\}/.exec(c[1])
    if (ty && c[2]) { const t = typeOfAnnotation(ty[1]) || shapeOf(ty[1]); if (t) types[c[2]] = t }
  }
  return types
}

function splitTop(text, sep = ',') {
  const out = []
  let depth = 0
  let cur = ''
  let quote = null
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quote) { cur += ch; if (ch === quote) quote = null; continue }     // commas inside strings don't split
    if ('\'"`'.includes(ch)) { quote = ch; cur += ch; continue }
    if (ch === '>' && text[i - 1] === '=') { cur += ch; continue }         // => isn't a closing >
    if ('([{<'.includes(ch)) depth++
    else if (')]}>'.includes(ch)) depth--
    if (ch === sep && depth === 0) { out.push(cur.trim()); cur = '' } else cur += ch
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

/**
 * The type of what comes before the dot that `before` ends with ('text'.  items.  this.  p.) →
 * { type: 'String' } for a built-in type, { cls: 'Person', members } for a class / shape in the code, or null.
 */
export function typeBefore(before, code, extra = '') {
  if (/(['"`])\.(\w*)$/.test(before)) return { type: 'String' }
  if (/\]\.(\w*)$/.test(before) && !/\w\s*\[[^\]]*\]\.\w*$/.test(before)) return { type: 'Array' }
  if (/\d\)\.(\w*)$/.test(before)) return { type: 'Number' }
  if (/\/[dgimsuyv]*\.(\w*)$/.test(before) && /\/[^/\n]+\/[dgimsuyv]*\.\w*$/.test(before)) return { type: 'RegExp' }
  const m = before.match(/(?:^|[^\w$.])([A-Za-z_$][\w$]*)\.(\w*)$/)
  if (!m) return null
  const name = m[1]
  if (STATIC[name]) return null                                     // Math., JSON.… are handled by the global completer
  if (name === 'this') {                                            // this. inside a class → its fields and methods
    const cls = [...code.matchAll(/\bclass\s+([A-Z_$][\w$]*)/g)].pop()
    const own = cls && shapes(extra ? `${code}\n${extra}` : code, { partial: true })[cls[1]]
    return own ? { cls: cls[1], members: own } : null
  }
  // where the cursor is in `code`: completion passes the text up to it, hover the whole file and the text before the word
  const at = code.endsWith(before) ? code.length : code.startsWith(before) ? before.length : code.length
  const t = analyse(code, extra, at)[name]
  if (t && typeof t === 'object') return { cls: t.cls || null, members: t.members }
  return t ? { type: t } : null
}

/** → { options, prefix, type } for the text before the cursor, or null */
export function suggest(before, code, extra = '') {
  const prefix = /\.(\w*)$/.exec(before)?.[1] ?? ''
  const t = typeBefore(before, code, extra)
  if (!t) return null
  if (t.members) {
    if (!t.members.length) return null
    const thisDot = /(?:^|[^\w$.])this\.\w*$/.test(before)
    return { options: t.members.map((o) => (thisDot ? { ...o, detail: t.cls } : { ...o, detail: o.detail || t.cls || undefined, boost: 1 })), prefix, cls: t.cls }
  }
  return { options: membersOf(t.type), prefix, type: t.type }
}

/** Your interfaces / classes / types imported from your other files — `import { FilterParams } from './schemas'`,
 * `import type { Task as T } from '../types'`, `import Task from './task'` — as declaration text (with the ones they
 * extend from the same file), for analyse / typeBefore's `extra`. `files` = [{ name, content }], `current` = this file. */
export function importedDeclarations(code, files = [], current = null) {
  if (!files?.length) return ''
  const out = []
  const seen = new Set()
  const take = (src, name, alias) => {
    if (seen.has(`${name}:${alias}`) || seen.size > 40) return
    seen.add(`${name}:${alias}`)
    const decl = new RegExp(`(?:^|\\n)[ \\t]*(?:export\\s+)?(?:default\\s+)?(?:declare\\s+)?(?:abstract\\s+)?(interface|class|type)\\s+${name.replace(/\$/g, '\\$')}\\b`).exec(src)
    let at = decl ? decl.index + (decl[0].startsWith('\n') ? 1 : 0) : -1
    if (at < 0) {                                       // a JSDoc @typedef in a .js file
      const td = new RegExp(`/\\*\\*(?:(?!\\*/)[\\s\\S])*@typedef\\s+\\{\\s*(?:Object|object)\\s*\\}\\s+${name.replace(/\$/g, '\\$')}\\b[\\s\\S]*?\\*/`).exec(src)
      if (td) out.push(alias === name ? td[0] : td[0].replace(new RegExp(`(@typedef\\s+\\{[^}]*\\}\\s+)${name}\\b`), `$1${alias}`))
      return
    }
    const doc = /\/\*\*(?:(?!\*\/)[\s\S])*\*\/\s*$/.exec(src.slice(0, at))       // its JSDoc, for the hover card
    const open = src.indexOf('{', at)
    if (open < 0) return
    const body = braceBody(src, open)
    if (body == null) return
    let text = src.slice(at, open) + `{${body}}`
    const ext = /\bextends\s+([A-Za-z_$][\w$]*)/.exec(src.slice(at, open))
    if (ext) take(src, ext[1], ext[1])
    text = text.replace(/^[ \t]*(?:export\s+)?(?:default\s+)?(?:declare\s+)?/, '')
    if (alias !== name) text = text.replace(new RegExp(`^((?:abstract\\s+)?(?:interface|class|type)\\s+)${name}\\b`), `$1${alias}`)
    out.push((doc ? `${doc[0].trim()}\n` : '') + text)
  }
  for (const m of code.matchAll(/\bimport\s+(?:type\s+)?([A-Za-z_$][\w$]*)?\s*,?\s*(?:\{([^}]*)\})?\s*from\s*['"](\.[^'"]+)['"]/g)) {
    const file = resolveJsSpecifier(current || '', m[3], files)
    if (!file) continue
    const src = String(file.content || '')
    if (m[1]) {                                         // import Task from './task' → its default export
      const d = /export\s+default\s+(?:abstract\s+)?(?:class|interface)\s+([A-Za-z_$][\w$]*)/.exec(src)
      if (d) take(src, d[1], m[1])
    }
    for (const part of (m[2] || '').split(',')) {
      const [name, alias] = part.trim().replace(/^type\s+/, '').split(/\s+as\s+/)
      if (/^[A-Za-z_$][\w$]*$/.test(name || '')) take(src, name, alias || name)
    }
  }
  return out.join('\n\n')
}

/**
 * Inside an object literal whose type is one of your shapes — `const p: FilterParams = { |`, `f({ |` / `new Task({ |`
 * where that parameter is typed, `return { |` in a function returning it — the fields you haven't
 * written yet, like Python's keyword arguments for `FilterParams(`. → { options, prefix, cls } or null.
 */
// `full` = the whole document (`before` is the text up to the cursor): types and functions declared after the cursor
// count, and keys you already wrote after it aren't offered again. `extra` may be a function (only called when needed).
export function objectFields(before, extra = '', full = before) {
  const word = /([A-Za-z_$][\w$]*)?$/.exec(before)
  const prefix = word[1] || ''
  const head = before.slice(0, before.length - prefix.length)
  if (!/(?:^|[{,]\s*|\n\s*)$/.test(head) || !/[{,\n]\s*$/.test(head)) return null      // at a key's place
  // the `{` we're in (strings and nested brackets skipped)
  let depth = 0
  let open = -1
  for (let i = head.length - 1; i >= 0; i--) {
    const ch = head[i]
    if ('}])'.includes(ch)) depth++
    else if ('{[('.includes(ch)) { if (depth === 0) { if (ch === '{') open = i; break } depth-- }
  }
  if (open < 0) return null
  const lead = head.slice(0, open).replace(/\s+$/, '')
  if (!/(?:=|\breturn|[(,])$/.test(lead)) return null          // not where a typed object goes: = { / return { / f({
  const code = full
  if (typeof extra === 'function') extra = extra() || ''
  const declared = shapes(extra ? `${code}\n${extra}` : code, { partial: true })
  const shapeNamed = (ann) => { const n = plainType(ann).replace(/<.*$/s, '').trim(); return declared[n] ? n : null }
  let cls = null
  let m
  if ((m = /:\s*([^=;{}]+?)\s*=$/.exec(lead))) cls = shapeNamed(m[1])                       // const p: T = {
  else if ((m = /\breturn$/.exec(lead))) {                                                   // return { in a function returning T
    const fns = [...head.slice(0, open).matchAll(/\)\s*:\s*([A-Za-z_$][\w$<>|\s]*?)\s*(?:=>\s*)?\{/g)]
    if (fns.length) cls = shapeNamed(fns[fns.length - 1][1])
  } else if (/[(,]$/.test(lead)) {                                                            // f({ / new T({ / f(a, {
    let d = 0
    let callOpen = -1
    let index = 0
    for (let i = lead.length - 1; i >= 0; i--) {
      const ch = lead[i]
      if ('}])'.includes(ch)) d++
      else if ('{[('.includes(ch)) { if (d === 0) { callOpen = i; break } d-- } else if (ch === ',' && d === 0) index++
    }
    const callee = callOpen >= 0 && /(?:\bnew\s+)?([A-Za-z_$][\w$]*)\s*$/.exec(lead.slice(0, callOpen))
    if (callee) {
      const name = callee[1]
      const params = paramsOf(`${code}\n${extra}`, name)
      const p = params?.[index]?.match(/^(?:\.\.\.)?(?:public|private|protected|readonly|\s)*[A-Za-z_$][\w$]*\??\s*:\s*(.+?)(?:\s*=.*)?$/s)
      if (p) cls = shapeNamed(p[1])
    }
  }
  if (!cls) return null
  // the rest of this object after the cursor, up to its closing }
  let rest = ''
  for (let i = before.length, d = 0; i < full.length; i++) {
    const ch = full[i]
    if ('{[('.includes(ch)) d++
    else if ('}])'.includes(ch)) { if (d === 0) break; d-- }
    rest += ch
  }
  const keyRe = /(?:^|[{,]|\n)\s*['"]?([A-Za-z_$][\w$]*)['"]?\s*:/g
  const written = new Set([...head.slice(open + 1).matchAll(keyRe), ...`,${rest}`.matchAll(keyRe)].map((x) => x[1]))
  const options = declared[cls].filter((f) => f.type === 'property' && !written.has(f.label))
    .map((f) => ({ label: f.label, type: 'property', detail: `${cls} field`, apply: `${f.label}: `, boost: 2 }))
  return options.length ? { options, prefix, cls } : null
}

// the parameter list of a function / class constructor named `name` → ['a: T', 'b = 1'] or null
function paramsOf(code, name) {
  const n = name.replace(/\$/g, '\\$')
  const res = [
    new RegExp(`\\bfunction\\s*\\*?\\s*${n}\\s*(?:<[^>]*>)?\\s*\\(`),
    new RegExp(`\\b(?:const|let|var)\\s+${n}\\s*(?::[^=]+)?=\\s*(?:async\\s*)?(?:function\\s*\\*?\\s*)?\\(`),
  ]
  for (const re of res) {
    const m = re.exec(code)
    if (m) return splitTop(argsAt(code, m.index + m[0].length - 1) ?? '')
  }
  const cls = new RegExp(`\\bclass\\s+${n}\\b[^{]*\\{`).exec(code)
  if (cls) {
    const body = braceBody(code, cls.index + cls[0].length - 1) ?? ''
    const c = /\bconstructor\s*\(/.exec(body)
    if (c) return splitTop(argsAt(body, c.index + c[0].length - 1) ?? '')
  }
  return null
}
function argsAt(src, open) {
  let depth = 0
  for (let i = open; i < src.length; i++) {
    if (src[i] === '(') depth++
    else if (src[i] === ')' && --depth === 0) return src.slice(open + 1, i)
  }
  return null
}

// ------------------------------------------------------------------------------------- CodeMirror adapter
// importedDeclarations for the last (document, files) seen: typing in one file doesn't re-read the others every keystroke
let importCache = { key: null, text: '' }
function cachedImports(code, files, fileName) {
  // what the answer depends on: this file's import lines and the other files' text (not what you type elsewhere here)
  const key = [fileName, ...(code.match(/\bimport\b[^;\n]*/g) || []), '\0',
    ...(files || []).filter((f) => f && f.name !== fileName).map((f) => `${f.name}\0${f.content}`)].join('\n')
  if (importCache.key !== key) importCache = { key, text: importedDeclarations(code, files, fileName) }
  return importCache.text
}

// `syntaxTree` comes from @codemirror/language; passed in so this module stays loadable in Node tests.
// `project(state)` → { files, fileName }: your other files, for the types this one imports (the editor's files).
export function makeJsTypeCompletions(syntaxTree, project = null) {
  return function jsTypeCompletions(context) {
    const line = context.state.doc.lineAt(context.pos)
    const before = line.text.slice(0, context.pos - line.from)
    const node = syntaxTree(context.state).resolveInner(context.pos, -1)
    if (/String|Comment|Template/.test(node.name) || /String|Comment|Template/.test(node.parent?.name || '')) return null
    const dot = /\.\w*$/.test(before)
    // a key's place in an object literal is cheap to rule out: most keystrokes stop here, before any file is read
    if (!dot && !/(?:^\s*|[{,]\s*)[A-Za-z_$]?[\w$]*$/.test(before)) return null
    const code = context.state.doc.toString()
    const { files, fileName } = project?.(context.state) || {}
    let extra = null
    const imported = () => (extra ??= cachedImports(code, files, fileName))   // your other files' types, read once
    const upto = context.state.doc.sliceString(0, context.pos)
    if (!dot) {                                   // { |  in an object typed as one of your shapes → its fields
      const obj = objectFields(upto, imported, code)
      if (!obj || (!obj.prefix && !context.explicit && !/[{,]\s*$/.test(before))) return null
      return { from: context.pos - obj.prefix.length, options: obj.options.map((o) => ({ ...o, info: () => memberInfo({ cls: obj.cls }, o.label, `${code}\n${imported()}`) })), validFor: /^[\w$]*$/ }
    }
    imported()
    const res = suggest(before, upto, extra)
    if (!res || !res.options.length) return null
    // the details panel next to a suggestion: the member's docs, like the hover card (lib/jsDocs.js, your JSDoc)
    const options = res.options.map((o) => ({ ...o, info: () => memberInfo(res, o.label, extra ? `${code}\n${extra}` : code) }))
    return { from: context.pos - res.prefix.length, options, validFor: /^\w*$/ }
  }
}

// { code, doc } for a suggested member → the details element (signature + formatted docs), loaded on demand
async function memberInfo(res, label, code) {
  const [{ jsMemberDoc }, { jsMember, jsField }, { renderDoc, renderSignature }] = await Promise.all([import('./jsDocs.js'), import('./hoverDocs.js'), import('../components/docView.js')])
  const d = res.type ? jsMemberDoc(res.type, label) : res.cls ? jsMember(code, res.cls, label) || jsField(code, res.cls, label) : null
  if (!d || (!d.doc && !d.code)) return null
  const dom = document.createElement('div')
  dom.className = 'cm-doc-full'
  const head = renderSignature(d.code)
  head.classList.add('cm-doc-sig')
  dom.append(head)
  if (d.doc) dom.append(renderDoc(d.doc))
  return dom
}
