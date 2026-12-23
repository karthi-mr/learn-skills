// Hand-off into the Playground: "Open in Playground" on lesson code and shared links both put a payload here, then
// navigate to /playground?lang=<tab>. The tab takes it once on mount, keeps a backup of what you had there, and shows
// a banner with "Restore my previous work". Plain module (no JSX) so the tab-picking rules can be tested in Node.
const KEY = 'skillforge.playground.handoff'
const FRESH_MS = 2 * 60 * 1000
const taken = new Map()                     // tab → the hand-off it already took (see takeHandoff)

export function putHandoff(tab, payload, from) {
  taken.clear()
  try { localStorage.setItem(KEY, JSON.stringify({ tab, payload, from, at: Date.now() })) } catch { /* storage blocked */ }
}

// The payload waiting for this tab, or null. Taken once from storage; for a few seconds the same tab gets the same
// answer again (React's development StrictMode sets components up twice).
export function takeHandoff(tab) {
  const recent = taken.get(tab)
  if (recent && Date.now() - recent.takenAt < 5000) return recent.h
  try {
    const h = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (!h || h.tab !== tab || Date.now() - h.at > FRESH_MS) return null
    localStorage.removeItem(KEY)
    taken.set(tab, { h, takenAt: Date.now() })
    return h
  } catch { return null }
}

const ALIASES = {
  python: 'python', py: 'python', python3: 'python',
  javascript: 'javascript', js: 'javascript', mjs: 'javascript', node: 'javascript',
  typescript: 'typescript', ts: 'typescript',
  jsx: 'react', tsx: 'react',
  sql: 'postgresql', postgres: 'postgresql', postgresql: 'postgresql', psql: 'postgresql', pgsql: 'postgresql', plpgsql: 'postgresql',
  bash: 'bash', sh: 'bash', shell: 'bash', zsh: 'bash', console: 'bash',
  html: 'web', htm: 'web', css: 'web',
  mongodb: 'mongodb', mongosh: 'mongodb', mongo: 'mongodb',
}

// Which Playground tab can run this code block (or null). Shell blocks made only of git commands go to the Git tab;
// JSX needs a component to render; plain fragments of other languages are left alone.
export function tabFor(lang, code) {
  const tab = ALIASES[(lang || '').toLowerCase()]
  if (!tab || !code.trim()) return null
  if (tab === 'bash') {
    const lines = code.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
    if (lines.length && lines.every((l) => /^(\$ )?git\s/.test(l))) return 'git'
  }
  if (tab === 'react' && !/export\s+default/.test(code)) return null
  return tab
}

// What the tab receives for a lesson code block.
export function payloadFor(tab, lang, code) {
  if (tab === 'git') return { commands: code.split('\n').map((l) => l.trim().replace(/^\$ /, '')).filter((l) => l && !l.startsWith('#')) }
  if (tab === 'react') return { code, lang: lang === 'tsx' ? 'tsx' : 'jsx' }
  if (tab === 'bash') return { code: code.split('\n').map((l) => l.replace(/^\$ /, '')).join('\n') }
  if (tab === 'web') return lang === 'css' ? { css: code } : { html: code }        // the other editor keeps what's there
  return { code }
}
