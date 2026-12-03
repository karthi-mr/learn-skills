// Quick fixes (VS Code's 💡) for the problems the editors show: remove an unused import, add the missing import,
// "did you mean …?", add a missing bracket or colon, fix the indent, drop an f-string's stray `f`, apply ShellCheck's
// own suggestion. Each fix is { name, edit(code, from, to) → [{from, to, insert}] | null }, worked out from the code as
// it is when you click (from/to: where the problem's underline is now). Pure functions → tested in Node.
import { addImport, boundNames, importText } from './autoImport.js'

export function distance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return d[a.length][b.length]
}

/** The closest names to `name` (edit distance 1–2, case-insensitive ties first). */
export function closest(name, candidates, limit = 2) {
  const seen = new Set()
  return [...candidates]
    .filter((c) => c !== name && c.length > 1 && !seen.has(c) && seen.add(c))
    .map((c) => ({ c, d: c.toLowerCase() === name.toLowerCase() ? 0.5 : distance(name, c) }))
    .filter((x) => x.d <= (name.length <= 3 ? 1 : 2))
    .sort((a, b) => a.d - b.d || a.c.localeCompare(b.c))
    .filter((x, _, all) => x.d <= all[0].d)          // only the closest ones
    .slice(0, limit)
    .map((x) => x.c)
}

const lineAt = (code, pos) => {
  const start = code.lastIndexOf('\n', Math.max(0, pos - 1)) + 1
  const nl = code.indexOf('\n', pos)
  const end = nl < 0 ? code.length : nl
  return { start, end, text: code.slice(start, end) }
}
// the end of a line's code, before a trailing # / // comment (one that isn't inside a string)
function codeEnd(text, lang) {
  const marker = lang === 'python' || lang === 'bash' ? '#' : '//'
  let quote = null
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quote) { if (ch === '\\') i++; else if (ch === quote) quote = null; continue }
    if (ch === '"' || ch === "'" || ch === '`') quote = ch
    else if (text.startsWith(marker, i)) return text.slice(0, i).trimEnd().length
  }
  return text.trimEnd().length
}

