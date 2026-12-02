// The Playground code tabs' files: main.py (or main.mjs, main.ts, script.sh) plus up to 8 more — utils.py, helpers.js,
// data.csv… — written next to the main file when it runs, so `from utils import add` / `import { add } from './utils.js'`
// work. And the run history (the last runs of each tab, kept in this browser). Pure functions → tested in Node.

export const MAX_EXTRA_FILES = 8
const EXTS = {
  python: ['py', 'txt', 'csv', 'json', 'md'],
  javascript: ['js', 'mjs', 'json', 'txt', 'csv', 'md'],
  typescript: ['ts', 'json', 'txt', 'csv', 'md'],
  bash: ['sh', 'txt', 'csv', 'json', 'md'],
}
// the runners' own files (backend/app/grader/service.py RESERVED_FILES) can't be used
const RESERVED = new Set(['main.py', 'main.mjs', 'main.ts', 'main.sh', 'out.mjs', 'tsconfig.json', 'package.json', 'dom.mjs', 'page.in.html', 'page.html'])
const NAME = /^[A-Za-z_][A-Za-z0-9_-]{0,40}\.([a-z]+)$/

/** '' when `name` can be a new (or renamed) file of this tab, else why not. */
export function fileNameProblem(lang, name, existing = []) {
  const n = name.trim()
  if (!n) return 'Type a file name'
  const m = NAME.exec(n)
  const exts = EXTS[lang] || []
  if (!m) return `Use letters, digits, _ or - and an extension (${exts.map((e) => `.${e}`).join(' ')})`
  if (!exts.includes(m[1])) return `This tab's files end in ${exts.map((e) => `.${e}`).join(', ')}`
  if (RESERVED.has(n)) return `${n} is used by the runner — pick another name`
  if (existing.includes(n)) return `There's already a ${n}`
  if (lang === 'python' && /^(random|math|json|os|sys|re|time|string|statistics|collections|typing|csv|copy|types|abc|io)\.py$/.test(n)) return `${n} would hide Python's own ${n.slice(0, -3)} module — pick another name`
  return ''
}

const BASE = { python: 'utils', javascript: 'utils', typescript: 'utils', bash: 'lib' }
const EXT = { python: 'py', javascript: 'js', typescript: 'ts', bash: 'sh' }

/** A free name for a new file: utils.py, utils2.py… */
export function nextFileName(lang, existing = []) {
  for (let i = 1; i < 100; i++) {
    const n = `${BASE[lang] || 'file'}${i === 1 ? '' : i}.${EXT[lang] || 'txt'}`
    if (!existing.includes(n)) return n
  }
  return `file.${EXT[lang] || 'txt'}`
}

/** What a new file starts with: a tiny example and how to use it from the main file. */
export function starterContent(lang, name) {
  const mod = name.replace(/\.[a-z]+$/, '')
  if (name.endsWith('.py')) return `"""Helpers for main.py. Use them there with:  from ${mod} import greet"""\n\n\ndef greet(name: str) -> str:\n    return f"Hello, {name}!"\n`
  if (/\.m?js$/.test(name)) return `// Helpers for main.mjs. Use them there with:  import { greet } from './${name}'\n\nexport function greet(name) {\n  return \`Hello, \${name}!\`\n}\n`
  if (name.endsWith('.ts')) return `// Helpers for main.ts. Use them there with:  import { greet } from './${mod}'\n\nexport function greet(name: string): string {\n  return \`Hello, \${name}!\`\n}\n`
  if (name.endsWith('.sh')) return `# Functions for script.sh. Use them there with:  source ./${name}\n\ngreet() {\n  echo "Hello, $1!"\n}\n`
  if (name.endsWith('.json')) return '{\n  "name": "Asha"\n}\n'
  if (name.endsWith('.csv')) return 'name,score\nAsha,91\nBen,78\n'
  return ''
}

/** The editor language of a file in a tab ('' = plain text). */
export function fileLang(tabLang, name) {
  if (/\.py$/.test(name)) return 'python'
  if (/\.m?js$/.test(name)) return 'javascript'
  if (/\.ts$/.test(name)) return 'typescript'
  if (/\.sh$/.test(name)) return 'bash'
  return name.includes('.') ? 'text' : tabLang
}

/** Saved / shared / handed-off state → [{name, content}] with the main file first. */
export function normaliseFiles(mainName, code, extra) {
  const out = [{ name: mainName, content: code ?? '' }]
  for (const f of Array.isArray(extra) ? extra : []) {
    if (f && typeof f.name === 'string' && f.name !== mainName && !out.some((x) => x.name === f.name)) out.push({ name: f.name, content: String(f.content ?? '') })
    if (out.length > MAX_EXTRA_FILES) break
  }
  return out
}

// ---------------------------------------------------------------- run history
export const HISTORY_SIZE = 15
const histKey = (lang) => `skillforge.playground.${lang}.history`
const cut = (s, n) => (s && s.length > n ? `${s.slice(0, n)}\n… (cut)` : s || '')

/** A run as it's kept: the files and input that ran, and its output (trimmed). */
export function historyEntry(files, stdin, out, at = Date.now()) {
  return {
    id: `${at}-${Math.random().toString(36).slice(2, 7)}`, at, files: files.map((f) => ({ name: f.name, content: f.content })), stdin: stdin || '',
    out: { stdout: cut(out.stdout, 4000), stderr: cut(out.stderr, 2000), exit_code: out.exit_code, duration_ms: out.duration_ms, type_errors: (out.type_errors || []).slice(0, 30) },
  }
}

/** The list with `entry` first: at most HISTORY_SIZE runs, and a run of exactly the same code and input replaces the older copy. */
export function pushHistory(list, entry) {
  const same = (a) => a.stdin === entry.stdin && JSON.stringify(a.files) === JSON.stringify(entry.files)
  return [entry, ...(list || []).filter((e) => !same(e))].slice(0, HISTORY_SIZE)
}

export function loadHistory(lang) {
  try { const v = JSON.parse(localStorage.getItem(histKey(lang))); return Array.isArray(v) ? v : [] } catch { return [] }
}
export function saveHistory(lang, list) {
  try { localStorage.setItem(histKey(lang), JSON.stringify(list)) } catch { /* full or blocked: not remembered */ }
}
