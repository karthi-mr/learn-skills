// The Playground docked beside lessons: open it from a lesson ("Playground" button, or any "Open in Playground"),
// keep reading on the left while you experiment on the right. It stays open — with your code — as you move between
// lessons, can be resized by dragging its left edge, and is hidden during quizzes, module tests and exams.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { Maximize2, SquareTerminal, X } from 'lucide-react'
import { useAuth } from '../auth'
import { putHandoff } from './handoff'
import { SidePlaygroundContext } from './sideContext'
import ShortcutsButton from './PlaygroundShortcuts'
import EditorSettingsButton from '../components/EditorSettings'

// loaded only when the panel is first opened, so lessons don't download every playground up front
const PlaygroundTabs = lazy(() => import('../pages/PlaygroundPage').then((m) => ({ default: m.PlaygroundTabs })))

const STORE = 'skillforge.sidePlayground'
const MIN_W = 380
const read = () => {
  try { return { open: false, width: 640, lang: 'python', ...JSON.parse(localStorage.getItem(STORE) || '{}') } } catch { return { open: false, width: 640, lang: 'python' } }
}
const maxWidth = () => Math.max(MIN_W, Math.min(1100, window.innerWidth - 560))   // always leave room to read the lesson

export function SidePlaygroundProvider({ children }) {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const [cfg, setCfg] = useState(read)
  const [reload, setReload] = useState(0)
  const onLesson = /^\/learn\//.test(pathname) && !/\/(quiz|test|exam)$/.test(pathname)
  const available = !!user && onLesson
  const visible = available && cfg.open
  const width = Math.min(cfg.width, maxWidth())

  useEffect(() => { try { localStorage.setItem(STORE, JSON.stringify(cfg)) } catch { /* not remembered */ } }, [cfg])
  // Moving to another lesson, module or topic closes the panel (a jump to a heading on the same page doesn't)
  const lastPath = useRef(pathname)
  useEffect(() => {
    if (lastPath.current !== pathname) setCfg((c) => (c.open ? { ...c, open: false } : c))
    lastPath.current = pathname
  }, [pathname])
  useEffect(() => {
    document.body.classList.toggle('side-pg-open', visible)
    document.documentElement.style.setProperty('--side-w', `${width}px`)
    const bar = document.querySelector('.topbar')
    if (bar) document.documentElement.style.setProperty('--topbar-h', `${bar.offsetHeight}px`)
    return () => document.body.classList.remove('side-pg-open')
  }, [visible, width, pathname])

  const value = useMemo(() => ({
    available, visible,
    open: () => setCfg((c) => ({ ...c, open: true })),
    close: () => setCfg((c) => ({ ...c, open: false })),
    toggle: () => setCfg((c) => ({ ...c, open: !c.open })),
    // load lesson code into the panel (opening it if needed) instead of leaving the lesson
    load: (tab, payload, from) => { putHandoff(tab, payload, from); setCfg((c) => ({ ...c, open: true, lang: tab })); setReload((n) => n + 1) },
  }), [available, visible])

  const startResize = (e) => {
    e.preventDefault()
    const startX = e.clientX, startW = width
    document.body.classList.add('side-pg-resizing')
    const move = (ev) => setCfg((c) => ({ ...c, width: Math.max(MIN_W, Math.min(maxWidth(), startW + startX - ev.clientX)) }))
    const up = () => { document.body.classList.remove('side-pg-resizing'); window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up) }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }

  return (
    <SidePlaygroundContext.Provider value={value}>
      {children}
      {visible && (
        <aside className="side-pg" style={{ width }} aria-label="Playground beside the lesson">
          <div className="side-pg-resize" onMouseDown={startResize} onDoubleClick={() => setCfg((c) => ({ ...c, width: 640 }))} title="Drag to resize · double-click to reset" />
          <div className="side-pg-head">
            <SquareTerminal size={15} /> <strong>Playground</strong>
            <span className="muted small grow">beside the lesson · saved as you go</span>
            <EditorSettingsButton compact listen />
            <ShortcutsButton />
            <Link className="btn btn-ghost btn-xs" to={`/playground?lang=${cfg.lang}`} title="Open the full Playground page (sharing, more room)"><Maximize2 size={13} /> Full page</Link>
            <button type="button" className="icon-btn" onClick={value.close} aria-label="Close the playground panel"><X size={15} /></button>
          </div>
          <div className="side-pg-body">
            <Suspense fallback={<p className="muted small">Loading the playground…</p>}>
              <PlaygroundTabs compact lang={cfg.lang} onLang={(lang) => setCfg((c) => ({ ...c, lang }))} register={() => {}} reload={reload} />
            </Suspense>
          </div>
        </aside>
      )}
    </SidePlaygroundContext.Provider>
  )
}
