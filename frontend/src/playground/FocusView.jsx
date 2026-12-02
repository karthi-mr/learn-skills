// Focus view for the playgrounds. Two shapes:
//  • FocusView — code playgrounds: the editor takes the whole window (or the whole side panel when the playground
//    is open beside a lesson), with a small, resizable dock at the bottom for output / input / preview.
//  • FocusFrame — the notebook and the spreadsheet: their existing element is moved into the focus layer as it is,
//    so cells, outputs, the kernel and undo history all survive (React never re-creates it).
// Both are drawn through a portal so page animations and scroll containers can't clip or offset them.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Maximize2, Minimize2 } from 'lucide-react'
import { areaOf } from '../lib/editorSettings'

// Dock height as a share of the focus view (0.15 – 0.75), remembered per kind of playground
const MIN_SHARE = 0.15
const MAX_SHARE = 0.75
const dockKey = (kind) => `skillforge.focusDock.${kind}`
const readDock = (kind, fallback) => {
  try { const v = Number(localStorage.getItem(dockKey(kind))); return v >= MIN_SHARE && v <= MAX_SHARE ? v : fallback } catch { return fallback }
}
const clamp = (v) => Math.min(MAX_SHARE, Math.max(MIN_SHARE, v))

// ⌘/Ctrl + Shift + F toggles focus view. Several playgrounds can be on screen (the page and the side panel), so the
// key goes to: the one already in focus view, else the one you're typing in, else the one on the page.
const registry = new Set()
let keyInstalled = false
function onFocusKey(e) {
  if (!(e.metaKey || e.ctrlKey) || !e.shiftKey || e.altKey || (e.key || '').toLowerCase() !== 'f') return
  const live = [...registry].filter((r) => r.anchor.current?.isConnected)
  if (!live.length || document.querySelector('.dlg-overlay')) return
  const root = (r) => r.anchor.current.closest('.pg-lang, .sql-playground-page') || r.anchor.current
  const target = live.find((r) => r.isOpen())
    || live.find((r) => root(r).contains(document.activeElement))
    || live.find((r) => !r.anchor.current.closest('.side-pg'))
    || live[0]
  e.preventDefault()
  e.stopPropagation()
  target.toggle()
}
/** Register a playground for the focus-view shortcut: `anchor` is an element inside it. */
export function useFocusShortcut(anchor, isOpen, toggle) {
  const state = useRef({ isOpen, toggle })
  state.current = { isOpen, toggle }
  useEffect(() => {
    const entry = { anchor, isOpen: () => state.current.isOpen, toggle: () => state.current.toggle() }
    registry.add(entry)
    if (!keyInstalled) { window.addEventListener('keydown', onFocusKey, true); keyInstalled = true }
    return () => { registry.delete(entry) }
  }, [anchor])
}

