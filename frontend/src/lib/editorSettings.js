// Code editor preferences (font, size, ligatures, wrapping…), shared by every editor in the app and kept in this
// browser. Fonts and sizes are applied through CSS variables (so every editor and code block updates at once); the
// rest are read by CodeMirrorEditor through useEditorSettings().
import { useSyncExternalStore } from 'react'

const KEY = 'skillforge.editor'

// [label, CSS font-family, Google Fonts family (loaded on demand) or null if it's already loaded / installed locally, has ligatures]
export const FONTS = [
  ['JetBrains Mono', "'JetBrains Mono'", null, true],
  ['Fira Code', "'Fira Code'", 'Fira+Code:wght@400;500;700', true],
  ['Source Code Pro', "'Source Code Pro'", 'Source+Code+Pro:wght@400;500;700', false],
  ['IBM Plex Mono', "'IBM Plex Mono'", 'IBM+Plex+Mono:wght@400;500;700', false],
  ['Roboto Mono', "'Roboto Mono'", 'Roboto+Mono:wght@400;500;700', false],
  ['Ubuntu Mono', "'Ubuntu Mono'", 'Ubuntu+Mono:wght@400;700', false],
  ['Inconsolata', "'Inconsolata'", 'Inconsolata:wght@400;500;700', false],
  ['Space Mono', "'Space Mono'", 'Space+Mono:wght@400;700', false],
  ['System monospace', "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono'", null, false],
  ['Cascadia Code (if installed)', "'Cascadia Code', 'Cascadia Mono'", null, true],
]

export const DEFAULTS = {
  fontFamily: 'JetBrains Mono',
  customFont: '',            // a font installed on this computer, used when fontFamily is 'Custom'
  fontSize: 13.5,
  lineHeight: 1.65,
  ligatures: true,
  tabSize: 'auto',           // 'auto' = the language's usual (4 for Python, 2 for JS/HTML…), or 2 / 4 / 8
  wordWrap: false,
  lineNumbers: true,
  suggestions: true,         // suggestions pop up while typing (Ctrl+Space always opens them)
  closeBrackets: true,
  highlightLine: true,
  cursorBlink: true,
  showWhitespace: false,
}
export const SIZE = { min: 10, max: 26, step: 0.5 }

const clampSize = (n) => Math.min(SIZE.max, Math.max(SIZE.min, Math.round(Number(n) * 2) / 2 || DEFAULTS.fontSize))

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null') || {}
    return { ...DEFAULTS, ...saved, fontSize: clampSize(saved.fontSize ?? DEFAULTS.fontSize) }
  } catch { return { ...DEFAULTS } }
}

let state = typeof window === 'undefined' ? { ...DEFAULTS } : read()
const listeners = new Set()

function fontStack(s) {
  if (s.fontFamily === 'Custom' && s.customFont.trim()) return `'${s.customFont.trim().replace(/['";{}]/g, '')}', var(--mono)`
  const f = FONTS.find(([label]) => label === s.fontFamily) || FONTS[0]
  return `${f[1]}, ui-monospace, monospace`
}

const loaded = new Set()
function loadFont(s) {
  const f = FONTS.find(([label]) => label === s.fontFamily)
  if (!f?.[2] || loaded.has(f[2]) || typeof document === 'undefined') return
  loaded.add(f[2])
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = `https://fonts.googleapis.com/css2?family=${f[2]}&display=swap`
  document.head.appendChild(link)
}

function apply(s) {
  if (typeof document === 'undefined') return
  loadFont(s)
  const root = document.documentElement.style
  root.setProperty('--editor-font', fontStack(s))
  root.setProperty('--editor-size', `${s.fontSize}px`)
  root.setProperty('--editor-line-height', String(s.lineHeight))
  root.setProperty('--editor-features', s.ligatures ? '"calt" 1, "liga" 1' : '"calt" 0, "liga" 0')
  root.setProperty('--editor-ligatures', s.ligatures ? 'normal' : 'none')
}
apply(state)

export function getEditorSettings() { return state }

export function setEditorSettings(patch) {
  const next = typeof patch === 'function' ? patch(state) : patch
  state = { ...state, ...next }
  if ('fontSize' in next) state.fontSize = clampSize(state.fontSize)
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* not remembered */ }
  apply(state)
  listeners.forEach((l) => l())
}

export function resetEditorSettings() { setEditorSettings({ ...DEFAULTS }) }

export const changeFontSize = (delta) => setEditorSettings((s) => ({ fontSize: delta === 0 ? DEFAULTS.fontSize : s.fontSize + delta }))

function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) }

/** The current editor settings; re-renders when they change. */
export function useEditorSettings() {
  return useSyncExternalStore(subscribe, getEditorSettings, getEditorSettings)
}

/** Whether a font family has programming ligatures (so the toggle can say so). */
export const fontHasLigatures = (label) => !!FONTS.find(([l]) => l === label)?.[3]

/** Tab size to use: the setting, or the editor's own default for its language. */
export const effectiveTabSize = (setting, fallback) => (setting === 'auto' ? fallback : Number(setting))
