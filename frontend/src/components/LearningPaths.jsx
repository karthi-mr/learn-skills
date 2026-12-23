// Topics page → "Learning paths": suggested orders through the topics, with where you are on each (✓ done, the next
// topic highlighted). The path you chose (getting-started card, or "Follow this path" here) comes first.
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ArrowRight, Award, Check, ChevronDown, Loader2, Route } from 'lucide-react'
import { api } from '../api'
import { PATHS, choosePath, chosenPath, pathProgress } from '../lib/paths'

const OPEN_KEY = 'skillforge.paths.open'

// Folded by default, so the courses are what you see first; the path you follow always shows.
export default function LearningPaths({ topics }) {
  const [mine, setMine] = useState(chosenPath)
  const [open, setOpen] = useState(() => { try { return localStorage.getItem(OPEN_KEY) === '1' } catch { return false } })
  const toggle = () => setOpen((o) => { try { localStorage.setItem(OPEN_KEY, o ? '0' : '1') } catch { /* private mode */ } return !o })
  const [certs, setCerts] = useState({})          // path id → { done, total, ready, certificate }
  const [claiming, setClaiming] = useState('')
  const [error, setError] = useState('')
  useEffect(() => { api.paths().then((rows) => setCerts(Object.fromEntries(rows.map((r) => [r.id, r])))).catch(() => {}) }, [])
  const claim = async (id) => {
    setClaiming(id); setError('')
    try {
      const c = await api.claimPathCertificate(id)
      setCerts((m) => ({ ...m, [id]: { ...m[id], certificate: c.code } }))
    } catch (e) { setError(e.message) } finally { setClaiming('') }
  }
  const paths = PATHS.map((p) => pathProgress(p, topics)).filter((p) => p.total >= 2)
  const ordered = [...paths.filter((p) => p.id === mine), ...paths.filter((p) => p.id !== mine)]
  if (!ordered.length) return null
  const shown = open ? ordered : ordered.filter((p) => p.id === mine)
  return (
    <section className="paths" aria-label="Learning paths">
      <button type="button" className="paths-toggle" aria-expanded={open} onClick={toggle}>
        <Route size={18} /> Learning paths
        <span className="muted small grow">{ordered.length} suggested orders for a goal — any course can still be taken on its own</span>
        <span className="muted small">{open ? 'Hide' : 'Show all'}</span><ChevronDown size={17} className="chev" />
      </button>
      {error && <p className="error">{error}</p>}
      {shown.length > 0 && <div className="paths-list">
        {shown.map((p) => (
          <div key={p.id} className={`path card ${p.id === mine ? 'mine' : ''}`}>
            <div className="path-head">
              <strong>{p.title}</strong>
              {p.id === mine && <span className="path-badge">Your path</span>}
              <span className="muted small grow">{p.blurb}</span>
              <span className="muted small path-count">{p.done}/{p.total}</span>
              {p.id !== mine && <button type="button" className="link-btn small" onClick={() => { choosePath(p.id); setMine(p.id) }}>Follow this path</button>}
            </div>
            <ol className="path-steps">
              {p.steps.map((s, i) => (
                <li key={s.slug} className={`${s.done ? 'done' : ''} ${s.current ? 'current' : ''}`}>
                  {i > 0 && <ArrowRight size={13} className="path-arrow" aria-hidden />}
                  <Link to={`/learn/${s.slug}`} className="path-step" aria-current={s.current ? 'step' : undefined}
                    title={s.done ? 'Finished' : s.current ? 'Up next on this path' : ''}>
                    {s.done && <Check size={13} aria-label="finished" />}
                    {s.topic.title}
                  </Link>
                </li>
              ))}
            </ol>
            {certs[p.id] && (
              <div className="path-cert">
                <Award size={15} />
                {certs[p.id].certificate
                  ? <Link to={`/path-certificate/${certs[p.id].certificate}`}>View your {p.title} path certificate</Link>
                  : certs[p.id].ready
                    ? <button type="button" className="btn btn-primary btn-sm" disabled={claiming === p.id} onClick={() => claim(p.id)}>
                      {claiming === p.id && <Loader2 size={14} className="spin" />} Get your path certificate</button>
                    : <span className="muted small">Path certificate: {certs[p.id].done} of {certs[p.id].total} course certificates earned</span>}
              </div>
            )}
          </div>
        ))}
      </div>}
    </section>
  )
}
