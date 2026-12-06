// A keyboard-shortcut sheet (the Playground cheat sheet and the notebook's H help). Its own small file: the Playground
// side panel loads at start-up, and this must not pull the notebook (and its Markdown renderer) in with it.
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Keyboard, X } from 'lucide-react'

/** A keyboard-shortcut sheet: groups = [[title, [[keys, what]…]]…]; keys like "⌘/Ctrl + Enter · Shift + Enter". */
export default function ShortcutsDialog({ groups, onClose, title = 'Keyboard shortcuts', note, closeKeys = ['Escape'] }) {
  useEffect(() => {
    const onKey = (e) => { if (closeKeys.includes(e.key)) { e.preventDefault(); e.stopPropagation(); onClose() } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose, closeKeys])
  // On <body>: inside the page, the main column's stacking layer would keep it under the sticky top bar.
  return createPortal(
    <div className="dlg-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="dlg-card snb-help" role="dialog" aria-modal="true" aria-label={title}>
        <div className="snb-help-head"><Keyboard size={18} /> <strong>{title}</strong><span className="grow" />
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close" autoFocus><X size={15} /></button></div>
        {note && <p className="muted small">{note}</p>}
        {groups.map(([group, rows]) => (
          <div key={group} className="snb-help-group">
            <h3>{group}</h3>
            <dl>{rows.map(([k, what]) => <div key={k}><dt>{k.split(' · ').map((x, i) => <span key={i}>{i > 0 && ' · '}{x.split(' + ').map((y, j) => <span key={j}>{j > 0 && ' + '}<kbd>{y}</kbd></span>)}</span>)}</dt><dd>{what}</dd></div>)}</dl>
          </div>
        ))}
      </div>
    </div>,
    document.body,
  )
}

