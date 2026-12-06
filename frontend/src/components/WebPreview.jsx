// Live preview of HTML + CSS in the sandboxed runner (see lib/webRunner.js). Re-renders a moment after the code
// changes. `device` sets the viewport width (the frame is scaled down to fit); `fit` grows the frame with the page.
// `newTab` adds a button that opens the page in a browser tab of its own (/api/preview/page/<id>, kept for an hour),
// where its own <script>s run too — still sandboxed, with no network.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../api'
import { RUNNER_URL, isRunnerMsg } from '../lib/webRunner'
import { openInNewTab } from './LiveApp'

export const DEVICES = [
  { id: 'fit', label: 'Fit', width: null },
  { id: 'mobile', label: 'Mobile', width: 375 },
  { id: 'tablet', label: 'Tablet', width: 768 },
  { id: 'laptop', label: 'Laptop', width: 1280 },
]

export default function WebPreview({ html, css, device = 'fit', height = 320, autoHeight = false, maxHeight = 720, onEvent, title = 'Preview of your page', newTab = false }) {
  const frame = useRef(null)
  const box = useRef(null)
  const ready = useRef(false)
  const latest = useRef({ html, css })
  const [pageHeight, setPageHeight] = useState(height)
  const [boxWidth, setBoxWidth] = useState(0)
  const [reload, setReload] = useState(0)
  const [full, setFull] = useState(false)
  latest.current = { html, css }
  const onEventRef = useRef(onEvent)
  onEventRef.current = onEvent

  const push = () => {
    if (!ready.current || !frame.current?.contentWindow) return
    frame.current.contentWindow.postMessage({ type: 'render', id: 1, html: latest.current.html, css: latest.current.css }, '*')
  }
  useEffect(() => {
    const onMessage = (e) => {
      if (!isRunnerMsg(e, frame.current)) return
      const msg = e.data
      if (msg.type === 'ready') { ready.current = true; push() }
      else if (msg.type === 'size' || msg.type === 'rendered') { if (Number.isFinite(msg.height)) setPageHeight(msg.height) }
      else if (msg.type === 'link' || msg.type === 'submit') onEventRef.current?.(msg)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [reload])
  useEffect(() => { const t = setTimeout(push, 180); return () => clearTimeout(t) }, [html, css])
  useEffect(() => {
    if (!box.current || !window.ResizeObserver) return undefined
    const ro = new ResizeObserver(([entry]) => setBoxWidth(entry.contentRect.width))
    ro.observe(box.current)
    return () => ro.disconnect()
  }, [full])

  useEffect(() => {
    if (!full) return undefined
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); setFull(false) } }
    window.addEventListener('keydown', onKey)
    document.body.classList.add('preview-full-open')
    return () => { window.removeEventListener('keydown', onKey); document.body.classList.remove('preview-full-open') }
  }, [full])

  const width = DEVICES.find((d) => d.id === device)?.width || null
  const scale = width && boxWidth ? Math.min(1, boxWidth / width) : 1
  const h = full ? Math.max(window.innerHeight - 56, 300) : autoHeight ? Math.min(Math.max(pageHeight, 60), maxHeight) : height
  const view = (
    <div className={`web-preview ${width ? 'device' : ''} ${full ? 'fullscreen' : ''}`} ref={box} style={full ? undefined : { height: h * scale + (width ? 2 : 0) }}
      role={full ? 'dialog' : undefined} aria-modal={full ? 'true' : undefined} aria-label={full ? 'Full-screen preview' : undefined}>
      {full && <div className="web-preview-bar"><strong>Preview</strong><span className="muted small">{width ? `${width}px` : 'full width'} · Esc to close</span><button type="button" className="btn btn-ghost btn-xs" onClick={() => setFull(false)} autoFocus>Close</button></div>}
      <iframe
        key={reload}
        ref={frame}
        src={RUNNER_URL}
        title={title}
        referrerPolicy="no-referrer"
        onLoad={() => { /* the runner announces itself with "ready" */ }}
        style={{ width: width ? `${width}px` : '100%', height: h, transform: scale < 1 ? `scale(${scale})` : undefined }}
      />
      {width && <span className="web-preview-size">{width}px{scale < 1 ? ` · shown at ${Math.round(scale * 100)}%` : ''}</span>}
      <button type="button" className="web-preview-reload" onClick={() => { ready.current = false; setReload((n) => n + 1) }} title="Reload the preview" aria-label="Reload the preview">↻</button>
      {!full && <button type="button" className="web-preview-full" onClick={() => setFull(true)} title="Full-screen preview" aria-label="Show the preview full screen">⤢</button>}
      {!full && newTab && (
        <button type="button" className="web-preview-tab" title="Open this page in a new browser tab" aria-label="Open this page in a new browser tab"
          onClick={() => openInNewTab(async () => (await api.openWebPage(latest.current.html || '', latest.current.css || '')).url, 'Opening your page…')
            .catch((e) => onEvent?.({ type: 'error', message: e.message }))}>↗</button>
      )}
    </div>
  )
  // full screen renders at page level: ancestors with transforms or backdrop filters would otherwise trap it
  return full ? createPortal(view, document.body) : view
}

/** A one-line note under a preview when a link or form was used inside it. */
export function previewNote(msg) {
  if (msg.type === 'error') return msg.message
  if (msg.type === 'link') return `Links don't leave the preview — this one goes to “${msg.href}”${msg.target === '_blank' ? ' (in a new tab)' : ''}.`
  if (msg.type === 'submit') return msg.fields?.length ? `Form submitted with: ${msg.fields.map(([k, v]) => `${k}=${v}`).join(' · ')}` : 'Form submitted (no named fields — give your inputs a name attribute).'
  return ''
}
