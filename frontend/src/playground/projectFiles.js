// The Playground code tabs' files: main.py (or main.mjs, main.ts, script.sh) plus up to 20 more — utils.py,
// shapes/area.py, lib/math.js, data/scores.csv… — written next to the main file (folders and all) when it runs, so
// `from shapes.area import square` / `import { add } from './lib/math.js'` / `source ./lib/greet.sh` work. And the run history (the last runs of each tab, kept in this browser). Pure functions → tested in Node.

export const MAX_EXTRA_FILES = 20
export const MAX_DEPTH = 3                  // folders inside folders: shapes/2d/area.py is fine, a/b/c/d/x.py isn't
// Besides the code tabs: 'jsx' / 'tsx' (the React tab: App.jsx + components, utils, CSS), 'notebook' (the files in the
// Python notebook's working folder) and 'git' (the repository's working tree — any file name git would take).
const REACT_EXTS = ['jsx', 'tsx', 'js', 'ts', 'css', 'json', 'md', 'txt']
const EXTS = {
  python: ['py', 'txt', 'csv', 'json', 'md'],
  javascript: ['js', 'mjs', 'json', 'txt', 'csv', 'md'],
  typescript: ['ts', 'json', 'txt', 'csv', 'md'],
  bash: ['sh', 'txt', 'csv', 'json', 'md'],
  jsx: REACT_EXTS,
  tsx: REACT_EXTS,
  notebook: ['py', 'txt', 'csv', 'tsv', 'json', 'md'],
}
// 'project': a module project's files (backend/app/routers/projects.py CODE_PATH) — any plain name, like git's
const LIMITS = { git: 60, notebook: 30, project: 59 }
const ANY_NAME = new Set(['git', 'project'])
/** How many files a tab (or the notebook / repository) can have besides its main file. */
export const maxFiles = (lang) => LIMITS[lang] || MAX_EXTRA_FILES
/** Python rules (packages, module names) apply to the .py files of these. */
export const isPythonLike = (lang) => lang === 'python' || lang === 'notebook'
// the runners' own files (backend/app/grader/service.py RESERVED_FILES / RESERVED_FOLDERS) can't be used
const RESERVED_CODE = ['main.py', 'main.mjs', 'main.ts', 'main.sh', 'out.mjs', 'tsconfig.json', 'package.json', 'dom.mjs', 'page.in.html', 'page.html']
const REACT_RESERVED = ['App.jsx', 'App.tsx', 'entry.jsx', 'out.js', 'out.css', 'package.json']
const RESERVED_BY_LANG = { jsx: REACT_RESERVED, tsx: REACT_RESERVED, notebook: ['kernel.py'], git: [], project: [] }
const reserved = (lang) => new Set(RESERVED_BY_LANG[lang] || RESERVED_CODE)
const RESERVED_FOLDERS = new Set(['node_modules', '__pycache__', '.git', '.mplconfig'])
// the notebook's data/ folder holds the sample datasets (read-only)
const RESERVED_FOLDERS_BY_LANG = { notebook: ['data'] }
const GIT_PART = /^(?!\.{1,2}$)[A-Za-z0-9_.][A-Za-z0-9_.-]{0,60}$/
const PY_SHADOWS = /^(random|math|json|os|sys|re|time|string|statistics|collections|typing|csv|copy|types|abc|io|logging|enum|functools|itertools|pathlib|datetime|dataclasses|unittest)$/
const FILE = /^[A-Za-z_][A-Za-z0-9_-]{0,40}\.([a-z]+)$/
const FOLDER = /^[A-Za-z_][A-Za-z0-9_-]{0,40}$/

export const baseName = (path) => path.slice(path.lastIndexOf('/') + 1)
export const dirName = (path) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '')
export const joinPath = (folder, name) => (folder ? `${folder}/${name}` : name)

/** Every folder of the tab: the ones files sit in (and their parents) and the empty ones you made. */
export function allFolders(files = [], folders = []) {
  const out = new Set()
  const addUp = (p) => { while (p) { out.add(p); p = dirName(p) } }
  for (const f of files) addUp(dirName(f.name))
  for (const d of folders) addUp(d)
  return out
}

