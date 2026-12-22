// /courses — the public course catalogue: every course with what's in it, its level and price, open to people who
// haven't signed up yet (no account needed). Module 1 of every course is free, so the call to action is "Start free".
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { motion } from 'framer-motion'
import { ArrowRight, BookOpen, ChevronDown, ClipboardCheck, Clock, FlaskConical, Layers, Search } from 'lucide-react'
import { api } from '../api'
import { useAuth } from '../auth'
import ThemeSwitch from '../components/ThemeSwitch'
import LegalLinks from '../components/LegalLinks'
import { Icon } from '../components/ui'
import { rupees, xpText } from '../components/UnlockDialog'

export default function CatalogPage() {
  const { user } = useAuth()
  const [courses, setCourses] = useState(null)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [level, setLevel] = useState('')
  const [open, setOpen] = useState(null)

  useEffect(() => { document.title = 'Courses — SkillForge' }, [])
  useEffect(() => { api.catalog().then(setCourses).catch((e) => setError(e.message)) }, [])

  const levels = useMemo(() => [...new Set((courses || []).map((c) => c.level))].sort(), [courses])
  const shown = (courses || []).filter((c) => {
    const text = `${c.title} ${c.tagline} ${c.description} ${c.tags.join(' ')} ${c.modules.map((m) => m.title).join(' ')}`.toLowerCase()
    return (!q.trim() || text.includes(q.trim().toLowerCase())) && (!level || c.level === level)
  })
  const allFree = courses?.length > 0 && courses.every((c) => c.free)
  const start = (slug) => (user ? { to: `/learn/${slug}` } : { to: '/login', state: { from: `/learn/${slug}`, signup: true } })

  return (
    <div className="catalog">
      <div className="bg-blobs" aria-hidden><span className="blob b1" /><span className="blob b2" /><span className="blob b3" /></div>
      <header className="catalog-top">
        <Link to={user ? '/' : '/courses'} className="brand"><span className="brand-mark">⚡</span><span>Skill<span className="grad-text">Forge</span></span></Link>
        <div className="row center-v catalog-top-actions">
          <ThemeSwitch />
          {user
            ? <Link className="btn btn-primary btn-sm" to="/">Go to your dashboard</Link>
            : <>
              <Link className="btn btn-ghost btn-sm" to="/login">Log in</Link>
              <Link className="btn btn-primary btn-sm" to="/login" state={{ signup: true }}>Create free account</Link>
            </>}
        </div>
      </header>

      <section className="catalog-hero">
        <h1 className="hero-title">Courses you <span className="grad-text">learn by doing.</span></h1>
        <p className="hero-sub">Short lessons, a quiz after each one, graded projects and a certificate at the end.{courses && (allFree ? ' Every course is free.' : ' Module 1 of every course is free — no card needed.')}</p>
        <div className="row center-v catalog-filters">
          <label className="admin-search catalog-search"><Search size={16} aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search courses, topics, tools…" aria-label="Search courses" /></label>
          {levels.length > 1 && <div className="seg" role="group" aria-label="Level">
            <button type="button" className={!level ? 'on' : ''} onClick={() => setLevel('')}>All levels</button>
            {levels.map((l) => <button key={l} type="button" className={level === l ? 'on' : ''} onClick={() => setLevel(l)}>{l}</button>)}
          </div>}
        </div>
      </section>

      {error && <div className="form-error catalog-error">{error}</div>}
      {!courses ? <div className="loader-wrap"><div className="spinner" /></div> : (
        <>
          <p className="muted small catalog-count">{shown.length} of {courses.length} courses</p>
          <div className="catalog-grid">
            {shown.map((c, i) => (
              <motion.article key={c.slug} className="catalog-card card" style={{ '--g1': c.gradient[0], '--g2': c.gradient[1] }}
                initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 12) * 0.03 }}>
                <div className="catalog-band" />
                <div className="catalog-body">
                  <div className="row center-v catalog-head">
                    <div className="topic-icon"><Icon name={c.icon} size={24} /></div>
                    <span className="muted small">{c.level}</span>
                    <span className="grow" />
                    {c.free
                      ? <span className="price-chip free">Free</span>
                      : <span className="price-chip" title={c.xp_cost ? `or ${xpText(c.xp_cost)} earned in other courses` : undefined}>{rupees(c.price_paise)}</span>}
                  </div>
                  <h2>{c.title}</h2>
                  {c.tagline && <p className="catalog-tagline">{c.tagline}</p>}
                  <p className="muted catalog-desc">{c.description}</p>
                  <div className="catalog-stats small">
                    <span><Layers size={13} /> {c.modules.length} modules</span>
                    <span><BookOpen size={13} /> {c.lessons} lessons</span>
                    {c.projects > 0 ? <span><FlaskConical size={13} /> {c.projects} graded projects</span> : <span><ClipboardCheck size={13} /> {c.modules.length} module tests</span>}
                    {c.total_minutes > 0 && <span title="Estimated study time for the whole course"><Clock size={13} /> ~{Math.round(c.total_minutes / 60)} h</span>}
                  </div>
                  <button type="button" className="link-btn small catalog-toggle" onClick={() => setOpen(open === c.slug ? null : c.slug)} aria-expanded={open === c.slug}>
                    <ChevronDown size={14} className={open === c.slug ? 'rot' : ''} /> {open === c.slug ? 'Hide' : 'See'} what's inside
                  </button>
                  {open === c.slug && (
                    <ol className="catalog-outline">
                      {c.modules.map((m, j) => (
                        <li key={j}>
                          <strong>{m.title}</strong>{j === 0 && !c.free && <span className="status-pill sp-preview">Free</span>}
                          <div className="muted small">{m.subtitle ? `${m.subtitle} · ` : ''}{m.lessons} lessons · ends with a {m.ends_with === 'test' ? 'module test' : 'graded project'}</div>
                        </li>
                      ))}
                    </ol>
                  )}
                  <div className="catalog-foot">
                    <span className="muted small">{c.free ? 'Every module is free' : 'Module 1 free · then a one-time unlock'}</span>
                    <Link className="btn btn-primary btn-sm" {...start(c.slug)}>{user ? 'Open course' : 'Start free'} <ArrowRight size={15} /></Link>
                  </div>
                </div>
              </motion.article>
            ))}
          </div>
          {!shown.length && <p className="muted catalog-none">No courses match “{q}”.</p>}
        </>
      )}
      <footer className="catalog-footer"><LegalLinks /></footer>
    </div>
  )
}