/** The button that turns focus view on and off. */
export function FocusButton({ on, onToggle, escLeaves = true }) {
  return (
    <button type="button" className={`icon-btn pgf-toggle ${on ? 'on' : ''}`} onClick={onToggle} aria-pressed={on}
      title={on ? `Leave focus view (⌘/Ctrl + Shift + F${escLeaves ? ' or Esc' : ''})` : 'Focus view — fill the screen or the side panel (⌘/Ctrl + Shift + F)'}
      aria-label={on ? 'Leave focus view' : 'Focus view'}>
      {on ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
    </button>
  )
}

/** Where the focus layer goes (the side panel the playground sits in, or the whole window), page-scroll lock and Esc. */
function useFocusLayer(anchor, active, onClose, escLeaves) {
  const [host, setHost] = useState(null)
  const [area, setArea] = useState('playground')   // the layer keeps the editor settings of where it came from
  useEffect(() => {
    setHost(active ? anchor.current?.closest('.side-pg') || document.body : null)
    if (active) setArea(areaOf(anchor.current))
  }, [anchor, active])
  const full = host === document.body

  useEffect(() => {                                // full window: no page scrolling underneath
    if (!full) return undefined
    document.body.classList.add('pgf-open')
    return () => document.body.classList.remove('pgf-open')
  }, [full])

  useEffect(() => {                                // Esc leaves — unless it's closing something smaller first
    if (!active || !escLeaves) return undefined
    const key = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (document.querySelector('.cm-tooltip-autocomplete, .es-panel, .dlg-overlay')) return
      onClose()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [active, escLeaves, onClose])

  return { host, full, area }
}

/**
 * Code playgrounds. `anchor` is an element inside the playground: if it sits in the side panel the layer fills that
 * panel, otherwise the whole window. `head` is the top bar, `editor` the editor area, `aside` an optional list on the
 * editor's left (practice files, tables), `dock` the bottom area (output / input / preview).
 */
export default function FocusView({ anchor, onClose, head, editor, aside, dock, label = 'Focus view', kind = 'code', defaultShare = 0.3, beside = false }) {
  const { host, full, area } = useFocusLayer(anchor, true, onClose, true)
  // `beside`: the dock sits on the editor's right (full window only — the side panel is too narrow) with its own width
  const across = beside && full
  const key = across ? `${kind}.beside` : kind
  const [shares, setShares] = useState(() => ({ [kind]: readDock(kind, defaultShare), [`${kind}.beside`]: readDock(`${kind}.beside`, 0.42) }))
  const share = shares[key]
  const setShare = (f) => setShares((all) => ({ ...all, [key]: typeof f === 'function' ? f(all[key]) : f }))
  const box = useRef(null)

  useEffect(() => { try { localStorage.setItem(dockKey(key), String(share)) } catch { /* not remembered */ } }, [key, share])
  useEffect(() => { window.dispatchEvent(new Event('resize')) }, [across])   // editors re-measure in the new shape

  const drag = (e) => {                            // drag the divider to resize the dock
    e.preventDefault()
    const rect = (across ? box.current.querySelector('.pgf-row') : box.current).getBoundingClientRect()
    const move = (ev) => setShare(clamp(across ? (rect.right - ev.clientX) / rect.width : (rect.bottom - ev.clientY) / rect.height))
    const cls = across ? 'pgf-resizing-x' : 'pgf-resizing'
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); document.body.classList.remove(cls) }
    document.body.classList.add(cls)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const nudge = (e) => {                           // keyboard: ↑ / ↓ on the divider
    const grow = across ? 'ArrowLeft' : 'ArrowUp'
    const shrink = across ? 'ArrowRight' : 'ArrowDown'
    if (e.key === grow || e.key === shrink) {
      e.preventDefault()
      setShare((s) => clamp(s + (e.key === grow ? 0.05 : -0.05)))
    }
  }

  if (!host) return null
  return createPortal(
    <div ref={box} className={`pgf pgf-${kind} ${full ? 'pgf-full' : 'pgf-side'} ${across ? 'pgf-beside' : ''}`} role="dialog" aria-label={label} data-editor-area={area}>
      <div className="pgf-head">{head}</div>
      <div className={across ? 'pgf-row' : 'pgf-col'}>
        <div className="pgf-editor">
          {aside && <aside className="pgf-aside">{aside}</aside>}
          <div className="pgf-main">{editor}</div>
        </div>
        <div className="pgf-divider" role="separator" aria-orientation={across ? 'vertical' : 'horizontal'} aria-label="Resize the output area" tabIndex={0}
          aria-valuenow={Math.round(share * 100)} aria-valuemin={MIN_SHARE * 100} aria-valuemax={MAX_SHARE * 100} onPointerDown={drag} onKeyDown={nudge} />
        <div className="pgf-dock" style={across ? { width: `${share * 100}%` } : { height: `${share * 100}%` }}>{dock}</div>
      </div>
    </div>,
    host,
  )
}

/**
 * Notebook / spreadsheet. Renders `children` once, into a detached element that sits inline normally and is moved
 * into the focus layer while `focus` is on. Esc belongs to the notebook (command mode) and the sheet (cancel an
 * edit), so here only the button leaves focus view.
 */
export function FocusFrame({ focus, onClose, label, kind, title, scroll = true, children }) {
  const slot = useRef(null)
  const body = useRef(null)
  const [node] = useState(() => { const d = document.createElement('div'); d.className = 'pgf-movable'; return d })
  const { host, full, area } = useFocusLayer(slot, focus, onClose, false)

  useLayoutEffect(() => {                          // keep the element where it belongs: inline, or in the focus layer
    const target = focus && host && body.current ? body.current : slot.current
    if (target && node.parentNode !== target) {
      target.appendChild(node)
      window.dispatchEvent(new Event('resize'))    // editors and the grid re-measure in their new box
    }
  })
  useEffect(() => () => node.remove(), [node])

  return (
    <>
      <div ref={slot} className="pgf-slot" />
      {focus && host && createPortal(
        <div className={`pgf pgf-frame pgf-${kind} ${full ? 'pgf-full' : 'pgf-side'}`} role="dialog" aria-label={label} data-editor-area={area}>
          <div className="pgf-head">
            <strong className="pgf-title">{title}</strong>
            <span className="grow" />
            <span className="muted small pgf-hint">Focus view · the button leaves</span>
            <FocusButton on onToggle={onClose} escLeaves={false} />
          </div>
          <div className={`pgf-body ${scroll ? 'scroll' : ''}`} ref={body} />
        </div>,
        host,
      )}
      {createPortal(children, node)}
    </>
  )
}
