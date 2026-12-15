// /whats-new — every version's changes, newest first, from backend/RELEASE_NOTES.md (GET /api/release-notes).
// Public like the legal pages. A timeline grouped by month, with topic tags guessed from each entry's text, filters,
// search and a jump-to-month sidebar. Opening it clears the "new" dot for this version (lib/whatsNew.js).
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { ArrowUp, CalendarDays, Rocket, Search, Sparkles, Tag, X } from 'lucide-react'
import { api } from '../api'
import { useAuth } from '../auth'
import ThemeSwitch from '../components/ThemeSwitch'
import LegalLinks from '../components/LegalLinks'
import Markdown from '../components/Markdown'
import { APP_VERSION } from '../version'
import { markWhatsNewSeen } from '../lib/whatsNew'

const FIRST = 12 // entries shown before "Show older versions" when no filter or search is on

// Topic tags, guessed from an entry's text. Order = display order; at most 3 per entry.
export const TOPICS = [
  { id: 'courses', label: 'Courses', test: /\bcourses?\b.*\bmodules?\b|\bmodules?\b.*\bcourses?\b|\bcourse:/i },
  { id: 'learning', label: 'Learning', test: /\b(lessons?|quiz|exams?|certificates?|flashcards?|placement|exercises?|hints?|planner|goals?|streak)\b/i },
  { id: 'playground', label: 'Playgrounds', test: /\b(playgrounds?|visuali[sz]e|editors?|notebooks?|terminal|spreadsheet)\b/i },
  { id: 'admin', label: 'Admin', test: /\badmin\b/i },
  { id: 'security', label: 'Security', test: /\b(security|sandbox|passwords?|two-step|passkeys?|csrf|lockout|signed)\b/i },
  { id: 'fixes', label: 'Fixes', test: /\b(fix(es|ed)?|no longer)\b/i },
  { id: 'tooling', label: 'Tooling', test: /\b(CI|dependenc(y|ies)|Dependabot|Vite|React 19|Node \d+|Playwright|Python 3\.\d+|lint)\b/ },
]
const topicsOf = (r) => TOPICS.filter((t) => t.test.test(r.body)).slice(0, 3).map((t) => t.id)

