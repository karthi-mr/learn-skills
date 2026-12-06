// Two panes side by side with a draggable divider (mouse, touch, or arrow keys when the divider has focus;
// double-click resets). The split is remembered per `id`. Narrower than `stackBelow` px, or with `stack`, the panes stack instead.
import { useEffect, useRef, useState } from 'react'

const read = (id, initial) => {
  try { const v = Number(localStorage.getItem(`skillforge.split.${id}`)); return v > 0 && v < 1 ? v : initial } catch { return initial }
}

export default function SplitPane({ id, left, right, initial = 0.5, min = 0.25, max = 0.75, stackBelow = 760, stack = false, className = '', label = 'Resize the panes' }) {
  const box = useRef(null)
  const [ratio, setRatio] = useState(() => read(id, initial))
  const [width, setWidth] = useState(0)
  const [dragging, setDragging] = useState(false)

  useEffect(() => { try { localStorage.setItem(`skillforge.split.${id}`, String(ratio)) } catch { /* not remembered */ } }, [id, ratio])
  useEffect(() => {
    if (!box.current || !window.ResizeObserver) return undefined
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(box.current)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    document.body.classList.toggle('split-dragging', dragging)
    return () => document.body.classList.remove('split-dragging')
  }, [dragging])

  const clamp = (v) => Math.min(max, Math.max(min, v))
  const onPointerDown = (e) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    setDragging(true)
  }
  const onPointerMove = (e) => {
    if (!dragging || !box.current) return
    const r = box.current.getBoundingClientRect()
    setRatio(clamp((e.clientX - r.left) / r.width))
  }
  const onKeyDown = (e) => {
    const step = e.shiftKey ? 0.1 : 0.03
    if (e.key === 'ArrowLeft') { e.preventDefault(); setRatio((v) => clamp(v - step)) }
    else if (e.key === 'ArrowRight') { e.preventDefault(); setRatio((v) => clamp(v + step)) }
    else if (e.key === 'Home') { e.preventDefault(); setRatio(min) }
    else if (e.key === 'End') { e.preventDefault(); setRatio(max) }
  }

  const stacked = stack || (width > 0 && width < stackBelow)
  return (
    <div ref={box} className={`split ${stacked ? 'stacked' : ''} ${className}`}
      style={stacked ? undefined : { gridTemplateColumns: `minmax(0, ${ratio}fr) 12px minmax(0, ${1 - ratio}fr)` }}>
      <div className="split-pane">{left}</div>
      {!stacked && (
        <div className={`split-divider ${dragging ? 'on' : ''}`} role="separator" aria-orientation="vertical" aria-label={label}
          aria-valuemin={Math.round(min * 100)} aria-valuemax={Math.round(max * 100)} aria-valuenow={Math.round(ratio * 100)} tabIndex={0}
          title="Drag to resize · double-click to reset · ← → with the keyboard"
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={() => setDragging(false)} onPointerCancel={() => setDragging(false)}
          onDoubleClick={() => setRatio(initial)} onKeyDown={onKeyDown}>
          <span />
        </div>
      )}
      <div className="split-pane">{right}</div>
    </div>
  )
}
