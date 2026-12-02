// Problems in the code editors, like VS Code: squiggles, gutter markers, hover and the Problems panel.
// This file turns what the runners report (tracebacks, compiler output) into problems on lines, finds syntax errors in
// the parse tree for languages checked in the browser, and turns problems into CodeMirror diagnostics.
// Problem: { line, col?, endLine?, endCol?, severity: 'error' | 'warning' | 'info', message, source?, code? } (1-based)
// Pure functions — tested in Node (problems.test.mjs).

const lastMatch = (re, text) => { let m; let last = null; while ((m = re.exec(text))) last = m; return last }

/** Python traceback / syntax error from a run → the problem on the line it happened in `file` (its last frame there). */
export function pythonRunProblems(stderr, file = 'main.py') {
  if (!stderr) return []
  const esc = file.replace(/[.\-/]/g, '\\$&')
  // `File "shapes/area.py"` (the runner strips its sandbox folder) — an absolute prefix is allowed, a folder of yours isn't
  const frame = lastMatch(new RegExp(`File "(?:/[^"]*/)?${esc}", line (\\d+)`, 'g'), stderr)
  if (!frame) return []
  const lines = stderr.trimEnd().split('\n')
  const message = [...lines].reverse().find((l) => /^[A-Za-z_][\w.]*(Error|Exception|Warning|Interrupt|Exit)\b/.test(l)) || lines[lines.length - 1]
  // the source line Python printed, and the ^ / ~~~^^^ marker under it → the column(s)
  const after = stderr.slice(frame.index).split('\n')
  let col = null
  let endCol = null
  const src = after[1]
  const mark = after[2]
  if (src !== undefined && mark !== undefined && /^\s*[~^]+\s*$/.test(mark)) {
    const indent = src.length - src.trimStart().length
    const start = mark.search(/[~^]/)
    col = start - indent + 1                        // Python shows the line without its indent: count from there
    endCol = col + mark.trim().length
  }
  return [{ line: Number(frame[1]), col, endCol, afterIndent: col != null, severity: 'error', message: message.trim(), source: 'Run' }]
}

/** Node.js error from a JavaScript run (main.mjs) → the problem on its line. */
export function nodeRunProblems(stderr, file = 'main.mjs') {
  if (!stderr) return []
  const esc = file.replace(/[.\-/]/g, '\\$&')
  const at = new RegExp(`(?:^|[\\s(]|file:///\\S*?/)(?:\\./)?${esc}:(\\d+)(?::(\\d+))?`).exec(stderr)
  if (!at) return []
  const message = stderr.split('\n').find((l) => /^[A-Z]\w*(Error|Exception)\b/.test(l.trim())) || stderr.split('\n').find((l) => l.trim()) || 'Error'
  return [{ line: Number(at[1]), col: at[2] ? Number(at[2]) : null, severity: 'error', message: message.trim(), source: 'Run' }]
}

/** Bash "main.sh: line 3: foo: command not found" (or "./lib/greet.sh: line 2: …") → problems in `file`. */
export function bashRunProblems(stderr, file = 'main.sh') {
  if (!stderr) return []
  const out = []
  const esc = file.replace(/[.\-/]/g, '\\$&')
  for (const m of stderr.matchAll(new RegExp(`(?:^|[\\s:])(?:\\./|/\\S*/)?${esc}: line (\\d+): (.+)`, 'g'))) out.push({ line: Number(m[1]), severity: 'error', message: m[2].trim(), source: 'Run' })
  return out
}

/** TypeScript type errors from tsc ({line, col, code, message}). */
export const tsTypeProblems = (errors) => (errors || []).map((e) => ({ line: e.line, col: e.col, severity: 'error', message: e.message, source: 'TypeScript', code: e.code }))

/** esbuild ("✘ [ERROR] message … App.jsx:2:22:", "components/Card.jsx:4:9:") → problems (React compile errors) in
 * `file` (null: App.jsx / App.tsx). */