/** '' when `path` (utils.py, shapes/area.py) can be a new (or renamed) file of this tab, else why not. */
export function fileNameProblem(lang, path, existing = [], folders = []) {
  const n = path.trim()
  if (!n) return 'Type a file name'
  const exts = EXTS[lang] || []
  const parts = n.split('/')
  const file = parts.pop()
  if (parts.length > MAX_DEPTH) return `Folders can go ${MAX_DEPTH} deep at most`
  const folderProblem = partProblem(lang, parts)
  if (folderProblem) return folderProblem
  if (ANY_NAME.has(lang)) {                     // a repository / project takes any plain name: README, .gitignore, Dockerfile…
    if (!GIT_PART.test(file)) return 'Use letters, digits, . _ or - (no spaces)'
    if (file === '.git') return '.git is where git keeps its own data — pick another name'
  } else {
    const m = FILE.exec(file)
    if (!m) return `Use letters, digits, _ or - and an extension (${exts.map((e) => `.${e}`).join(' ')})`
    if (!exts.includes(m[1])) return `${lang === 'notebook' ? 'Notebook files' : "This tab's files"} end in ${exts.map((e) => `.${e}`).join(', ')}`
  }
  if (reserved(lang).has(n)) return `${n} is used by the ${lang === 'notebook' ? 'kernel' : 'runner'} — pick another name`
  if (existing.includes(n)) return `There's already a ${n}`
  if (allFolders([], folders).has(n) || existing.some((e) => e.startsWith(`${n}/`))) return `There's a folder called ${n}`
  if (isPythonLike(lang) && file.endsWith('.py')) {
    if (!parts.length && PY_SHADOWS.test(file.slice(0, -3))) return `${n} would hide Python's own ${file.slice(0, -3)} module — pick another name`
    if (!parts.length && file === '__init__.py') return '__init__.py belongs in a folder (it makes the folder a package)'
    if ([...parts, file.slice(0, -3)].some((x) => x.includes('-'))) return "Python can't import a name with '-' in it — use _ instead"
  }
  return ''
}

/** '' when `path` can be a new (or renamed) folder, else why not. */
export function folderNameProblem(lang, path, files = [], folders = []) {
  const n = path.trim().replace(/\/+$/, '')
  if (!n) return 'Type a folder name'
  const parts = n.split('/')
  if (parts.length > MAX_DEPTH) return `Folders can go ${MAX_DEPTH} deep at most`
  const problem = partProblem(lang, parts)
  if (problem) return problem
  if (allFolders(files, folders).has(n)) return `There's already a folder ${n}`
  if (files.some((f) => f.name === n)) return `There's a file called ${n}`
  if (isPythonLike(lang) && parts.some((x) => x.includes('-'))) return "Python can't import a folder with '-' in it — use _ instead"
  if (isPythonLike(lang) && parts.length === 1 && PY_SHADOWS.test(n)) return `${n} would hide Python's own ${n} module — pick another name`
  return ''
}

/** Why the folder names in `parts` can't be used ('' = they can). */
function partProblem(lang, parts) {
  for (const [i, d] of parts.entries()) {
    if (ANY_NAME.has(lang) ? !GIT_PART.test(d) : !FOLDER.test(d)) return `“${d || '(empty)'}” can't be a folder name — use letters, digits, _ or -`
    if (RESERVED_FOLDERS.has(d)) return `${d} is a special folder — pick another name`
    if (i === 0 && (RESERVED_FOLDERS_BY_LANG[lang] || []).includes(d)) return `${d}/ holds the sample datasets (read-only) — pick another name`
  }
  return ''
}

const BASE = { python: 'utils', javascript: 'utils', typescript: 'utils', bash: 'lib', jsx: 'Button', tsx: 'Button', notebook: 'helpers', git: 'notes', project: 'helpers' }
const EXT = { python: 'py', javascript: 'js', typescript: 'ts', bash: 'sh', jsx: 'jsx', tsx: 'tsx', notebook: 'py', git: 'txt' }

