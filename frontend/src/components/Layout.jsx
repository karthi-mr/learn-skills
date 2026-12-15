import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router'
import { BarChart3, CalendarDays, ClipboardList, Flame, LayoutDashboard, Search, Sparkles, Library, NotebookPen, SquareTerminal } from 'lucide-react'
import { useAuth } from '../auth'
import { api } from '../api'
import UserMenu from './UserMenu'
import VerifyBanner from './VerifyBanner'
import TwoStepNudge from './TwoStepNudge'
import AnnouncementBanner from './AnnouncementBanner'
import UpdateBanner from './UpdateBanner'
import ErrorBoundary from './ErrorBoundary'
import { FocusButton, FocusPanel } from './FocusTimer'
import SearchBox from './SearchBox'
import { APP_VERSION } from '../version'
import LegalLinks from './LegalLinks'
import Tour from './Tour'

// After the first page has settled, fetch the code for the pages people open next (lessons, the playground and its
// editor) while the browser is idle, so they open without a wait. Skipped on data-saver and slow connections.
function prefetchWhenIdle() {
  const conn = navigator.connection
  if (conn?.saveData || /(^|-)2g$/.test(conn?.effectiveType || '')) return () => {}
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1))
  const timer = setTimeout(() => idle(() => {
    import('../pages/LessonPage').catch(() => {})
    import('../pages/PlaygroundPage').catch(() => {})
    import('./CodeMirrorEditor').catch(() => {})
  }), 4000)
  return () => clearTimeout(timer)
}

export default function Layout({ children }) {
  const { user, logout } = useAuth()
  const [stats, setStats] = useState(null)
  const location = useLocation()
  const topbar = useRef(null)

  useEffect(() => (user ? prefetchWhenIdle() : undefined), [user])

  // --topbar-h: the top bar's real height, so sticky bars (notebook toolbar, previews…) sit right under it
  useEffect(() => {
    const bar = topbar.current
    if (!bar) return undefined
    const set = () => document.documentElement.style.setProperty('--topbar-h', `${bar.offsetHeight}px`)
    set()
    const ro = new ResizeObserver(set)
    ro.observe(bar)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const refresh = () => api.stats().then(setStats).catch(() => {})
    refresh()
    window.addEventListener('skillforge:progress', refresh)
    return () => window.removeEventListener('skillforge:progress', refresh)
  }, [location.pathname])

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <div className="bg-blobs" aria-hidden>
        <span className="blob b1" /><span className="blob b2" /><span className="blob b3" />
      </div>
      <header className="topbar" ref={topbar}>
        <div className="topbar-inner">
        <Link to="/" className="brand">
          <span className="brand-mark">⚡</span>
          <span>Skill<span className="grad-text">Forge</span></span>
        </Link>
        <nav className="topnav" aria-label="Main">
          <NavLink to="/" end title="Dashboard" aria-label="Dashboard"><LayoutDashboard size={15} /><span className="nav-label">Dashboard</span></NavLink>
          <NavLink to="/topics" title="Topics" aria-label="Topics"><Library size={15} /><span className="nav-label">Topics</span></NavLink>
          <NavLink to="/planner" title="Planner" aria-label="Planner"><CalendarDays size={15} /><span className="nav-label">Planner</span></NavLink>
          <NavLink to="/notebook" title="Notebook" aria-label="Notebook"><NotebookPen size={15} /><span className="nav-label">Notebook</span></NavLink>
          <NavLink to="/playground" title="Playground" aria-label="Playground"><SquareTerminal size={15} /><span className="nav-label">Playground</span></NavLink>
          <NavLink to="/insights" title="Insights" aria-label="Insights"><BarChart3 size={15} /><span className="nav-label">Insights</span></NavLink>
          <NavLink to="/summary" title="Summary" aria-label="Summary"><ClipboardList size={15} /><span className="nav-label">Summary</span></NavLink>
        </nav>
        <SearchBox />
        <Link to="/search" className="icon-btn search-mobile" title="Search lessons" aria-label="Search lessons"><Search size={18} /></Link>
        <div className="topbar-right">
          {stats && (
            <>
              <div className="chip chip-xp topbar-progress" title={`Level ${stats.level} · ${stats.xp.toLocaleString()} XP · ${stats.level_progress}% of the way to level ${stats.level + 1} (${500 - (stats.xp % 500)} XP to go)${stats.xp_balance != null ? ` · ${stats.xp_balance.toLocaleString()} XP to spend on unlocking courses` : ''}`}>
                <Flame size={15} /> Lv {stats.level} <span className="topbar-progress-sep" aria-hidden>·</span> <Sparkles size={14} /> {stats.xp.toLocaleString()} XP
                <span className="topbar-level-bar" aria-hidden><span style={{ width: `${stats.level_progress}%` }} /></span>
              </div>
            </>
          )}
          <FocusButton />
          <UserMenu user={user} onLogout={logout} />
        </div>
        </div>
      </header>
      <nav className="mobile-tabs" aria-label="Sections">
        <NavLink to="/" end><LayoutDashboard size={15} /> Dashboard</NavLink>
        <NavLink to="/topics"><Library size={15} /> Topics</NavLink>
        <NavLink to="/planner"><CalendarDays size={15} /> Planner</NavLink>
        <NavLink to="/notebook"><NotebookPen size={15} /> Notebook</NavLink>
        <NavLink to="/playground"><SquareTerminal size={15} /> Playground</NavLink>
        <NavLink to="/insights"><BarChart3 size={15} /> Insights</NavLink>
        <NavLink to="/summary"><ClipboardList size={15} /> Summary</NavLink>
      </nav>
      <VerifyBanner user={user} />
      <UpdateBanner user={user} />
      <AnnouncementBanner user={user} />
      <TwoStepNudge user={user} />
      <main className="main" id="main-content" tabIndex={-1}><ErrorBoundary variant="page" resetKey={location.pathname}>{children}</ErrorBoundary></main>
      <FocusPanel />
      {user && user.tour_seen === false && location.pathname === '/' && <Tour />}
      <footer className="footer">
        <span>Built with FastAPI · React · PostgreSQL — learn by doing ⚡ <Link to="/whats-new" className="version-badge" title={`SkillForge version ${APP_VERSION} · what's new`}>v{APP_VERSION}</Link></span>
        <LegalLinks />
      </footer>
    </div>
  )
}
