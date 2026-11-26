import { useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Lock, Search, X } from 'lucide-react'
import { api } from '../api'
import { Highlight, searchTerms } from './Highlight'

export const lessonUrl = (hit, q) =>
  hit.unlocked
    ? `/learn/${hit.topic.slug}/${hit.module.slug}/${hit.section.slug}?q=${encodeURIComponent(q)}`
    : `/learn/${hit.topic.slug}/${hit.module.slug}`

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)

/** Lesson search in the top bar: type to see the best matches, Enter for the full results page. */
export default function SearchBox() {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [loading, setLoading] = useState(false)
  const inputRef = useRef(null)
  const boxRef = useRef(null)
  const navigate = useNavigate()
  const location = useLocation()
  const listId = useId()

  // Close and reset when the page changes.
  useEffect(() => { setOpen(false); setActive(-1) }, [location.pathname])

  // Ctrl/⌘ + K focuses the search from anywhere.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); inputRef.current?.focus(); inputRef.current?.select() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Debounced fetch; ignores responses for queries that are no longer current.
  useEffect(() => {
    const query = q.trim()
    if (searchTerms(query).length === 0) { setHits([]); setLoading(false); return undefined }
    let current = true
    setLoading(true)
    const t = setTimeout(() => {
      api.search(query).then((r) => { if (current) { setHits(r.results.slice(0, 8)); setActive(-1) } })
        .catch(() => { if (current) setHits([]) })
        .finally(() => { if (current) setLoading(false) })
    }, 180)
    return () => { current = false; clearTimeout(t) }
  }, [q])

  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => { if (!boxRef.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const terms = searchTerms(q)
  const showAll = () => { if (terms.length) { navigate(`/search?q=${encodeURIComponent(q.trim())}`); setOpen(false); inputRef.current?.blur() } }

  const onKeyDown = (e) => {
    if (e.key === 'Escape') { setOpen(false); inputRef.current?.blur(); return }
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, hits.length - 1)); return }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, -1)); return }
    if (e.key === 'Enter') {
      e.preventDefault()
      if (active >= 0 && hits[active]) { navigate(lessonUrl(hits[active], q.trim())); setOpen(false); inputRef.current?.blur() }
      else showAll()
    }
  }

  return (
    <div className="lesson-search" ref={boxRef}>
      <label className="lesson-search-field">
        <Search size={15} />
        <input
          ref={inputRef}
          type="search"
          value={q}
          placeholder="Search lessons…"
          aria-label="Search lessons"
          role="combobox"
          aria-expanded={open && terms.length > 0}
          aria-controls={listId}
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          onChange={(e) => { setQ(e.target.value); setOpen(true) }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
        {q ? (
          <button type="button" className="ls-clear" onClick={() => { setQ(''); inputRef.current?.focus() }} aria-label="Clear search"><X size={14} /></button>
        ) : <span className="kbd ls-kbd">{isMac ? '⌘K' : 'Ctrl K'}</span>}
      </label>
      {open && terms.length > 0 && (
        <div className="ls-pop card" id={listId} role="listbox" aria-label="Lesson search results">
          {loading && hits.length === 0 && <div className="ls-empty muted small">Searching…</div>}
          {!loading && hits.length === 0 && <div className="ls-empty muted small">No lessons mention “{q.trim()}”.</div>}
          {hits.map((h, i) => (
            <Link
              key={`${h.topic.slug}/${h.module.slug}/${h.section.slug}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={`ls-hit ${i === active ? 'on' : ''}`}
              to={lessonUrl(h, q.trim())}
              onMouseEnter={() => setActive(i)}
              onClick={() => setOpen(false)}
            >
              <div className="ls-hit-title">
                {!h.unlocked && <Lock size={12} />} <Highlight text={h.section.title} terms={terms} />
              </div>
              <div className="ls-hit-where muted small">{h.topic.title} · Module {h.module.index}: {h.module.title}</div>
              <div className="ls-hit-snippet small"><Highlight text={h.snippet} terms={terms} /></div>
            </Link>
          ))}
          {hits.length > 0 && <button type="button" className="ls-all" onClick={showAll}>See all results for “{q.trim()}” ↵</button>}
        </div>
      )}
    </div>
  )
}
