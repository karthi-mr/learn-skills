// A general in-app modal (lists, forms): centred card over a dimmed page. Esc, the close button or a click outside
// closes it; Tab stays inside; focus goes to [data-autofocus] (or the close button) and returns afterwards.
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

export default function Modal({ title, icon: Icon, onClose, children, footer, wide = false, label }) {
  const card = useRef(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const restore = document.activeElement
    setTimeout(() => (card.current?.querySelector('[data-autofocus]') || card.current?.querySelector('.app-modal-close'))?.focus(), 0)
    const onKey = (e) => {
      if (document.querySelector('.dlg-top')) return      // a confirmation is open on top: the keys are for it
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeRef.current() }
      else if (e.key === 'Tab') {
        const items = [...(card.current?.querySelectorAll('button:not([disabled]), a[href], input, textarea, select') || [])]
        if (!items.length) return
        const i = items.indexOf(document.activeElement)
        if (e.shiftKey && i <= 0) { e.preventDefault(); items[items.length - 1].focus() }
        else if (!e.shiftKey && i === items.length - 1) { e.preventDefault(); items[0].focus() }
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      setTimeout(() => { if (restore && document.contains(restore)) restore.focus({ preventScroll: true }) }, 0)
    }
  }, [])
  // rendered into <body>, so a parent with a transform or backdrop-filter (cards do) can't trap the fixed overlay
  return createPortal(
    <div className="dlg-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={card} className={`app-modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={label || title}>
        <div className="app-modal-head">
          {Icon && <Icon size={17} />}
          <strong className="grow">{title}</strong>
          <button type="button" className="icon-btn app-modal-close" onClick={onClose} aria-label="Close" title="Close (Esc)"><X size={16} /></button>
        </div>
        <div className="app-modal-body">{children}</div>
        {footer && <div className="app-modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}
