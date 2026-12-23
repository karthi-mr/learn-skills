// A row of tabs under a page's title. <SectionTabs> switches between parts of one page (Account); <InsightsTabs> links
// the two Insights pages.
import { useRef } from 'react'
import { NavLink } from 'react-router'
import { BarChart3, ClipboardList } from 'lucide-react'

export function SectionTabs({ label, tabs, active, onChange }) {
  const bar = useRef(null)
  const onKey = (e) => {
    const i = tabs.findIndex((t) => t.id === active)
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key]
    if (to == null) return
    e.preventDefault()
    const next = (to + tabs.length) % tabs.length
    onChange(tabs[next].id)
    bar.current?.querySelectorAll('[role=tab]')[next]?.focus()
  }
  return (
    <div className="page-tabs no-print" role="tablist" aria-label={label} ref={bar} onKeyDown={onKey}>
      {tabs.map(({ id, title, icon: I }) => (
        <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={id === active} aria-controls="tab-panel" tabIndex={id === active ? 0 : -1}
          className={id === active ? 'on' : ''} onClick={() => onChange(id)}><I size={16} /> {title}</button>
      ))}
    </div>
  )
}

export function InsightsTabs() {
  const cls = ({ isActive }) => (isActive ? 'on' : '')
  return (
    <nav className="page-tabs no-print" aria-label="Insights pages">
      <NavLink to="/insights" className={cls}><BarChart3 size={16} /> How you learn</NavLink>
      <NavLink to="/summary" className={cls}><ClipboardList size={16} /> Progress summary</NavLink>
    </nav>
  )
}