export function esbuildProblems(text, file = null) {
  if (!text) return []
  const out = []
  for (const m of text.matchAll(/\[ERROR\] ([^\n]+)\n\s*\n\s*([\w./-]+\.(?:jsx|tsx|js|ts|css|json)):(\d+):(\d+):/g)) {
    const at = m[2].replace(/^\.\//, '')
    if (file ? at !== file : !/^App\.(jsx|tsx)$/.test(at)) continue
    out.push({ line: Number(m[3]), col: Number(m[4]) + 1, severity: 'error', message: m[1].trim(), source: 'esbuild' })
  }
  return out
}

/** How many esbuild errors each file has → { 'components/Card.jsx': 1, … }. */
export function esbuildProblemCounts(text) {
  const out = {}
  for (const m of (text || '').matchAll(/\[ERROR\] [^\n]+\n\s*\n\s*([\w./-]+\.(?:jsx|tsx|js|ts|css|json)):\d+:\d+:/g)) {
    const at = m[1].replace(/^\.\//, '')
    out[at] = (out[at] || 0) + 1
  }
  return out
}

/** A PostgreSQL error with a position (lib/sqlEngine.js describeError) → a problem. */
export const sqlErrorProblems = (error) => (error?.line ? [{ line: error.line, col: error.col, severity: 'error', message: error.message, source: 'PostgreSQL', code: error.code }] : [])

/** Problems from a run, by language — for the file `file` (the Playground's other files have their own editors). */
export function runProblems(lang, out, file = null) {
  if (!out) return []
  switch (lang) {
    case 'python': return pythonRunProblems(out.stderr, file || 'main.py')
    case 'javascript': case 'js': return nodeRunProblems(out.stderr, file || 'main.mjs')
    case 'bash': return bashRunProblems(out.stderr, !file || file === 'script.sh' ? 'main.sh' : file)   // the tab's script.sh runs as main.sh
    case 'typescript': case 'ts': return tsTypeProblems((out.type_errors || []).filter((e) => (e.file || 'main.ts') === (file || 'main.ts')))
    default: return []
  }
}

/** Places in a run's output that point at a line of a file ("File "utils.py", line 3", "main.mjs:4:7",
 * "main.sh: line 2:") → [{ start, end, file, line, col }] (offsets in `text`), for clickable links. */
export function outputLinks(lang, text, files) {
  if (!text) return []
  const names = [...new Set(files)]
  // a path in the output → the file of the tab: a relative path must be the file's path (lib/area.py ≠ area.py);
  // an absolute one (a sandbox or file:// path) is the file it ends with
  const resolve = (raw) => {
    const p = raw.replace(/^\.\//, '')
    if (names.includes(p)) return p
    const hit = p.startsWith('/') ? names.filter((n) => p.endsWith(`/${n}`)).sort((a, b) => b.length - a.length)[0] : null
    if (hit) return hit
    if (lang === 'bash' && (p === 'main.sh' || (p.startsWith('/') && p.endsWith('/main.sh'))) && names.includes('script.sh')) return 'script.sh'
    return null
  }
  const out = []
  const push = (m, raw, line, col) => { const file = resolve(raw); if (file) out.push({ start: m.index, end: m.index + m[0].length, file, line: Number(line), col: col ? Number(col) : 1 }) }
  if (lang === 'python') for (const m of text.matchAll(/File "([^"]+)", line (\d+)/g)) push(m, m[1], m[2])
  else if (lang === 'bash') for (const m of text.matchAll(/(?<![\w\-./])((?:\.?\/)?[\w\-./]*\.sh): line (\d+)/g)) push(m, m[1], m[2])
  else for (const m of text.matchAll(/(?<![\w\-.])(?:file:\/\/)?((?:\.?\/)?[\w\-./]*\.(?:mjs|js|ts)):(\d+)(?::(\d+))?/g)) push(m, m[1], m[2], m[3])
  return out
}

/**
 * Syntax errors from a Lezer parse tree (languages checked in the browser: JavaScript, TypeScript, JSX, HTML, CSS).
 * `tree` is the result of syntaxTree(state), `doc` the document. Error nodes next to each other count once.
 */
export function treeSyntaxProblems(tree, doc, limit = 20) {
  const out = []
  let lastEnd = -10
  tree.iterate({
    enter(node) {
      if (!node.type.isError) return undefined
      if (node.from <= lastEnd + 1) { lastEnd = Math.max(lastEnd, node.to); return false }
      lastEnd = node.to
      const line = doc.lineAt(node.from)
      out.push({ line: line.number, col: node.from - line.from + 1, endCol: node.to > node.from ? node.to - line.from + 1 : null, severity: 'error', message: 'Syntax error', source: 'Parser' })
      return out.length < limit ? false : false
    },
  })
  return out.slice(0, limit)
}

/** Problem (1-based lines/columns) → CodeMirror Diagnostic {from, to, severity, message, source}. */
export function toDiagnostic(doc, p) {
  const lineNo = Math.min(Math.max(1, p.line || 1), doc.lines)
  const line = doc.line(lineNo)
  const text = line.text
  if (p.afterIndent && p.col) {                    // columns counted after the line's indent (Python tracebacks)
    const indent = text.length - text.trimStart().length
    return toDiagnostic(doc, { ...p, afterIndent: false, col: p.col + indent, endCol: p.endCol ? p.endCol + indent : null })
  }
  let from = line.from + (p.col ? Math.min(Math.max(0, p.col - 1), text.length) : text.length - text.trimStart().length)
  // "'os' imported but unused" reported at `import`: underline the name itself, like VS Code
  const named = /^'([\w.]+)'/.exec(p.message || '')
  if (named && p.col && !text.slice(from - line.from).startsWith(named[1])) {
    const at = text.search(new RegExp(`\\b${named[1].replace(/\./g, '\\.')}\\b`))
    if (at >= 0) return toDiagnostic(doc, { ...p, col: at + 1, endCol: at + 1 + named[1].length })
  }
  let to
  if (p.endLine && p.endLine > lineNo && p.endLine <= doc.lines) {
    const end = doc.line(p.endLine)
    to = end.from + Math.min(Math.max(0, (p.endCol || 1) - 1), end.text.length)
  } else if (p.endCol && p.endCol - 1 > from - line.from) {
    to = line.from + Math.min(p.endCol - 1, text.length)
  } else if (p.col) {
    const word = /^[\w$]+/.exec(text.slice(from - line.from))                // the name or word that starts there
    to = from + (word ? word[0].length : 1)
  } else {
    to = line.to                                                            // the whole line (minus its indent)
  }
  if (to > line.to && !(p.endLine > lineNo)) to = line.to
  if (to <= from) {                                                         // empty spot (end of line) → mark one char
    if (from >= line.to && from > line.from) from -= 1
    to = Math.max(from + 1, Math.min(line.to, from + 1))
    if (to > doc.length) { to = doc.length; from = Math.max(0, to - 1) }
  }
  return {
    from, to,
    severity: p.severity === 'warning' ? 'warning' : p.severity === 'info' ? 'info' : 'error',
    message: p.message,
    source: p.code ? `${p.source || ''} ${p.code}`.trim() : p.source,
  }
}

/** Counts by severity, for the problems bar. */
export function countProblems(diagnostics) {
  const c = { error: 0, warning: 0, info: 0 }
  for (const d of diagnostics) c[d.severity === 'hint' ? 'info' : d.severity] = (c[d.severity === 'hint' ? 'info' : d.severity] || 0) + 1
  return c
}
