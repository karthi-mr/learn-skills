// Hover docs, like VS Code: rest the mouse on a name to see its signature and a one-line description.
//   Python: built-ins (print, len…), modules and their members (math.sqrt, np.mean, after `import numpy as np` or
//           `from collections import Counter`), and your own functions and classes (with their docstring) — in this
//           file or another file of the Playground.
//   JavaScript / TypeScript: common globals (console.log, Math.max, JSON.parse…), Node built-ins you can import, and
//           your own functions and classes (with their /** JSDoc */) — in this file or another one.
// Pure functions of (code, position, data) → tested in Node (hoverDocs.test.mjs).
import { resolveJsSpecifier, resolvePythonModule } from './autoImport.js'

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

/** A def / class in Python code: its header and the first line of its docstring. */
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
    const next = (lines[j + 1] || '').trim()
    const doc = /^[rRuU]?("""|''')(.*?)(\1)?$/.exec(next)
    let text = doc ? doc[2].trim() : ''
    if (doc && !text && lines[j + 2]) text = lines[j + 2].trim().replace(/("""|''')$/, '')
    return { code: header, doc: text }
  }
  return null
}

const memberOf = (data, mod, name) => {
  const hit = data?.modules?.[mod]?.members?.find((x) => x[0] === name)
  return hit ? { kind: hit[1], sig: hit[2], doc: hit[3] } : null
}
const KIND_WORD = { f: 'def', c: 'class', m: 'module', v: '', p: '' }
const pyCard = (name, where, m) => ({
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
    const def = file && pythonDefinition(file.content, w.name)
    return def ? { ...def, where: file.name, from: w.from, to: w.to } : null
  }
  const own = pythonDefinition(code, w.name)
  if (own) return { ...own, from: w.from, to: w.to }
  if (from[w.name]) {
    const [mod, real] = from[w.name]
    const m = memberOf(data, mod, real)
    if (m) return { ...pyCard(real, mod, m), from: w.from, to: w.to }
    const file = resolvePythonModule(mod, files)
    const def = file && pythonDefinition(file.content, real)
    if (def) return { ...def, where: file.name, from: w.from, to: w.to }
  }
  if (alias[w.name] && data?.modules?.[alias[w.name]]) return { code: `module ${alias[w.name]}`, doc: data.modules[alias[w.name]].doc || '', from: w.from, to: w.to }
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
  String: ['String(value): string', 'Converts a value to a string.'],
  Number: ['Number(value): number', 'Converts a value to a number (NaN if it is not one).'],
  Boolean: ['Boolean(value): boolean', 'true for truthy values.'],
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

/** A function / class / const arrow function in JS/TS code: header and the JSDoc summary above it. */
export function jsDefinition(code, name) {
  const lines = code.split('\n')
  const n = name.replace(/\$/g, '\\$')
  const re = new RegExp(`^\\s*(?:export\\s+)?(?:default\\s+)?(?:(?:async\\s+)?function\\*?\\s+${n}\\s*[(<]|class\\s+${n}\\b|(?:const|let|var)\\s+${n}\\s*(?::[^=]+)?=\\s*(?:async\\s*)?(?:\\([^)]*\\)|[\\w$]+)\\s*(?::[^=]+)?=>|(?:interface|type)\\s+${n}\\b)`)
  for (let i = 0; i < lines.length; i++) {
    if (!re.test(lines[i])) continue
    const header = lines[i].trim().replace(/\s*\{\s*$/, '').replace(/^export\s+(default\s+)?/, '').replace(/\s*=>\s*.*$/, ' => …')
    let doc = ''
    let j = i - 1
    if (j >= 0 && /\*\/\s*$/.test(lines[j])) {
      const block = []
      while (j >= 0 && !/\/\*\*/.test(lines[j])) { block.unshift(lines[j]); j-- }
      if (j >= 0) block.unshift(lines[j])
      doc = block.map((l) => l.replace(/^\s*\/?\*+\/?\s?/, '').replace(/\*\/\s*$/, '').trim()).filter((l) => l && !l.startsWith('@')).join(' ')
    }
    return { code: header, doc }
  }
  return null
}

export function jsHover(code, pos, files = [], current = null) {
  const w = wordAt(code, pos)
  if (!w) return null
  const key = w.base ? `${w.base}.${w.name}` : w.name
  if (JS_DOCS[key]) return { code: JS_DOCS[key][0], doc: JS_DOCS[key][1], from: w.from, to: w.to }
  if (w.base) return null
  const own = jsDefinition(code, w.name)
  if (own) return { ...own, from: w.from, to: w.to }
  // imported from another Playground file or from Node
  const imp = new RegExp(`import\\s*\\{[^}]*\\b${w.name.replace(/\$/g, '\\$')}\\b[^}]*\\}\\s*from\\s*['"]([^'"]+)['"]`).exec(code)
  if (imp) {
    const spec = imp[1]
    if (spec.startsWith('.')) {
      const file = resolveJsSpecifier(current || '', spec, files)
      const def = file && jsDefinition(file.content, w.name)
      if (def) return { ...def, where: file.name, from: w.from, to: w.to }
    } else if (NODE_DOCS[w.name]) return { code: NODE_DOCS[w.name][0], doc: NODE_DOCS[w.name][1], where: spec, from: w.from, to: w.to }
  }
  return null
}
