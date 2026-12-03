// Code editor preferences (font, size, ligatures, wrapping…), kept in this browser.
//
// Scopes: a global set applies to every editor; each area can override any setting just for itself:
//   'side'       — the playground open beside a lesson
//   'playground' — the Playground page
//   'lessons'    — code in lessons, module notebooks and projects
// The Editor button at the top of the Playground page changes the global set (and clears that setting's
// overrides, so the change reaches every editor); the small settings icon in an editor changes only its area.
//
// Fonts and sizes are CSS variables: the global values on :root, and each area's full set on its container
// (.side-pg, .playground-page, #main-content — or anything marked data-editor-area="…", like the focus view
// and the settings panel), so a nested area never inherits another one's values. The rest of the settings are
// read by CodeMirrorEditor through useEditorSettings(area).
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
  problems: true,            // squiggles, gutter markers, hover cards and quick fixes (VS Code style)
  indentGuides: true,        // faint vertical lines at each indent level
  folding: true,             // ▸ arrows in the gutter to fold functions, classes and blocks
  hoverDocs: true,           // rest the mouse on a name to see its signature and description
  parameterHints: true,      // typing ( or , in a call shows the signature (the parameter you're on in bold) and docstring
  autoImport: true,          // suggestions for names you haven't imported yet add the import line
  formatOnSave: false,       // ⌘/Ctrl + S formats the code first (Playground)
  statusBar: true,           // the bar under the editor: problems, Ln/Col, spaces, language
}
export const SIZE = { min: 10, max: 26, step: 0.5 }

export const GLOBAL = 'global'
export const AREAS = {
  side: { label: 'the playground beside the lesson', selector: '.side-pg' },
  playground: { label: 'the Playground page', selector: '.playground-page' },
  lessons: { label: 'code in lessons, notebooks and projects', selector: '#main-content' },
}
const isArea = (a) => Object.prototype.hasOwnProperty.call(AREAS, a)

const clampSize = (n) => Math.min(SIZE.max, Math.max(SIZE.min, Math.round(Number(n) * 2) / 2 || DEFAULTS.fontSize))
const clean = (o) => {                           // keep only known settings, with sizes in range
  const out = {}
  for (const k of Object.keys(DEFAULTS)) if (o && o[k] !== undefined) out[k] = k === 'fontSize' ? clampSize(o[k]) : o[k]
  return out
}

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null') || {}
    if (!saved.base) return { base: { ...DEFAULTS, ...clean(saved) }, areas: {} }   // older single-set format
    const areas = {}
    for (const [a, o] of Object.entries(saved.areas || {})) if (isArea(a)) areas[a] = clean(o)
    return { base: { ...DEFAULTS, ...clean(saved.base) }, areas }
  } catch { return { base: { ...DEFAULTS }, areas: {} } }
}

let state = typeof window === 'undefined' ? { base: { ...DEFAULTS }, areas: {} } : read()
const listeners = new Set()
const cache = {}                                  // area → merged settings (stable objects for useSyncExternalStore)

function merged(area) {
  if (!isArea(area)) return state.base
  if (!cache[area]) cache[area] = { ...state.base, ...state.areas[area] }
  return cache[area]
}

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

/** The CSS variables for one set of settings. */
export function cssVars(s) {
  return {
    '--editor-font': fontStack(s),
    '--editor-size': `${s.fontSize}px`,
    '--editor-line-height': String(s.lineHeight),
    '--editor-features': s.ligatures ? '"calt" 1, "liga" 1' : '"calt" 0, "liga" 0',
    '--editor-ligatures': s.ligatures ? 'normal' : 'none',
  }
}
const block = (vars) => Object.entries(vars).map(([k, v]) => `${k}: ${v};`).join(' ')

function apply() {
  if (typeof document === 'undefined') return
  const root = document.documentElement.style
  loadFont(state.base)
  for (const [k, v] of Object.entries(cssVars(state.base))) root.setProperty(k, v)
  // every area gets its full set on its own container, so a nested area never inherits another's values
  const rules = Object.entries(AREAS).map(([a, { selector }]) => {
    const s = merged(a)
    loadFont(s)
    return `${selector}, [data-editor-area="${a}"] { ${block(cssVars(s))} }`
  })
  let tag = document.getElementById('editor-area-vars')
  if (!tag) { tag = document.createElement('style'); tag.id = 'editor-area-vars'; document.head.appendChild(tag) }
  tag.textContent = rules.join('\n')
}
apply()

function commit(next) {
  state = next
  for (const k of Object.keys(cache)) delete cache[k]
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* not remembered */ }
  apply()
  listeners.forEach((l) => l())
}

/** The settings an editor in `area` uses (the global set when `area` is 'global' or unknown). */
export function getEditorSettings(area = GLOBAL) { return merged(area) }

/** Settings this area changes from the global set ({} for the global scope). */
export function areaOverrides(area) { return isArea(area) ? state.areas[area] || {} : {} }

/**
 * Change settings. Globally (`area` 'global'): the new values reach every editor — any area's override of the
 * same setting is dropped. In an area: only that area changes.
 */
export function setEditorSettings(patch, area = GLOBAL) {
  const raw = typeof patch === 'function' ? patch(merged(area)) : patch
  const next = clean(raw)
  if (!isArea(area)) {
    const areas = {}
    for (const [a, o] of Object.entries(state.areas)) {
      const kept = Object.fromEntries(Object.entries(o).filter(([k]) => !(k in next)))
      if (Object.keys(kept).length) areas[a] = kept
    }
    commit({ base: { ...state.base, ...next }, areas })
  } else {
    commit({ ...state, areas: { ...state.areas, [area]: { ...state.areas[area], ...next } } })
  }
}

/** Reset: globally, everything (every area too) back to the defaults; in an area, it follows the global set again. */
export function resetEditorSettings(area = GLOBAL) {
  if (!isArea(area)) commit({ base: { ...DEFAULTS }, areas: {} })
  else {
    const areas = { ...state.areas }
    delete areas[area]
    commit({ ...state, areas })
  }
}

export const changeFontSize = (delta, area = GLOBAL) =>
  setEditorSettings((s) => ({ fontSize: delta === 0 ? DEFAULTS.fontSize : s.fontSize + delta }), area)

function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) }

/** The current settings for `area`; re-renders when they change. */
export function useEditorSettings(area = GLOBAL) {
  return useSyncExternalStore(subscribe, () => merged(area), () => merged(area))
}

/** Which area an element is in (the side panel, the Playground page, or lessons). */
export function areaOf(el) {
  if (!el?.closest) return 'lessons'
  const marked = el.closest('[data-editor-area]')?.getAttribute('data-editor-area')
  if (isArea(marked)) return marked
  if (el.closest('.side-pg')) return 'side'
  if (el.closest('.playground-page')) return 'playground'
  return 'lessons'
}

/** Whether a font family has programming ligatures (so the toggle can say so). */
export const fontHasLigatures = (label) => !!FONTS.find(([l]) => l === label)?.[3]

/** Tab size to use: the setting, or the editor's own default for its language. */
export const effectiveTabSize = (setting, fallback) => (setting === 'auto' ? fallback : Number(setting))

// for tests
export function _resetForTests(saved) { state = saved ? saved : { base: { ...DEFAULTS }, areas: {} }; for (const k of Object.keys(cache)) delete cache[k] }
