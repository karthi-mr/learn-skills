// Parameter hints, like VS Code: inside a call — after typing `(` or `,` — the function's signature with the
// parameter you're on in bold, and its docstring. The signature comes from the hover docs (built-ins, modules, your
// own functions in this file or another one), methods of a variable of a known type (s.split, df.groupby), or — in
// the notebook — the live kernel.
// Pure functions of (code, position, …) → tested in Node (signatureHelp.test.mjs).
import { wordAt } from './hoverDocs.js'

const OPEN = { ')': '(', ']': '[', '}': '{' }

/**
 * The call the cursor is inside: { open, name, base, calleeFrom, arg, argText } — `open` is the position of its `(`,
 * `arg` the index of the argument the cursor is in (top-level commas before it), `argText` that argument's text so
 * far. Strings and brackets nested inside the call are skipped. null outside a call (or in `print` itself: no `(`).
 */
export function callAt(code, pos, lang = 'python') {
  const limit = Math.max(0, pos - 4000)
  const stack = []                // closers seen while walking back
  let commas = 0
  let lastComma = -1
  let i = pos - 1
  // walk back over the current line(s); a quote toggles "in a string" — good enough for one call's arguments
  while (i >= limit) {
    const c = code[i]
    if (c === '"' || c === "'" || c === '`') {
      const q = c
      let j = i - 1
      while (j >= limit && !(code[j] === q && code[j - 1] !== '\\')) {
        if (code[j] === '\n' && q !== '`' && !(lang === 'python' && code.slice(j - 2, j + 1).includes(q.repeat(3)))) break
        j--
      }
      if (j < limit || code[j] !== q) return null      // unbalanced quote: the cursor is inside a string
      i = j - 1
      continue
    }
    if (c === '#' && lang === 'python') { i--; continue }
    if (c === ')' || c === ']' || c === '}') stack.push(c)
    else if (c === '(' || c === '[' || c === '{') {
      if (stack.length) {
        if (OPEN[stack.pop()] !== c) return null
      } else if (c === '(') {
        const w = wordAt(code, i)
        if (!w || w.to !== i && code.slice(w.to, i).trim()) return null
        if (lang === 'python' && /^(if|elif|while|for|return|and|or|not|in|is|assert|del|with|yield|lambda|await)$/.test(w.name)) return null
        if (lang !== 'python' && /^(if|for|while|switch|catch|function|return|typeof|await)$/.test(w.name)) return null
        const argText = code.slice(lastComma >= 0 ? lastComma + 1 : i + 1, pos)
        return { open: i, name: w.name, base: w.base, calleeFrom: w.from, calleeTo: w.to, arg: commas, argText }
      } else return null                                // inside a list / dict / set, not a call
    } else if (c === ',' && !stack.length) {
      if (lastComma < 0) lastComma = i
      commas++
    } else if (c === ';' && !stack.length && lang !== 'python') return null     // the start of the statement
    i--
  }
  return null
}

/** "def area(w, h=2) -> int" / "(x, /)" / "S.count(sub[, start[, end]]) -> int" → { label, params: [{label, from, to}] }
 * (from / to: the parameter's place in `label`, for bold). Positional-only `/` and bare `*` markers are shown but
 * aren't parameters. */
export function parseSignature(text) {
  if (!text) return null
  // the C docstring style for optional arguments: "count(sub[, start[, end]])" → "count(sub, start, end)"
  if (/\[\s*,/.test(text)) text = text.replace(/\[\s*,\s*/g, ', ').replace(/\]+(\s*\))/, '$1')
  const open = text.indexOf('(')
  if (open < 0) return null
  let depth = 0
  let close = -1
  for (let i = open; i < text.length; i++) {
    const c = text[i]
    if ('([{'.includes(c)) depth++
    else if (')]}'.includes(c)) { depth--; if (depth === 0) { close = i; break } }
  }
  if (close < 0) close = text.length
  const params = []
  let start = open + 1
  depth = 0
  let inStr = null
  for (let i = open + 1; i <= close; i++) {
    const c = text[i]
    if (inStr) { if (c === inStr) inStr = null; continue }
    if (c === '"' || c === "'") { inStr = c; continue }
    if (i < close && '([{<'.includes(c)) depth++
    else if (i < close && ')]}>'.includes(c)) depth--
    if ((c === ',' && depth === 0) || i === close) {
      const raw = text.slice(start, i)
      const lead = raw.length - raw.trimStart().length
      const p = raw.trim()
      if (p && p !== '/' && p !== '*' && p !== '...') params.push({ label: p, from: start + lead, to: start + lead + p.length })
      start = i + 1
    }
  }
  return { label: text, params }
}

/** Which parameter the argument the cursor is in fills: by name for `key=value` (Python) — else by position, past
 * `self` / `cls` when the call is on an object, and staying on `*args` once reached. */
export function activeParam(params, call, { method = false } = {}) {
  const names = params.map((p) => p.label.replace(/^\*{1,2}/, '').split(/[=:\s]/)[0])
  const kw = /^\s*([A-Za-z_]\w*)\s*=(?!=)/.exec(call.argText || '')
  if (kw) {
    const i = names.indexOf(kw[1])
    if (i >= 0) return i
    const kwargs = params.findIndex((p) => p.label.startsWith('**'))
    return kwargs
  }
  const skip = method && /^(self|cls)$/.test(names[0] || '') ? 1 : 0
  let i = call.arg + skip
  const star = params.findIndex((p) => /^\*[^*]/.test(p.label) || p.label === '*args')
  if (star >= 0 && i > star) i = star
  return i < params.length ? i : -1
}