const key = (v) => v.split('.').map(Number)
const cmp = (x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
const within = (r, v) => cmp(key(r.first), key(v)) <= 0 && cmp(key(v), key(r.last)) <= 0

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
function monthOf(date) {
  const m = /^(\d{1,2}) ([A-Z][a-z]{2}) (\d{4})$/.exec(date)
  if (!m) return { id: 'earlier', label: 'Earlier' }
  const i = MONTHS.indexOf(m[2])
  return { id: `${m[3]}-${String(i + 1).padStart(2, '0')}`, label: `${LONG[i]} ${m[3]}` }
}
const versionLabel = (r) => (r.first === r.last ? `v${r.last}` : `v${r.first} – v${r.last}`)

export default function WhatsNewPage() {
  const { user } = useAuth()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [topic, setTopic] = useState('')
  const [all, setAll] = useState(false)

  useEffect(() => {
    document.title = "What's new — SkillForge"
    api.releaseNotes().then((d) => { setData(d); markWhatsNewSeen() }).catch((e) => setError(e.message))
  }, [])

  const releases = useMemo(() => (data?.releases || []).map((r) => ({ ...r, topics: topicsOf(r), month: monthOf(r.date) })), [data])
  const counts = useMemo(() => Object.fromEntries(TOPICS.map((t) => [t.id, releases.filter((r) => r.topics.includes(t.id)).length])), [releases])
  const filtering = Boolean(query.trim() || topic)
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    return releases.filter((r) => (!topic || r.topics.includes(topic))
      && (!q || r.versions.includes(q) || r.body.toLowerCase().includes(q) || r.date.toLowerCase().includes(q)))
  }, [releases, query, topic])
  const shown = filtering || all ? matches : matches.slice(0, FIRST)
  const hidden = matches.length - shown.length

  // Group the shown entries by month for the timeline and the sidebar.
  const groups = []
  for (const r of shown) {
    const last = groups[groups.length - 1]
    if (last && last.id === r.month.id) last.items.push(r)
    else groups.push({ ...r.month, items: [r] })
  }
  const allMonths = []
  for (const r of releases) {
    const last = allMonths[allMonths.length - 1]
    if (last && last.id === r.month.id) last.count += 1
    else allMonths.push({ ...r.month, count: 1 })
  }
  const dated = releases.filter((r) => r.month.id !== 'earlier')
  const since = dated[dated.length - 1]?.date

  const jump = (id) => {
    if (!shown.some((r) => r.month.id === id)) { setAll(true); setQuery(''); setTopic('') }
    requestAnimationFrame(() => document.getElementById(`m-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  return (
    <div className="catalog whats-new">
      <div className="wn-glow" aria-hidden />
      <header className="catalog-top">
        <Link to={user ? '/' : '/courses'} className="brand"><span className="brand-mark">⚡</span><span>Skill<span className="grad-text">Forge</span></span></Link>
        <div className="row center-v catalog-top-actions">
          <ThemeSwitch />
          {user
            ? <Link className="btn btn-primary btn-sm" to="/">Go to your dashboard</Link>
            : <Link className="btn btn-ghost btn-sm" to="/courses">Courses</Link>}
        </div>
      </header>

      <section className="wn-hero">
        <span className="wn-eyebrow"><Sparkles size={14} /> Changelog</span>
        <h1>What&apos;s <span className="grad-text">new</span> in SkillForge</h1>
        <p className="wn-lead">Every feature, course and fix, version by version. The newest is at the top.</p>
        {data && (
          <div className="wn-stats">
            <div className="wn-stat"><Rocket size={16} /><span><strong>v{APP_VERSION}</strong><small>Your version</small></span></div>
            <div className="wn-stat"><Tag size={16} /><span><strong>{releases.length}</strong><small>Releases</small></span></div>
            {since && <div className="wn-stat"><CalendarDays size={16} /><span><strong>{since}</strong><small>Tracked since</small></span></div>}
          </div>
        )}
      </section>

      <div className="wn-toolbar">
        <label className="wn-search">
          <Search size={16} aria-hidden />
          <input type="search" placeholder="Search releases — notebook, Git, 1.0.150…" value={query}
            onChange={(e) => setQuery(e.target.value)} aria-label="Search the release notes" />
          {query && <button type="button" className="wn-clear" onClick={() => setQuery('')} aria-label="Clear the search"><X size={14} /></button>}
        </label>
        <div className="wn-chips" role="group" aria-label="Filter by topic">
          <button type="button" className={`wn-chip${!topic ? ' on' : ''}`} aria-pressed={!topic} onClick={() => setTopic('')}>All <span>{releases.length}</span></button>
          {TOPICS.map((t) => (
            <button key={t.id} type="button" className={`wn-chip wn-t-${t.id}${topic === t.id ? ' on' : ''}`} aria-pressed={topic === t.id}
              onClick={() => setTopic(topic === t.id ? '' : t.id)}>{t.label} <span>{counts[t.id]}</span></button>
          ))}
        </div>
      </div>

      <div className="wn-layout">
        <aside className="wn-side" aria-label="Jump to a month">
          <div className="wn-side-card">
            <span className="wn-side-title">Jump to</span>
            {allMonths.map((m) => (
              <button key={m.id} type="button" className="wn-side-link" onClick={() => jump(m.id)}>
                <span>{m.label}</span><span className="wn-side-count">{m.count}</span>
              </button>
            ))}
            <button type="button" className="wn-side-link wn-top" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
              <ArrowUp size={14} /> Back to top
            </button>
          </div>
        </aside>

        <main className="wn-main">
          {error && <p className="error-text" role="alert">Couldn&apos;t load the release notes: {error}</p>}
          {!data && !error && <div className="wn-skeleton" aria-label="Loading">{[0, 1, 2].map((i) => <div key={i} className="wn-skel-card" />)}</div>}
          {data && shown.length === 0 && (
            <div className="wn-empty">
              <Search size={22} />
              <p>No release matches{query ? <> “{query}”</> : null}{topic ? <> in {TOPICS.find((t) => t.id === topic).label}</> : null}.</p>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setQuery(''); setTopic('') }}>Clear filters</button>
            </div>
          )}

          {groups.map((g) => (
            <section key={g.id} className="wn-month" id={`m-${g.id}`} aria-label={g.label}>
              <h2 className="wn-month-title">{g.label}</h2>
              <ol className="wn-timeline">
                {g.items.map((r) => {
                  const latest = r === releases[0]
                  const current = within(r, APP_VERSION)
                  return (
                    <li key={r.versions} className={`wn-item${latest ? ' wn-latest' : ''}`} id={`v${r.last}`}>
                      <span className="wn-node" aria-hidden />
                      <article className="wn-card">
                        <header className="wn-card-head">
                          <h3 className="wn-ver">{versionLabel(r)}</h3>
                          <time className="wn-date">{r.date}</time>
                          <span className="grow" />
                          {latest && <span className="wn-pill wn-pill-latest">Latest</span>}
                          {current && <span className="wn-pill wn-pill-yours">Your version</span>}
                        </header>
                        {r.topics.length > 0 && (
                          <div className="wn-tags">
                            {r.topics.map((t) => <span key={t} className={`wn-tag wn-t-${t}`}>{TOPICS.find((x) => x.id === t).label}</span>)}
                          </div>
                        )}
                        <Markdown className="wn-body">{r.body}</Markdown>
                      </article>
                    </li>
                  )
                })}
              </ol>
            </section>
          ))}

          {hidden > 0 && (
            <button type="button" className="wn-more" onClick={() => setAll(true)}>Show {hidden} older releases</button>
          )}
        </main>
      </div>
      <footer className="footer"><LegalLinks /></footer>
    </div>
  )
}
