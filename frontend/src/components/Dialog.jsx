// In-app dialogs, centred on screen, replacing the browser's own confirm() / alert() boxes everywhere:
//
//   if (await confirmDialog({ title: 'Delete this link?', message: '…', confirmLabel: 'Delete', danger: true })) …
//   await alertDialog({ title: 'File too large', message: '…' })
//
// <DialogHost /> is mounted once (main.jsx). Esc or a click outside cancels; Tab stays inside the dialog; focus starts
// on the safe choice for destructive actions and returns to where you were afterwards.
import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, HelpCircle, Info } from 'lucide-react'

let show = null                      // set by the mounted host
const queue = []

function open(request) {
  return new Promise((resolve) => {
    const item = { ...request, resolve }
    if (show) show(item)
    else queue.push(item)
  })
}

export const confirmDialog = ({ title, message, confirmLabel = 'OK', cancelLabel = 'Cancel', danger = false }) =>
  open({ kind: 'confirm', title, message, confirmLabel, cancelLabel, danger })

export const alertDialog = ({ title, message, okLabel = 'OK' }) =>
  open({ kind: 'alert', title, message, confirmLabel: okLabel }).then(() => undefined)

export function DialogHost() {
  const [items, setItems] = useState([])
  const current = items[0] || null
  const card = useRef(null)
  const restoreFocus = useRef(null)

  useEffect(() => {
    show = (item) => setItems((list) => [...list, item])
    if (queue.length) setItems((list) => [...list, ...queue.splice(0)])
    return () => { show = null }
  }, [])

  const close = (answer) => {
    if (!current) return
    current.resolve(current.kind === 'confirm' ? answer : undefined)
    setItems((list) => list.slice(1))
  }

  useEffect(() => {
    if (!current) return undefined
    restoreFocus.current = document.activeElement
    const first = card.current?.querySelector(current.danger ? '[data-role="cancel"]' : '[data-role="confirm"]')
    setTimeout(() => first?.focus(), 0)
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(false) }
      else if (e.key === 'Tab') {                    // keep focus inside the dialog
        const buttons = [...(card.current?.querySelectorAll('button') || [])]
        if (!buttons.length) return
        const i = buttons.indexOf(document.activeElement)
        const next = e.shiftKey ? (i <= 0 ? buttons.length - 1 : i - 1) : (i === buttons.length - 1 ? 0 : i + 1)
        e.preventDefault(); buttons[next].focus()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      const el = restoreFocus.current
      setTimeout(() => { if (el && document.contains(el)) el.focus({ preventScroll: true }) }, 0)
    }
  }, [current]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!current) return null
  const Icon = current.kind === 'alert' ? Info : current.danger ? AlertTriangle : HelpCircle
  return (
    <div className="dlg-overlay dlg-top" onMouseDown={(e) => { if (e.target === e.currentTarget) close(false) }}>
      <div ref={card} className={`dlg-card ${current.danger ? 'danger' : ''}`} role={current.kind === 'alert' ? 'alertdialog' : 'dialog'}
        aria-modal="true" aria-labelledby="dlg-title" aria-describedby={current.message ? 'dlg-message' : undefined}>
        <div className="dlg-icon"><Icon size={20} /></div>
        <div className="dlg-text">
          <h2 id="dlg-title">{current.title}</h2>
          {current.message && <p id="dlg-message">{current.message}</p>}
        </div>
        <div className="dlg-actions">
          {current.kind === 'confirm' && <button type="button" className="btn btn-ghost" data-role="cancel" onClick={() => close(false)}>{current.cancelLabel}</button>}
          <button type="button" className={`btn ${current.danger ? 'btn-danger' : 'btn-primary'}`} data-role="confirm" onClick={() => close(true)}>{current.confirmLabel}</button>
        </div>
      </div>
    </div>
  )
}
