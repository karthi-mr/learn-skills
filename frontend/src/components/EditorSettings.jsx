// "Editor settings" button + panel: font family, size, line height, ligatures, tab size, word wrap and other editor
// behaviour. Changes apply live to every code editor in the app and are remembered in this browser.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Minus, Plus, RotateCcw, SlidersHorizontal, X } from 'lucide-react'
import { AREAS, DEFAULTS, FONTS, GLOBAL, SIZE, areaOf, areaOverrides, fontHasLigatures, resetEditorSettings, setEditorSettings, useEditorSettings } from '../lib/editorSettings'

const SAMPLE = `const total = items.filter((x) => x.price >= 10 && x.qty !== 0)
  .reduce((sum, x) => sum + x.price * x.qty, 0) // => != <= >= ===
if (total == null || total <= 0) return "Nothing to pay"`

function Toggle({ label, hint, value, onChange }) {
  return (
    <label className="es-toggle">
      <span className="grow"><span>{label}</span>{hint && <span className="muted small"> · {hint}</span>}</span>
      <button type="button" role="switch" aria-checked={value} className="switch" onClick={() => onChange(!value)} aria-label={label}><span className="switch-knob" /></button>
    </label>
  )
}

export function EditorSettingsPanel({ onClose, style, panelRef, scope = GLOBAL }) {
  const s = useEditorSettings(scope)
  const set = (patch) => setEditorSettings(patch, scope)
  const isGlobal = scope === GLOBAL
  const own = isGlobal ? 0 : Object.keys(areaOverrides(scope)).length
  const isCustom = s.fontFamily === 'Custom'
  const ligaturesAvailable = isCustom || fontHasLigatures(s.fontFamily)
  return (
    <div className="card es-panel" role="dialog" aria-label="Editor settings" style={style} ref={panelRef} data-editor-area={isGlobal ? undefined : scope}>
      <div className="es-head">
        <strong><SlidersHorizontal size={15} /> Editor settings</strong>
        <span className="muted small grow">
          {isGlobal
            ? 'every code editor in SkillForge · saved in this browser'
            : <>only {AREAS[scope].label}{own ? ` · ${own} change${own === 1 ? '' : 's'} from the global settings` : ''}</>}
        </span>
        <button type="button" className="btn btn-ghost btn-xs" onClick={() => resetEditorSettings(scope)}
          title={isGlobal ? 'Every editor back to the defaults' : 'Follow the global settings again here'}>
          <RotateCcw size={12} /> {isGlobal ? 'Reset' : 'Use global'}
        </button>
        {onClose && <button type="button" className="icon-btn" onClick={onClose} aria-label="Close editor settings"><X size={14} /></button>}
      </div>

      <div className="es-grid">
        <label className="es-field">Font
          <select value={s.fontFamily} onChange={(e) => set({ fontFamily: e.target.value })}>
            {FONTS.map(([label]) => <option key={label} value={label}>{label}</option>)}
            <option value="Custom">Another font on my computer…</option>
          </select>
        </label>
        {isCustom && (
          <label className="es-field">Font name
            <input value={s.customFont} onChange={(e) => set({ customFont: e.target.value })} placeholder="e.g. Monaspace Neon" maxLength={60} />
          </label>
        )}
        <div className="es-field">Font size
          <div className="es-size">
            <button type="button" className="icon-btn" onClick={() => set({ fontSize: s.fontSize - 1 })} disabled={s.fontSize <= SIZE.min} aria-label="Smaller text"><Minus size={14} /></button>
            <input type="range" min={SIZE.min} max={SIZE.max} step={SIZE.step} value={s.fontSize} onChange={(e) => set({ fontSize: Number(e.target.value) })} aria-label="Font size" />
            <button type="button" className="icon-btn" onClick={() => set({ fontSize: s.fontSize + 1 })} disabled={s.fontSize >= SIZE.max} aria-label="Bigger text"><Plus size={14} /></button>
            <span className="es-size-val">{s.fontSize}px</span>
          </div>
        </div>
        <label className="es-field">Line height
          <select value={s.lineHeight} onChange={(e) => set({ lineHeight: Number(e.target.value) })}>
            {[1.4, 1.5, 1.65, 1.8, 2].map((v) => <option key={v} value={v}>{v === DEFAULTS.lineHeight ? `${v} (default)` : v}</option>)}
          </select>
        </label>
        <div className="es-field">Tab size
          <div className="seg" role="group" aria-label="Tab size">
            {['auto', 2, 4, 8].map((v) => (
              <button key={v} type="button" className={String(s.tabSize) === String(v) ? 'on' : ''} aria-pressed={String(s.tabSize) === String(v)} onClick={() => set({ tabSize: v })}>
                {v === 'auto' ? 'Auto' : v}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="es-toggles">
        <Toggle label="Font ligatures" hint={ligaturesAvailable ? 'draws => != >= as single symbols' : 'this font has none — try JetBrains Mono or Fira Code'} value={s.ligatures} onChange={(v) => set({ ligatures: v })} />
        <Toggle label="Word wrap" hint="long lines wrap instead of scrolling" value={s.wordWrap} onChange={(v) => set({ wordWrap: v })} />
        <Toggle label="Line numbers" value={s.lineNumbers} onChange={(v) => set({ lineNumbers: v })} />
        <Toggle label="Suggestions while typing" hint="Ctrl + Space always shows them" value={s.suggestions} onChange={(v) => set({ suggestions: v })} />
        <Toggle label="Auto-close brackets and quotes" value={s.closeBrackets} onChange={(v) => set({ closeBrackets: v })} />
        <Toggle label="Highlight the current line" value={s.highlightLine} onChange={(v) => set({ highlightLine: v })} />
        <Toggle label="Blinking cursor" value={s.cursorBlink} onChange={(v) => set({ cursorBlink: v })} />
        <Toggle label="Show spaces and tabs" value={s.showWhitespace} onChange={(v) => set({ showWhitespace: v })} />
        <Toggle label="Show problems" hint="squiggles under errors and warnings, with quick fixes (⌘/Ctrl + .)" value={s.problems} onChange={(v) => set({ problems: v })} />
        <Toggle label="Indent guides" hint="vertical lines at each indent level" value={s.indentGuides} onChange={(v) => set({ indentGuides: v })} />
        <Toggle label="Code folding" hint="▸ arrows beside functions and blocks · ⌘/Ctrl + Alt + [ / ]" value={s.folding} onChange={(v) => set({ folding: v })} />
        <Toggle label="Hover docs" hint="rest the mouse on a name to see what it does" value={s.hoverDocs} onChange={(v) => set({ hoverDocs: v })} />
        <Toggle label="Parameter hints" hint="typing ( in a call shows its parameters and docstring" value={s.parameterHints !== false} onChange={(v) => set({ parameterHints: v })} />
        <Toggle label="Auto-import" hint="suggests names you haven't imported yet and adds the import" value={s.autoImport} onChange={(v) => set({ autoImport: v })} />
        <Toggle label="Format on save" hint="⌘/Ctrl + S tidies the code first (Playground)" value={s.formatOnSave} onChange={(v) => set({ formatOnSave: v })} />
        <Toggle label="Status bar" hint="problems, line and column, spaces and language under the editor" value={s.statusBar} onChange={(v) => set({ statusBar: v })} />
      </div>

      <pre className="es-preview" aria-label="Preview of the editor font">{SAMPLE}</pre>
      <p className="muted small es-keys">
        <kbd>⌘/Ctrl</kbd> + <kbd>=</kbd> / <kbd>−</kbd> / <kbd>0</kbd> in an editor: bigger, smaller, reset the font size there.
        {isGlobal ? ' Changes here replace the same setting everywhere.' : ' The Editor button at the top of the Playground changes every editor.'}
      </p>
    </div>
  )
}

/** The button that opens the panel (Playground header, side panel). Also opens on the "skillforge:editor-settings" event. */
export default function EditorSettingsButton({ compact = false, listen = false, global = !compact }) {
  const [open, setOpen] = useState(false)
  const [scope, setScope] = useState(GLOBAL)       // the Playground's top button: every editor; an editor's icon: its area
  const [pos, setPos] = useState(null)            // fixed position under the button (the panel is drawn at page level)
  const box = useRef(null)
  const panel = useRef(null)
  useLayoutEffect(() => { setScope(global ? GLOBAL : areaOf(box.current)) }, [global])
  useLayoutEffect(() => {
    if (!open) { setPos(null); return undefined }
    const place = () => {
      const r = box.current?.getBoundingClientRect()
      if (!r) return
      const width = Math.min(480, window.innerWidth - 32)
      const left = Math.max(16, Math.min(r.right - width, window.innerWidth - width - 16))
      const below = window.innerHeight - r.bottom - 16
      setPos({ position: 'fixed', top: r.bottom + 8, left, right: 'auto', width, maxHeight: Math.max(260, below - 8), overflowY: 'auto' })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [open])
  useEffect(() => {
    if (!listen) return undefined
    const show = () => setOpen(true)
    window.addEventListener('skillforge:editor-settings', show)
    return () => window.removeEventListener('skillforge:editor-settings', show)
  }, [listen])
  useEffect(() => {
    if (!open) return undefined
    const away = (e) => { if (!box.current?.contains(e.target) && !panel.current?.contains(e.target)) setOpen(false) }
    const esc = (e) => { if (e.key === 'Escape' && !document.querySelector('.dlg-overlay')) setOpen(false) }
    document.addEventListener('mousedown', away)
    window.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); window.removeEventListener('keydown', esc) }
  }, [open])
  return (
    <div className="es-wrap" ref={box}>
      <button type="button" className={compact ? 'icon-btn' : 'btn btn-ghost btn-sm'} onClick={() => setOpen((o) => !o)} aria-expanded={open}
        title={scope === GLOBAL ? 'Editor settings for every editor: font, size, ligatures, word wrap…' : `Editor settings for ${AREAS[scope].label}`}
        aria-label={scope === GLOBAL ? 'Editor settings' : 'Editor settings here'}>
        <SlidersHorizontal size={14} />{!compact && ' Editor'}
      </button>
      {open && createPortal(<EditorSettingsPanel scope={scope} onClose={() => setOpen(false)} panelRef={panel} style={pos || { visibility: 'hidden' }} />, document.body)}
    </div>
  )
}