/** A free name for a new file (in `folder`): utils.py, utils2.py… */
export function nextFileName(lang, existing = [], folder = '', ext = null) {
  const e = ext || EXT[lang] || 'txt'
  for (let i = 1; i < 100; i++) {
    const n = joinPath(folder, `${BASE[lang] || 'file'}${i === 1 ? '' : i}.${e}`)
    if (!existing.includes(n)) return n
  }
  return joinPath(folder, `file.${e}`)
}

/** A free name for a new folder (in `parent`): helpers, helpers2… (Python: a package name). */
export function nextFolderName(lang, files = [], folders = [], parent = '') {
  const taken = allFolders(files, folders)
  const base = isPythonLike(lang) ? 'mypackage' : lang === 'jsx' || lang === 'tsx' ? 'components' : lang === 'git' ? 'docs' : 'lib'
  for (let i = 1; i < 100; i++) {
    const n = joinPath(parent, `${base}${i === 1 ? '' : i}`)
    if (!taken.has(n) && !files.some((f) => f.name === n)) return n
  }
  return joinPath(parent, 'folder')
}

/** How the main file uses `path`: the line to write there (the explorer shows it too). */
export function usageLine(lang, path) {
  const mod = path.replace(/\.[a-z]+$/, '')
  if (lang === 'jsx' || lang === 'tsx') {
    if (path.endsWith('.css')) return `import './${path}'`
    if (/\.(jsx|tsx)$/.test(path)) return `import ${componentName(path)} from './${mod}'`
    if (/\.(js|ts)$/.test(path)) return `import { greet } from './${mod}'`
    return ''
  }
  if (path.endsWith('.py')) {
    return `from ${mod.replace(/\/__init__$/, '').replace(/\//g, '.')} import greet`
  }
  if (/\.m?js$/.test(path)) return `import { greet } from './${path}'`
  if (path.endsWith('.ts')) return `import { greet } from './${mod}'`
  if (path.endsWith('.sh')) return `source ./${path}`
  return ''
}

/** Button.jsx → Button, my-card.tsx → MyCard (a component name for a file). */
export function componentName(path) {
  const n = baseName(path).replace(/\.\w+$/, '').replace(/(^|[-_])(\w)/g, (_, __, c) => c.toUpperCase()).replace(/[^\w$]/g, '')
  return /^[A-Z]/.test(n) ? n : `C${n}`
}

