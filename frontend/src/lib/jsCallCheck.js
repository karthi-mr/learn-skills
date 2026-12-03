// Wrong number of arguments in JavaScript / TypeScript calls, the way VS Code reports them as you type:
//   function sum(a, b) {}   sum(2, 3, 2)   → "Expected 2 arguments, but got 3."   (on the extra argument)
//                           sum(2)         → "Expected 2 arguments, but got 1."   (on the call)
// Checked: your functions, arrow functions and classes (new X(…)) defined once in the file and never reassigned,
// methods of your classes (p.greet(…)), documented built-ins ('text'.split(…), parseInt(…), Math.round(…)).
// Defaults, `?` optional parameters, JSDoc [optional] ones and ...rest are understood; calls with ...spread
// arguments, and functions that read `arguments`, are skipped. TypeScript: errors. JavaScript: warnings (it runs,
// but extra arguments are dropped and missing ones are undefined).
// Pure: (code, syntax tree) → problems with 1-based lines / columns (lib/problems.js turns them into diagnostics).
import { parseSignature } from './signatureHelp.js'
import { jsDefinition, jsGlobalDoc, jsMember } from './hoverDocs.js'
import { typeBefore } from './jsComplete.js'
import { resolveJsSpecifier } from './autoImport.js'
import { jsMemberDoc } from './jsDocs.js'

/** A signature's parameters → { min, max } argument counts (max Infinity with ...rest). */
export function arity(params, optionalNames = new Set()) {
  let min = 0
  let max = 0
  let seenOptional = false
  for (const p of params) {
    const label = p.label.trim()
    if (!label || label === '/' || label === '*') continue
    if (/^this\s*:/.test(label)) continue                         // TS: function f(this: Window, …)
    if (label.startsWith('...')) return { min, max: Infinity }
    const at = label.search(/[:=]/)
    const name = (at < 0 ? label : label.slice(0, at)).trim().replace(/^(?:public|private|protected|readonly|override)\s+/g, '')
    const optional = /\?$/.test(name) || (at >= 0 && label[at] === '=' && label[at + 1] !== '>') || optionalNames.has(name)
    max++
    if (optional) seenOptional = true
    else if (!seenOptional) min = max
    else min = max                                                // a required one after optional ones: all before count
  }
  return { min, max }
}

function expected({ min, max }) {
  if (max === Infinity) return `at least ${min}`
  return min === max ? `${min}` : `${min}-${max}`
}

// The text of a node
const text = (code, n) => code.slice(n.from, n.to)
const kids = (n) => { const out = []; for (let c = n.firstChild; c; c = c.nextSibling) out.push(c); return out }

// Optional parameters from JSDoc: @param {number} [b] / {number=} b  (jsDocText writes "@param b {…optional…}")
function jsDocOptional(doc) {
  const out = new Set()
  for (const m of (doc || '').matchAll(/@param\s+([\w$]+)\s*\{([^}]*)\}/g)) if (/optional|=$/.test(m[2])) out.add(m[1])
  return out
}

