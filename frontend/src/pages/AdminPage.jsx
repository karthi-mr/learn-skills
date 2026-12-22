// Admin: sign-ups, confirmed emails, who's active, what people take, certificates — and prices, coupons, payments
// and opening a course for one learner.
// Tabs: Overview, Courses (the course builder), Insights, Activity (the admin activity log) and Status (is it working?).
// Only the admin account (made with `python -m app.create_admin` on the server) and confirmed accounts named in
// ADMIN_EMAILS see it; the API checks that too.
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Activity, Award, IndianRupee, BookOpen, FilePenLine, ChevronLeft, ChevronRight, GraduationCap, HeartPulse, History, LayoutDashboard, MailCheck, Megaphone, RefreshCw, Search, ShieldCheck, TrendingDown, UserPlus, Users } from 'lucide-react'
import { api } from '../api'
import { useAuth } from '../auth'
import { Crumbs, ErrorState, Loader, Page } from '../components/ui'
import { CouponsCard, LearnerAccess, PaymentsCard, PricesCard, RevenueSummary, PaidSwitch } from '../components/AdminShop'
import SignedCodesCard from '../components/AdminSignedCodes'
import AdminCourses from '../components/AdminCourses'
import AdminLessons from '../components/AdminLessons'
import AdminActivity from '../components/AdminActivity'
import AdminInsights from '../components/AdminInsights'
import AdminSales from '../components/AdminSales'
import AdminStatus from '../components/AdminStatus'
import AdminAnnouncements from '../components/AdminAnnouncements'

const TABS = [['overview', 'Overview', LayoutDashboard], ['courses', 'Courses', GraduationCap], ['lessons', 'Lessons', FilePenLine], ['insights', 'Insights', TrendingDown], ['sales', 'Sales', IndianRupee], ['activity', 'Activity', History], ['announcements', 'Announcements', Megaphone], ['status', 'Status', HeartPulse]]