/** What a new file starts with: a tiny example and how to use it from the main file. */
export function starterContent(lang, path) {
  const name = baseName(path)
  const use = usageLine(lang, path)
  if (lang === 'git') return ''
  if (lang === 'jsx' || lang === 'tsx') {
    const app = `App.${lang}`
    if (/\.(jsx|tsx)$/.test(name)) {
      const c = componentName(path)
      const props = name.endsWith('.tsx') ? '{ children }: { children?: React.ReactNode }' : '{ children }'
      return `// Use it in ${app} with:  ${use}\n\nexport default function ${c}(${props}) {\n  return <div className="${c.toLowerCase()}">{children ?? '${c}'}</div>\n}\n`
    }
    if (name.endsWith('.css')) return `/* Styles for the preview. Load them in ${app} with:  ${use} */\n\nbody {\n  font-family: system-ui, sans-serif;\n}\n`
    if (/\.(js|ts)$/.test(name)) return `// Helpers. Use them in ${app} with:  ${use}\n\nexport function greet(name${name.endsWith('.ts') ? ': string' : ''}) {\n  return \`Hello, \${name}!\`\n}\n`
  }
  if (lang === 'notebook' && name.endsWith('.py') && name !== '__init__.py') {
    return `"""Helpers for the notebook. Use them in a cell with:  ${use}\n(edited it? Restart the kernel, or importlib.reload the module, to load the new version)"""\n\n\ndef greet(name: str) -> str:\n    return f"Hello, {name}!"\n`
  }
  if (name === '__init__.py') {
    const pkg = dirName(path).replace(/\//g, '.')
    return `"""The ${pkg} package. Code here runs on  import ${pkg};  names defined here can be imported with  from ${pkg} import …"""\n`
  }
  if (name.endsWith('.py')) return `"""Helpers for main.py. Use them there with:  ${use}"""\n\n\ndef greet(name: str) -> str:\n    return f"Hello, {name}!"\n`
  if (/\.m?js$/.test(name)) return `// Helpers for main.mjs. Use them there with:  ${use}\n\nexport function greet(name) {\n  return \`Hello, \${name}!\`\n}\n`
  if (name.endsWith('.ts')) return `// Helpers for main.ts. Use them there with:  ${use}\n\nexport function greet(name: string): string {\n  return \`Hello, \${name}!\`\n}\n`
  if (name.endsWith('.sh')) return `# Functions for script.sh. Use them there with:  ${use}\n\ngreet() {\n  echo "Hello, $1!"\n}\n`
  if (name.endsWith('.json')) return '{\n  "name": "Asha"\n}\n'
  if (name.endsWith('.csv')) return 'name,score\nAsha,91\nBen,78\n'
  return ''
}

/** The editor language of a file in a tab ('' = plain text). */
export function fileLang(tabLang, name) {
  if (/\.py$/.test(name)) return 'python'
  if (/\.m?js$/.test(name)) return 'javascript'
  if (/\.ts$/.test(name)) return 'typescript'
  if (/\.jsx$/.test(name)) return 'jsx'
  if (/\.tsx$/.test(name)) return 'tsx'
  if (/\.css$/.test(name)) return 'css'
  if (/\.html?$/.test(name)) return 'html'
  if (/\.sh$/.test(name)) return 'bash'
  if (/\.mongodb$/.test(name)) return 'mongodb'
  return name.includes('.') || tabLang === 'git' || tabLang === 'notebook' ? 'text' : tabLang
}

/** Saved / shared / handed-off state → [{name, content}] with the main file first. */
export function normaliseFiles(mainName, code, extra, limit = MAX_EXTRA_FILES) {
  const out = [{ name: mainName, content: code ?? '' }]
  for (const f of Array.isArray(extra) ? extra : []) {
    if (out.length > limit) break
    if (f && typeof f.name === 'string' && f.name !== mainName && !out.some((x) => x.name === f.name)) out.push({ name: f.name, content: String(f.content ?? '') })
  }
  return out
}

/** The explorer's tree: folders first, then files, each sorted by name — the main file always on top.
 * → [{ type: 'folder', path, name, depth, children } | { type: 'file', path, name, depth }] */
export function fileTree(files = [], folders = [], mainName = null) {
  const root = { children: [] }
  const nodes = new Map([['', root]])
  const folder = (path) => {
    if (nodes.has(path)) return nodes.get(path)
    const parent = folder(dirName(path))
    const node = { type: 'folder', path, name: baseName(path), depth: path.split('/').length - 1, children: [] }
    parent.children.push(node)
    nodes.set(path, node)
    return node
  }
  for (const d of [...allFolders(files, folders)].sort()) folder(d)
  for (const f of files) folder(dirName(f.name)).children.push({ type: 'file', path: f.name, name: baseName(f.name), depth: f.name.split('/').length - 1 })
  const sort = (list) => {
    list.sort((a, b) => (a.path === mainName ? -1 : b.path === mainName ? 1 : 0) || (a.type === b.type ? 0 : a.type === 'folder' ? -1 : 1) || a.name.localeCompare(b.name))
    for (const n of list) if (n.children) sort(n.children)
    return list
  }
  return sort(root.children)
}

/** Rename / move a folder: every path under `from` moves under `to`. → { files, folders } */
export function renameFolder(files, folders, from, to) {
  const move = (p) => (p === from ? to : p.startsWith(`${from}/`) ? to + p.slice(from.length) : p)
  return { files: files.map((f) => ({ ...f, name: move(f.name) })), folders: [...new Set(folders.map(move))] }
}

/** Delete a folder and everything in it. → { files, folders, removed: [file paths] } */
export function deleteFolder(files, folders, path) {
  const inside = (p) => p === path || p.startsWith(`${path}/`)
  return { files: files.filter((f) => !inside(f.name)), folders: folders.filter((d) => !inside(d)), removed: files.filter((f) => inside(f.name)).map((f) => f.name) }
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
