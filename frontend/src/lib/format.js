// Format document (Shift+Alt+F), like VS Code: Python with ruff (Black style) and Bash with shfmt — both on the server,
// in the sandbox — and JavaScript, TypeScript, JSX, HTML, CSS and JSON with Prettier, right here in the browser
// (loaded the first time you format). JavaScript keeps your own style: semicolons only if you use them, and the quote
// you use most.
import { api } from '../api'

const PRETTIER_FILE = { javascript: 'main.js', js: 'main.js', jsx: 'main.jsx', typescript: 'main.ts', ts: 'main.ts', tsx: 'main.tsx', css: 'main.css', html: 'index.html', json: 'data.json' }
const SERVER = { python: 'python', bash: 'bash', shell: 'bash' }

export const canFormat = (lang) => Boolean(SERVER[lang] || PRETTIER_FILE[lang])

/** Your JavaScript style: { semi, singleQuote } from the code itself. */
export function styleOf(code) {
  const lines = code.split('\n').map((l) => l.replace(/\/\/.*$/, '').trimEnd()).filter((l) => /[\w)\]'"`]$|;$/.test(l))
  const semis = lines.filter((l) => l.endsWith(';')).length
  const singles = (code.match(/'/g) || []).length
  const doubles = (code.match(/"/g) || []).length
  return { semi: lines.length ? semis / lines.length > 0.3 : true, singleQuote: singles >= doubles }
}

let prettierLoad = null
const loadPrettier = () => (prettierLoad ||= Promise.all([
  import('prettier/standalone'), import('prettier/plugins/babel'), import('prettier/plugins/estree'),
  import('prettier/plugins/typescript'), import('prettier/plugins/postcss'), import('prettier/plugins/html'),
]).then(([p, ...plugins]) => ({ prettier: p.default || p, plugins: plugins.map((m) => m.default || m) })))

/** The formatted code, or throws an Error whose message says what's wrong (usually a syntax error and where). */
export async function formatCode(lang, code, tabSize = 4) {
  if (SERVER[lang]) {
    const res = await api.formatCode(SERVER[lang], code, tabSize)
    return res.code
  }
  const filepath = PRETTIER_FILE[lang]
  if (!filepath) throw new Error('This language has no formatter')
  const { prettier, plugins } = await loadPrettier()
  try {
    return await prettier.format(code, { filepath, plugins, tabWidth: tabSize, printWidth: 100, ...(/\.(m?js|jsx|ts|tsx)$/.test(filepath) ? styleOf(code) : {}) })
  } catch (e) {
    const first = String(e?.message || e).split('\n')[0]
    const at = /\((\d+):(\d+)\)\s*$/.exec(first)
    throw new Error(at ? `Syntax error at line ${at[1]}, column ${at[2]}: ${first.replace(/\s*\(\d+:\d+\)\s*$/, '')}` : first)
  }
}