const PAGE = 50
const fmtDate = (s) => (s ? new Date(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
function ago(s) {
  if (!s) return 'never'
  const days = Math.floor((Date.now() - new Date(s).getTime()) / 86_400_000)
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : days < 30 ? `${days} days ago` : fmtDate(s)
}

function Kpi({ icon: I, label, value, sub, tone }) {
  return (
    <div className={`tile card tone-${tone}`}>
      <div className="tile-icon"><I size={20} /></div>
      <div className="tile-value">{value}</div>
      <div className="tile-label">{label}</div>
      {sub && <div className="tile-sub muted small">{sub}</div>}
    </div>
  )
}

export default function AdminPage() {
  const { user } = useAuth()
  const [overview, setOverview] = useState(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState({ q: '', sort: 'newest', offset: 0 })
  const [typed, setTyped] = useState('')
  const [rows, setRows] = useState(null)
  const [reload, setReload] = useState(null)
  const [accessFor, setAccessFor] = useState(null)
  const [params, setParams] = useSearchParams()
  const tab = TABS.some(([t]) => t === params.get('tab')) ? params.get('tab') : 'overview'

  useEffect(() => { if (user?.is_admin) api.adminOverview().then(setOverview).catch((e) => setError(e.message)) }, [user])
  useEffect(() => {
    if (!user?.is_admin) return undefined
    let alive = true
    api.adminUsers({ ...query, limit: PAGE }).then((r) => alive && setRows(r)).catch((e) => alive && setError(e.message))
    return () => { alive = false }
  }, [user, query])
  // search as you type, after a short pause
  useEffect(() => {
    const t = setTimeout(() => setQuery((q) => (q.q === typed.trim() ? q : { ...q, q: typed.trim(), offset: 0 })), 300)
    return () => clearTimeout(t)
  }, [typed])

  if (!user?.is_admin) {
    return (
      <Page>
        <div className="card empty-state">
          <div className="empty-icon"><ShieldCheck size={30} /></div>
          <h2>Admins only</h2>
          <p className="muted">This page is for the people who run this SkillForge server.</p>
          <Link className="btn btn-primary" to="/">Back to your dashboard</Link>
        </div>
      </Page>
    )
  }
  if (error) return <ErrorState error={{ message: error }} back="/" />
  if (!overview) return <Loader />

  const o = overview
  const pct = (n) => (o.users ? Math.round((100 * n) / o.users) : 0)
  const reloadContent = async () => {
    setReload({ busy: true })
    try { const r = await api.adminReloadContent(); setReload({ text: `Reloaded ${r.topics.length} courses from disk.` }) } catch (e) { setReload({ text: e.message, bad: true }) }
  }
  const last = rows ? Math.min(rows.total, query.offset + rows.users.length) : 0

  return (
    <Page>
      <Crumbs items={[{ label: 'Dashboard', to: '/' }, { label: 'Admin' }]} />
      <header className="insights-head row between center-v wrap">
        <div>
          <p className="eyebrow">Running SkillForge</p>
          <h1 className="page-title">Admin</h1>
          <p className="lead">Who's learning here, what they're taking and buying, and the certificates they've earned.</p>
        </div>
        <div className="admin-tools">
          <button type="button" className="btn btn-ghost btn-sm" onClick={reloadContent} disabled={reload?.busy} title="Re-read the course files from disk (after editing them)">
            <RefreshCw size={14} className={reload?.busy ? 'spin' : undefined} /> Reload course content
          </button>
          {reload?.text && <span className={`small ${reload.bad ? 'verify-bad' : 'muted'}`}>{reload.text}</span>}
        </div>
      </header>

      <div className="tabs admin-tabs" role="tablist" aria-label="Admin sections">
        {TABS.map(([t, label, I]) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''}
            onClick={() => setParams(t === 'overview' ? {} : { tab: t })}><I size={14} /> {label}</button>
        ))}
      </div>

      {tab === 'courses' && <AdminCourses />}
      {tab === 'lessons' && <AdminLessons />}
      {tab === 'insights' && <AdminInsights />}
      {tab === 'sales' && <AdminSales />}
      {tab === 'activity' && <AdminActivity />}
      {tab === 'status' && <AdminStatus />}
      {tab === 'announcements' && <AdminAnnouncements />}
      {tab === 'overview' && <>
      <section className="tiles insights-tiles">
        <Kpi icon={Users} tone="violet" label="Learners" value={o.users} sub={`${o.new_30d} joined in the last 30 days`} />
        <Kpi icon={UserPlus} tone="pink" label="New this week" value={o.new_7d} sub="sign-ups in the last 7 days" />
        <Kpi icon={Activity} tone="teal" label="Active this week" value={o.active_7d} sub={`${pct(o.active_7d)}% of learners · quizzes, projects, problems, focus`} />
        <Kpi icon={MailCheck} tone="amber" label="Confirmed emails" value={`${pct(o.verified)}%`} sub={`${o.verified} of ${o.users}`} />
      </section>

      <PaidSwitch />
      <RevenueSummary o={o} />

      <div className="insights-grid">
        <section className="card insights-card">
          <h2 className="section-title"><BookOpen size={18} /> Enrollments by course <span className="muted small">· {o.enrollments} in all</span></h2>
          {o.courses.length ? (
            <table className="insights-table">
              <thead><tr><th>Course</th><th className="num">Learners</th></tr></thead>
              <tbody>{o.courses.map((c) => (
                <tr key={c.slug}><td><Link to={`/learn/${c.slug}`}>{c.title}</Link></td><td className="num">{c.enrolled}</td></tr>
              ))}</tbody>
            </table>
          ) : <p className="muted">Nobody has enrolled in a course yet.</p>}
        </section>
        <section className="card insights-card">
          <h2 className="section-title"><Award size={18} /> Latest certificates <span className="muted small">· {o.certificates} issued</span></h2>
          {o.recent_certificates.length ? (
            <table className="insights-table">
              <thead><tr><th>Learner</th><th>Course</th><th>Issued</th></tr></thead>
              <tbody>{o.recent_certificates.map((c) => (
                <tr key={c.code}><td><Link to={`/certificate/${c.code}`}>{c.name}</Link></td><td>{c.course}</td><td className="admin-nowrap">{fmtDate(c.issued_at)}</td></tr>
              ))}</tbody>
            </table>
          ) : <p className="muted">No certificates yet.</p>}
        </section>
      </div>

      <section className="card insights-card">
        <div className="row between center-v wrap admin-users-head">
          <h2 className="section-title"><Users size={18} /> Learners {rows && <span className="muted small">· {rows.total}{query.q ? ` matching “${query.q}”` : ''}</span>}</h2>
          <div className="row center-v admin-filters">
            <label className="admin-search"><Search size={15} aria-hidden /><input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search name or email" aria-label="Search learners by name or email" /></label>
            <select value={query.sort} onChange={(e) => setQuery({ ...query, sort: e.target.value, offset: 0 })} aria-label="Sort learners">
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="active">Recently active</option>
              <option value="name">Name A–Z</option>
            </select>
          </div>
        </div>
        {!rows ? <Loader /> : rows.users.length ? (
          <>
            <div className="admin-table-wrap">
              <table className="insights-table admin-users">
                <thead><tr><th>Learner</th><th>Joined</th><th>Last active</th><th className="num">Courses</th><th className="num">Quizzes</th><th className="num">Projects</th><th className="num">Certificates</th><th /></tr></thead>
                <tbody>{rows.users.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <strong>{u.name}</strong>{u.is_admin && <span className="admin-tag">admin</span>}
                      <div className="muted small">{u.email}{!u.email_verified && <span className="admin-unconfirmed" title="Hasn't opened the confirmation link yet"> · not confirmed</span>}</div>
                    </td>
                    <td className="admin-nowrap">{fmtDate(u.created_at)}</td>
                    <td className="admin-nowrap">{ago(u.last_active)}</td>
                    <td className="num">{u.enrollments}</td><td className="num">{u.quizzes}</td><td className="num">{u.projects}</td><td className="num">{u.certificates}</td>
                    <td><button type="button" className="btn btn-ghost btn-sm" onClick={() => setAccessFor(u)}>Courses</button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            {rows.total > PAGE && (
              <div className="row center-v admin-pager">
                <span className="muted small">{query.offset + 1}–{last} of {rows.total}</span>
                <button type="button" className="icon-btn" disabled={query.offset === 0} onClick={() => setQuery({ ...query, offset: Math.max(0, query.offset - PAGE) })} aria-label="Previous page"><ChevronLeft size={16} /></button>
                <button type="button" className="icon-btn" disabled={last >= rows.total} onClick={() => setQuery({ ...query, offset: query.offset + PAGE })} aria-label="Next page"><ChevronRight size={16} /></button>
              </div>
            )}
          </>
        ) : <p className="muted">No learners match “{query.q}”.</p>}
      </section>

      <PricesCard />
      <CouponsCard />
      <SignedCodesCard />
      <PaymentsCard />
      </>}
      {accessFor && <LearnerAccess user={accessFor} onClose={() => setAccessFor(null)} />}
    </Page>
  )
}
