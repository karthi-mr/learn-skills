// "Open in Playground" from a lesson and shared-link buttons, plus the banner a Playground tab shows after a hand-off.
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, ExternalLink, RotateCcw, X } from 'lucide-react'
import { payloadFor, putHandoff, tabFor, takeHandoff } from './handoff'
import { useSidePlayground } from './sideContext'

// In a Playground tab: the hand-off waiting for it (if any) and what the tab held before, for "Restore".
export function useHandoff(tab, current) {
  const [state, setState] = useState(() => { const h = takeHandoff(tab); return h ? { h, backup: current } : null })
  return { handoff: state?.h || null, backup: state?.backup ?? null, close: () => setState(null) }
}

export function OpenInPlayground({ lang, code, tab: forcedTab, payload, label = 'Open in Playground' }) {
  const navigate = useNavigate()
  const location = useLocation()
  const side = useSidePlayground()
  const tab = forcedTab || tabFor(lang, code || '')
  if (!tab) return null
  const open = () => {
    const title = document.querySelector('.lesson h1, article h1, h1')?.textContent?.trim() || 'the lesson'
    const from = { kind: 'lesson', title, path: location.pathname + location.search }
    const data = payload || payloadFor(tab, lang, code)
    if (side?.available) { side.load(tab, data, from); return }        // on a lesson: open beside it, keep reading
    putHandoff(tab, data, from)
    navigate(`/playground?lang=${tab}`)
  }
  return (
    <button type="button" className="open-pg-btn" onClick={open} title={`Open this in the ${tab === 'postgresql' ? 'PostgreSQL' : tab} playground to experiment freely`}>
      <ExternalLink size={13} /> {label}
    </button>
  )
}

// info: { from: {kind: 'lesson'|'share', title, path, author} }, onRestore: () => void (absent when there was nothing to keep)
export function HandoffBanner({ info, onRestore, onClose }) {
  const [restored, setRestored] = useState(false)
  const { pathname } = useLocation()
  if (!info) return null
  const from = info.from || {}
  const onThatLesson = from.path && from.path.split('?')[0] === pathname     // shown in the panel beside the lesson
  return (
    <div className="handoff-banner" role="status">
      <span className="grow">
        {restored ? 'Your previous work is back.' : from.kind === 'share'
          ? <>Opened <strong>{from.title || 'a shared playground'}</strong>{from.author ? <> shared by {from.author}</> : null}.</>
          : <>Loaded the example from <strong>{from.title || 'the lesson'}</strong> — edit and run it freely.</>}
        {!restored && onRestore && ' Your previous work here was kept.'}
      </span>
      {from.kind === 'lesson' && from.path && !onThatLesson && <Link className="btn btn-ghost btn-xs" to={from.path}><ArrowLeft size={13} /> Back to the lesson</Link>}
      {!restored && onRestore && <button type="button" className="btn btn-ghost btn-xs" onClick={() => { onRestore(); setRestored(true) }}><RotateCcw size={13} /> Restore my previous work</button>}
      <button type="button" className="icon-btn" onClick={onClose} aria-label="Dismiss"><X size={14} /></button>
    </div>
  )
}
