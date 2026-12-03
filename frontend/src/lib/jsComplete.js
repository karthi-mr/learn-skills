// JavaScript / TypeScript suggestions for typed variables: after `const n: string = …` (or `let n = 'text'`,
// `function f(items: number[])`, `const m = new Map()`…), typing `n.` lists String's methods, `items.` Array's, and so
// on. Members come from the running JavaScript engine's own prototypes, so they're always real.
// Pure functions of (code, text before the cursor) → testable in Node; the CodeMirror adapter is at the bottom.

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

/** TypeScript annotation → runtime type name: 'string' → 'String', 'number[]' / 'Array<T>' → 'Array'… */
export function typeOfAnnotation(annotation) {
  let a = annotation.trim()
  const parts = a.split('|').map((x) => x.trim()).filter((x) => x && !['null', 'undefined'].includes(x))
  if (parts.length === 1) a = parts[0]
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
  if (isClass) for (const m of body.matchAll(/\bthis\.([A-Za-z_$#][\w$]*)\s*=(?!=)/g)) add(m[1], 'property')
  return [...out].map(([label, type]) => ({ label, type }))
}

/** Shapes declared in the code: interface / type X = { } / class X { } → { X: [members] } */
export function shapes(code, { partial = false } = {}) {
  const src = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
  const out = {}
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
export function analyse(code) {
  const types = {}
  const src = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
  const declared = shapes(src)
  const shapeOf = (annotation) => {
    const name = annotation?.trim().replace(/<.*$/s, '').trim()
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
  for (const m of src.matchAll(/\(([^()]*)\)\s*(?::\s*[^={]+)?\s*(?:=>|\{)/g)) {
    for (const param of splitTop(m[1])) {
      const p = param.match(/^(?:\.\.\.)?(?:public|private|protected|readonly|\s)*([A-Za-z_$][\w$]*)\??\s*:\s*(.+?)(?:\s*=.*)?$/s)
      if (p) { const t = typeOfAnnotation(p[2]) || shapeOf(p[2]); if (t) types[p[1]] = t }
      else {
        const d = param.match(/^([A-Za-z_$][\w$]*)\s*=\s*(.+)$/s)            // default value: (sep = ',')
        if (d) { const t = typeOfValue(d[2], types); if (t) types[d[1]] = t }
      }
    }
  }
  return types
}

function splitTop(text) {
  const out = []
  let depth = 0
  let cur = ''
  let quote = null
  for (const ch of text) {
    if (quote) { cur += ch; if (ch === quote) quote = null; continue }     // commas inside strings don't split
    if ('\'"`'.includes(ch)) { quote = ch; cur += ch; continue }
    if ('([{<'.includes(ch)) depth++
    else if (')]}>'.includes(ch)) depth--
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = '' } else cur += ch
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

/**
 * The type of what comes before the dot that `before` ends with ('text'.  items.  this.  p.) →
 * { type: 'String' } for a built-in type, { cls: 'Person', members } for a class / shape in the code, or null.
 */
export function typeBefore(before, code) {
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
    const own = cls && shapes(code, { partial: true })[cls[1]]
    return own ? { cls: cls[1], members: own } : null
  }
  const t = analyse(code)[name]
  if (t && typeof t === 'object') return { cls: t.cls || null, members: t.members }
  return t ? { type: t } : null
}

/** → { options, prefix, type } for the text before the cursor, or null */
export function suggest(before, code) {
  const prefix = /\.(\w*)$/.exec(before)?.[1] ?? ''
  const t = typeBefore(before, code)
  if (!t) return null
  if (t.members) {
    if (!t.members.length) return null
    const thisDot = /(?:^|[^\w$.])this\.\w*$/.test(before)
    return { options: t.members.map((o) => (thisDot ? { ...o, detail: t.cls } : { ...o, boost: 1 })), prefix, cls: t.cls }
  }
  return { options: membersOf(t.type), prefix, type: t.type }
}

// ------------------------------------------------------------------------------------- CodeMirror adapter
// `syntaxTree` comes from @codemirror/language; passed in so this module stays loadable in Node tests.
export function makeJsTypeCompletions(syntaxTree) {
  return function jsTypeCompletions(context) {
    const line = context.state.doc.lineAt(context.pos)
    const before = line.text.slice(0, context.pos - line.from)
    if (!/\.\w*$/.test(before)) return null
    const node = syntaxTree(context.state).resolveInner(context.pos, -1)
    if (/String|Comment|Template/.test(node.name) || /String|Comment|Template/.test(node.parent?.name || '')) return null
    const code = context.state.doc.toString()
    const res = suggest(before, context.state.doc.sliceString(0, context.pos))
    if (!res || !res.options.length) return null
    // the details panel next to a suggestion: the member's docs, like the hover card (lib/jsDocs.js, your JSDoc)
    const options = res.options.map((o) => ({ ...o, info: () => memberInfo(res, o.label, code) }))
    return { from: context.pos - res.prefix.length, options, validFor: /^\w*$/ }
  }
}

// { code, doc } for a suggested member → the details element (signature + formatted docs), loaded on demand
async function memberInfo(res, label, code) {
  const [{ jsMemberDoc }, { jsMember }, { renderDoc, renderSignature }] = await Promise.all([import('./jsDocs.js'), import('./hoverDocs.js'), import('../components/docView.js')])
  const d = res.type ? jsMemberDoc(res.type, label) : res.cls ? jsMember(code, res.cls, label) : null
  if (!d || (!d.doc && !d.code)) return null
  const dom = document.createElement('div')
  dom.className = 'cm-doc-full'
  const head = renderSignature(d.code)
  head.classList.add('cm-doc-sig')
  dom.append(head)
  if (d.doc) dom.append(renderDoc(d.doc))
  return dom
}
