// Live preview of HTML + CSS in the sandboxed runner (see lib/webRunner.js). Re-renders a moment after the code
// changes. `device` sets the viewport width (the frame is scaled down to fit); `fit` grows the frame with the page.
import { useEffect, useRef, useState } from 'react'
import { RUNNER_URL, isRunnerMsg } from '../lib/webRunner'

export const DEVICES = [
  { id: 'fit', label: 'Fit', width: null },
  { id: 'mobile', label: 'Mobile', width: 375 },
  { id: 'tablet', label: 'Tablet', width: 768 },
  { id: 'laptop', label: 'Laptop', width: 1280 },
]

export default function WebPreview({ html, css, device = 'fit', height = 320, autoHeight = false, maxHeight = 720, onEvent, title = 'Preview of your page' }) {
  const frame = useRef(null)
  const box = useRef(null)
  const ready = useRef(false)
  const latest = useRef({ html, css })
  const [pageHeight, setPageHeight] = useState(height)
  const [boxWidth, setBoxWidth] = useState(0)
  const [reload, setReload] = useState(0)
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
  }, [reload]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(push, 180); return () => clearTimeout(t) }, [html, css])
  useEffect(() => {
    if (!box.current || !window.ResizeObserver) return undefined
    const ro = new ResizeObserver(([entry]) => setBoxWidth(entry.contentRect.width))
    ro.observe(box.current)
    return () => ro.disconnect()
  }, [])

  const width = DEVICES.find((d) => d.id === device)?.width || null
  const scale = width && boxWidth ? Math.min(1, boxWidth / width) : 1
  const h = autoHeight ? Math.min(Math.max(pageHeight, 60), maxHeight) : height
  return (
    <div className={`web-preview ${width ? 'device' : ''}`} ref={box} style={{ height: h * scale + (width ? 2 : 0) }}>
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
    </div>
  )
}

/** A one-line note under a preview when a link or form was used inside it. */
export function previewNote(msg) {
  if (msg.type === 'link') return `Links don't leave the preview — this one goes to “${msg.href}”${msg.target === '_blank' ? ' (in a new tab)' : ''}.`
  if (msg.type === 'submit') return msg.fields?.length ? `Form submitted with: ${msg.fields.map(([k, v]) => `${k}=${v}`).join(' · ')}` : 'Form submitted (no named fields — give your inputs a name attribute).'
  return ''
}