/** Problems for `code`; `tree` is its syntax tree (@lezer/javascript, any dialect). */
// A definition from jsDefinition → the label a call is checked against: "add(a, b = 2)", "Person(name)"
function callLabel(def, name) {
  if (def.ctor) return def.ctor.code
  if (!/\(/.test(def.code) || /^(interface|type)\s/.test(def.code)) return null
  return def.code
    .replace(/^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\*?\s+[\w$]+/, name)
    .replace(/^(?:const|let|var)\s+[\w$]+\s*(?::[^=]+)?=\s*(?:async\s*)?(?:function\s*)?/, name)
    .replace(/\s*=>\s*…$/, '')
}

// What `import … from './file'` brings in: local name → { file, name } (name 'default' / '*' for the namespace)
function importsOf(code, files, fileName) {
  const out = new Map()
  for (const m of code.matchAll(/^\s*import\s+(?:type\s+)?([^'"]+?)\s+from\s*['"](\.[^'"]+)['"]/gm)) {
    const file = resolveJsSpecifier(fileName || '', m[2], files)
    if (!file) continue
    const what = m[1].trim()
    const def = /^([\w$]+)\s*(?:,|$)/.exec(what)
    if (def) out.set(def[1], { file, name: 'default' })
    const ns = /\*\s*as\s+([\w$]+)/.exec(what)
    if (ns) out.set(ns[1], { file, name: '*' })
    const named = /\{([^}]*)\}/.exec(what)
    if (named) {
      for (const part of named[1].split(',')) {
        const p = /^\s*(?:type\s+)?([\w$]+)(?:\s+as\s+([\w$]+))?\s*$/.exec(part)
        if (p) out.set(p[2] || p[1], { file, name: p[1] })
      }
    }
  }
  return out
}
function importedSignature(imp, member) {
  const src = imp.file.content || ''
  let name = imp.name === '*' ? member : imp.name
  if (name === 'default') name = /^\s*export\s+default\s+(?:async\s+)?(?:function\*?|class)\s+([\w$]+)/m.exec(src)?.[1]
  if (!name || !new RegExp(`\\bexport\\b[^\\n]*\\b${name.replace(/\$/g, '\\$')}\\b|export\\s*\\{[^}]*\\b${name.replace(/\$/g, '\\$')}\\b`).test(src)) return null
  const def = jsDefinition(src, name)
  const label = def && callLabel(def, name)
  return label ? { label, doc: def.ctor?.doc || def.doc || '', isClass: Boolean(def.ctor) } : null
}

/** Problems for `code`; `tree` is its syntax tree (@lezer/javascript, any dialect). `files` / `fileName`: the
 * Playground's other files, so calls to functions imported from them are checked too. */
export function jsCallProblems(code, tree, { ts = false, limit = 50, files = [], fileName = '' } = {}) {
  const imports = files?.length ? importsOf(code, files, fileName) : new Map()
  const lineStarts = [0]
  for (let i = 0; i < code.length; i++) if (code[i] === '\n') lineStarts.push(i + 1)
  const pos = (off) => {
    let lo = 0
    let hi = lineStarts.length - 1
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lineStarts[mid] <= off) lo = mid; else hi = mid - 1 }
    return { line: lo + 1, col: off - lineStarts[lo] + 1 }
  }

  // 1. how often each name is bound, and the functions / classes defined
  const bound = new Map()
  const bump = (name) => bound.set(name, (bound.get(name) || 0) + 1)
  const defs = new Map()                           // name → { node: ParamList | null, usesArguments, kind }
  tree.iterate({
    enter(ref) {
      const n = ref.node
      if (n.name === 'VariableDefinition') bump(text(code, n))
      else if (n.name === 'AssignmentExpression' || n.name === 'UpdateExpression') {
        const target = kids(n).find((c) => c.name === 'VariableName')
        if (target && (n.name === 'UpdateExpression' || n.firstChild.from === target.from)) { bump(text(code, target)); bump(text(code, target)) }
      } else if (n.name === 'FunctionDeclaration') {
        const name = kids(n).find((c) => c.name === 'VariableDefinition')
        const params = kids(n).find((c) => c.name === 'ParamList')
        const body = kids(n).find((c) => c.name === 'Block')
        if (name && params && body) defs.set(text(code, name), { params, body, kind: 'function' })
        else if (name) bump(text(code, name))     // an overload signature / declare: don't check this name
      } else if (n.name === 'VariableDeclaration') {
        const parts = kids(n)
        for (let i = 0; i < parts.length; i++) {
          if (parts[i].name !== 'VariableDefinition') continue
          let j = i + 1
          if (parts[j]?.name === 'TypeAnnotation') j++                  // const f: Fn = … — the type decides; skip
          if (j !== i + 1) continue
          if (parts[j]?.name !== 'Equals') continue
          const fn = parts[j + 1]
          if (fn && (fn.name === 'ArrowFunction' || fn.name === 'FunctionExpression')) {
            const params = kids(fn).find((c) => c.name === 'ParamList')
            const body = kids(fn).find((c) => c.name === 'Block') || fn
            if (params) defs.set(text(code, parts[i]), { params, body, kind: 'function' })
          }
        }
      } else if (n.name === 'ClassDeclaration') {
        const name = kids(n).find((c) => c.name === 'VariableDefinition')
        if (name && !kids(n).some((c) => c.name === 'extends')) defs.set(text(code, name), { kind: 'class', body: kids(n).find((c) => c.name === 'ClassBody') })
      }
      return undefined
    },
  })

  const ownSignature = (name) => {
    const d = defs.get(name)
    if (!d || bound.get(name) !== 1) return null
    if (d.kind === 'class') {
      const ctor = jsMember(code, name, 'constructor')
      if (!ctor && /\bconstructor\s*\(/.test(d.body ? text(code, d.body) : '')) return null     // there is one we couldn't read
      return { label: `${name}${ctor ? ctor.params : '()'}`, doc: ctor?.doc || '' }
    }
    if (!ts && /\barguments\b/.test(text(code, d.body))) return null          // reads `arguments`: any count
    return { label: `${name}${text(code, d.params)}`, doc: jsDefinition(code, name)?.doc || '' }
  }

  // 2. the calls
  const out = []
  tree.iterate({
    enter(ref) {
      if (out.length >= limit) return false
      const n = ref.node
      if (n.name !== 'CallExpression' && n.name !== 'NewExpression') return undefined
      const parts = kids(n)
      const args = parts.find((c) => c.name === 'ArgList')
      if (!args) return undefined
      const callee = n.name === 'NewExpression' ? parts.find((c) => c.name === 'VariableName') : parts[0]
      if (!callee) return undefined
      let sig = null
      if (callee.name === 'VariableName') {
        const name = text(code, callee)
        if (n.name === 'NewExpression' && defs.get(name)?.kind !== 'class' && !imports.has(name)) return undefined
        if (n.name === 'CallExpression' && defs.get(name)?.kind === 'class') return undefined
        sig = ownSignature(name)
        if (!sig && imports.has(name) && bound.get(name) === 1) {                  // imported from another file
          const imp = importedSignature(imports.get(name))
          if (imp && imp.isClass === (n.name === 'NewExpression')) sig = imp
        }
        if (!sig && !bound.has(name) && !defs.has(name) && n.name === 'CallExpression') {
          const g = jsGlobalDoc(name)
          if (g) sig = { label: g.code, doc: '' }
        }
      } else if (callee.name === 'MemberExpression' && n.name === 'CallExpression') {
        const prop = kids(callee).find((c) => c.name === 'PropertyName')
        const obj = callee.firstChild
        if (prop && obj) {
          const name = text(code, prop)
          const objName = obj.name === 'VariableName' ? text(code, obj) : null
          if (objName && imports.get(objName)?.name === '*' && bound.get(objName) === 1) {   // import * as utils · utils.add(…)
            const imp = importedSignature(imports.get(objName), name)
            if (imp && !imp.isClass) sig = imp
          }
          if (!sig && obj.name === 'VariableName' && !bound.has(text(code, obj))) {
            const g = jsGlobalDoc(`${text(code, obj)}.${name}`)                    // Math.round(…), JSON.parse(…)
            if (g) sig = { label: g.code, doc: '' }
          }
          if (!sig) {
            const t = typeBefore(code.slice(0, prop.from), code)
            if (t?.cls && defs.get(t.cls)?.kind === 'class') {
              const m = jsMember(code, t.cls, name)
              if (m && !m.isStatic) sig = { label: `${name}${m.params}`, doc: m.doc }
            } else if (t?.type) {
              const d = jsMemberDoc(t.type, name)
              if (d && /\(/.test(d.code)) sig = { label: d.code, doc: '' }
            }
          }
        }
      }
      if (!sig) return undefined
      const parsed = parseSignature(sig.label)
      if (!parsed) return undefined
      const given = kids(args).filter((c) => !['(', ')', ','].includes(c.name) && !c.type.isError)
      if (kids(args).some((c) => c.name === 'Spread')) return undefined          // f(...xs): can't count
      const want = arity(parsed.params, jsDocOptional(sig.doc))
      const got = given.length
      const message = `Expected ${expected(want)} arguments, but got ${got}.`             // TypeScript's own wording
      let from
      let to
      if (got > want.max) { from = given[want.max].from; to = given[got - 1].to }
      else if (got < want.min) { from = callee.from; to = n.to }
      else return undefined
      const a = pos(from)
      const b = pos(to)
      out.push({ line: a.line, col: a.col, endLine: b.line, endCol: b.col, severity: ts ? 'error' : 'warning', message, source: 'TypeScript', code: '2554' })
      return undefined
    },
  })
  return out
}
