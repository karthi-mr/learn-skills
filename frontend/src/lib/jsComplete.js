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

/** variable name → runtime type name, from declarations, parameters and class fields in the code */
export function analyse(code) {
  const types = {}
  const src = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
  // let / const / var  name: Type = value   (also destructuring-free simple declarations)
  for (const m of src.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::\s*([^=;\n]+?))?\s*(?:=\s*([^;\n]+))?(?:;|\n|$)/g)) {
    const t = (m[2] && typeOfAnnotation(m[2])) || (m[3] && typeOfValue(m[3], types))
    if (t) types[m[1]] = t
  }
  // parameters: function f(a: string, b: number[] = []) / (x: Date) => / method(y: Map<string, number>)
  for (const m of src.matchAll(/\(([^()]*)\)\s*(?::\s*[^={]+)?\s*(?:=>|\{)/g)) {
    for (const param of splitTop(m[1])) {
      const p = param.match(/^(?:\.\.\.)?(?:public|private|protected|readonly|\s)*([A-Za-z_$][\w$]*)\??\s*:\s*(.+?)(?:\s*=.*)?$/s)
      if (p) { const t = typeOfAnnotation(p[2]); if (t) types[p[1]] = t }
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

/** → { options, prefix } for the text before the cursor, or null */
export function suggest(before, code) {
  let m = before.match(/(['"`])\.(\w*)$/)
  if (m) return { options: membersOf('String'), prefix: m[2] }
  if ((m = before.match(/\]\.(\w*)$/)) && !/\w\s*\[[^\]]*\]\.\w*$/.test(before)) return { options: membersOf('Array'), prefix: m[1] }
  if ((m = before.match(/\d\)\.(\w*)$/))) return { options: membersOf('Number'), prefix: m[1] }
  m = before.match(/(?:^|[^\w$.])([A-Za-z_$][\w$]*)\.(\w*)$/)
  if (!m) return null
  const [, name, prefix] = m
  if (STATIC[name]) return null                                     // Math., JSON.… are handled by the global completer
  const t = analyse(code)[name]
  return t ? { options: membersOf(t), prefix } : null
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
    const res = suggest(before, context.state.doc.sliceString(0, context.pos))
    if (!res || !res.options.length) return null
    return { from: context.pos - res.prefix.length, options: res.options, validFor: /^\w*$/ }
  }
}