/** Where `name` is on the problem's line: the occurrence that covers (or comes first after) `from`. */
function findName(code, name, from) {
  const line = lineAt(code, from)
  const re = new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}(?![\\w$])`, 'g')
  let best = null
  for (const m of line.text.matchAll(re)) {
    const s = line.start + m.index
    if (!best || (s <= from && s + name.length >= from) || (best.from < from && s >= from)) best = { from: s, to: s + name.length }
    if (s <= from && s + name.length >= from) break
  }
  return best
}

const replaceName = (name, to) => ({
  name: `Change to '${to}'`,
  edit: (code, from) => { const at = findName(code, name, from); return at ? [{ from: at.from, to: at.to, insert: to }] : null },
})

function importFixes(lang, name, ctx) {
  const entries = (ctx.imports || []).filter((e) => (e.kind === 'alias' ? e.alias : e.name) === name)
  return entries.slice(0, 3).map((e) => ({
    name: `Add “${importText(lang, e)}”`,
    edit: (code) => { const c = addImport(lang, code, e); return c ? [c] : null },
  }))
}

function didYouMean(lang, name, ctx, code, given) {
  const pool = new Set([...(ctx.builtins || []), ...boundNames(lang, code || '')])
  const names = given ? [given] : closest(name, pool)
  return names.map((n) => replaceName(name, n))
}

const PY_BRACKETS = { '(': ')', '[': ']', '{': '}' }

function pythonFixes(p, ctx, code) {
  const msg = p.message || ''
  const out = []
  // 'os' imported but unused · 'numpy as np' imported but unused · 'os.path' imported but unused
  let m = /^'([^']+)' imported but unused/.exec(msg)
  if (m) {
    const spec = m[1]
    out.push({
      name: 'Remove unused import',
      edit: (src, from) => {
        const line = lineAt(src, from)
        const imp = /^(\s*)(from\s+[\w.]+\s+import\s+|import\s+)(.+?)\s*$/.exec(line.text)
        if (!imp) return null
        const isFrom = imp[2].startsWith('from')
        const alias = spec.includes(' as ') ? spec.split(' as ')[1].trim() : null
        const target = isFrom ? spec.split('.').pop() : spec              // from os import path → 'os.path'
        const parts = imp[3].replace(/[()]/g, '').split(',').map((s) => s.trim()).filter(Boolean)
        const keep = parts.filter((part) => {
          const pm = /^([\w.]+)(?:\s+as\s+(\w+))?$/.exec(part)
          if (!pm) return true
          return alias ? pm[2] !== alias : Boolean(pm[2]) || pm[1] !== target
        })
        if (keep.length === parts.length) return null
        if (!keep.length) {                         // the whole line goes (with its line break)
          const end = line.end < src.length ? line.end + 1 : line.end
          const start = line.end >= src.length && line.start > 0 ? line.start - 1 : line.start
          return [{ from: start, to: end, insert: '' }]
        }
        return [{ from: line.start, to: line.end, insert: `${imp[1]}${imp[2]}${keep.join(', ')}` }]
      },
    })
    return out
  }
  // undefined name 'Counter' · NameError: name 'Countr' is not defined. Did you mean: 'Counter'?
  m = /undefined name '(\w+)'/.exec(msg) || /name '(\w+)' is not defined/.exec(msg)
  if (m) {
    const name = m[1]
    const said = /Did you mean: '(\w+)'/.exec(msg)
    out.push(...importFixes('python', name, ctx))
    out.push(...didYouMean('python', name, ctx, code, said?.[1]))
    return out
  }
  m = /'([([{])' was never closed/.exec(msg)
  if (m) {
    const close = PY_BRACKETS[m[1]]
    out.push({ name: `Add the missing '${close}'`, edit: (src, from) => { const line = lineAt(src, from); const at = line.start + codeEnd(line.text, 'python'); return [{ from: at, to: at, insert: close }] } })
    return out
  }
  if (/expected ':'/.test(msg)) {
    out.push({ name: "Add ':' at the end of the line", edit: (src, from) => { const line = lineAt(src, from); const at = line.start + codeEnd(line.text, 'python'); return [{ from: at, to: at, insert: ':' }] } })
    return out
  }
  if (/expected an indented block/.test(msg)) {
    const unit = ' '.repeat(ctx.indent || 4)
    out.push({
      name: 'Indent this line',
      edit: (src, from) => {
        // the problem may point at the line before the block (def …:) or at the unindented line itself
        let line = lineAt(src, from)
        if (/:\s*(#.*)?$/.test(line.text) && line.end < src.length) line = lineAt(src, line.end + 1)
        return [{ from: line.start, to: line.start, insert: unit }]
      },
    })
    return out
  }
  if (/unexpected indent|unindent does not match/.test(msg)) {
    out.push({
      name: 'Match the indent of the line above',
      edit: (src, from) => {
        const line = lineAt(src, from)
        let prev = line.start - 1
        let indent = ''
        while (prev > 0) {
          const pl = lineAt(src, prev)
          if (pl.text.trim()) { indent = /^\s*/.exec(pl.text)[0]; if (/:\s*(#.*)?$/.test(pl.text)) indent += ' '.repeat(ctx.indent || 4); break }
          prev = pl.start - 1
        }
        const cur = /^\s*/.exec(line.text)[0]
        return cur === indent ? null : [{ from: line.start, to: line.start + cur.length, insert: indent }]
      },
    })
    return out
  }
  if (/f-string is missing placeholders/.test(msg) || p.code === 'FStringMissingPlaceholders') {
    out.push({
      name: "Remove the 'f' (nothing to fill in)",
      edit: (src, from) => {
        const line = lineAt(src, from)
        const rel = Math.max(0, from - line.start)
        const m2 = /\b[fF](?=["'])/g
        let hit = null
        for (const x of line.text.matchAll(m2)) { if (!hit || x.index <= rel + 1) hit = x; if (x.index >= rel) break }
        return hit ? [{ from: line.start + hit.index, to: line.start + hit.index + 1, insert: '' }] : null
      },
    })
  }
  return out
}

function jsFixes(lang, p, ctx, code) {
  const msg = p.message || ''
  const out = []
  // ReferenceError: x is not defined (a run) · Cannot find name 'x'. Did you mean 'y'? (tsc)
  const m = /ReferenceError: ([\w$]+) is not defined/.exec(msg) || /Cannot find name '([\w$]+)'/.exec(msg)
  if (m) {
    const said = /Did you mean '([\w$]+)'/.exec(msg)
    out.push(...importFixes(lang, m[1], ctx))
    out.push(...didYouMean(lang, m[1], ctx, code, said?.[1]))
  }
  return out
}

function lineColOffset(code, line, col) {
  let pos = 0
  for (let i = 1; i < line; i++) { const nl = code.indexOf('\n', pos); if (nl < 0) return code.length; pos = nl + 1 }
  return Math.min(code.length, pos + Math.max(0, col - 1))
}

function bashFixes(p) {
  if (!p.fix?.length) return []
  return [{
    name: 'Apply ShellCheck’s fix',
    edit: (code) => p.fix
      .map((r) => ({ from: lineColOffset(code, r.line, r.col), to: lineColOffset(code, r.end_line, r.end_col), insert: r.text }))
      .sort((a, b) => a.from - b.from || a.to - b.to),
  }]
}

// Unknown property: 'colr'. Did you mean 'color'? → rename it (the underline covers exactly the property name)
function cssFixes(p) {
  const m = /^Unknown property: '([\w-]+)'\. Did you mean '([\w-]+)'\?/.exec(p.message || '')
  if (!m) return []
  return [{ name: `Change to '${m[2]}'`, edit: (code, from, to) => (code.slice(from, to) === m[1] ? [{ from, to, insert: m[2] }] : null) }]
}

/** The quick fixes for one problem. `ctx`: { imports: [auto-import entries], builtins: [names], indent } */
export function quickFixes(lang, problem, ctx = {}, code = '') {
  switch (lang) {
    case 'python': return pythonFixes(problem, ctx, code)
    case 'javascript': case 'js': case 'typescript': case 'ts': return jsFixes(lang === 'js' ? 'javascript' : lang === 'ts' ? 'typescript' : lang, problem, ctx, code)
    case 'bash': case 'shell': return bashFixes(problem)
    case 'css': case 'html': return cssFixes(problem)
    default: return []
  }
}
