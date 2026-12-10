import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { BookOpen, Lock, Search, X } from 'lucide-react'
import { api } from '../api'
import { Highlight, searchTerms } from '../components/Highlight'
import { lessonUrl } from '../components/SearchBox'
import { Crumbs, Page } from '../components/ui'

export default function SearchPage() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') || ''
  const topicFilter = params.get('topic') || ''
  const [draft, setDraft] = useState(q)
  const [state, setState] = useState({ status: 'idle', results: [] })
  const inputRef = useRef(null)

  useEffect(() => { setDraft(q) }, [q])
  useEffect(() => { if (!q) inputRef.current?.focus() }, [q])

  useEffect(() => {
    if (searchTerms(q).length === 0) { setState({ status: 'idle', results: [] }); return undefined }
    let current = true
    setState((s) => ({ ...s, status: 'loading' }))
    api.search(q)
      .then((r) => { if (current) setState({ status: 'done', results: r.results }) })
      .catch((e) => { if (current) setState({ status: 'error', results: [], error: e.message }) })
    return () => { current = false }
  }, [q])

  const terms = searchTerms(q)
  const topics = useMemo(() => {
    const seen = new Map()
    for (const r of state.results) seen.set(r.topic.slug, { ...r.topic, count: (seen.get(r.topic.slug)?.count || 0) + 1 })
    return [...seen.values()]
  }, [state.results])
  const shown = topicFilter ? state.results.filter((r) => r.topic.slug === topicFilter) : state.results

  const set = (next) => {
    const p = new URLSearchParams()
    if (next.q) p.set('q', next.q)
    if (next.topic) p.set('topic', next.topic)
    setParams(p, { replace: next.replace })
  }

  return (
    <Page>
      <Crumbs items={[{ label: 'Dashboard', to: '/' }, { label: 'Search' }]} />
      <h1 className="page-title">Search lessons</h1>
      <form className="topic-search card search-page-field" onSubmit={(e) => { e.preventDefault(); set({ q: draft.trim(), topic: '' }) }}>
        <Search size={18} />
        <input ref={inputRef} type="search" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="e.g. useEffect cleanup, awk, binary search, JWT" aria-label="Search all lessons" />
        {draft && <button type="button" className="icon-btn" onClick={() => { setDraft(''); set({ q: '' }); inputRef.current?.focus() }} aria-label="Clear search"><X size={16} /></button>}
        <button type="submit" className="btn btn-primary btn-sm">Search</button>
      </form>

      {state.status === 'idle' && <p className="muted">Searches every lesson's title, summary, text and code examples across all topics. Tip: press <span className="kbd">{/Mac/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</span> on any page.</p>}
      {state.status === 'error' && <div className="form-error">{state.error}</div>}
      {state.status === 'loading' && state.results.length === 0 && <p className="muted">Searching…</p>}

      {state.status === 'done' && state.results.length === 0 && (
        <div className="card empty-state">
          <div className="empty-icon"><Search size={30} /></div>
          <h2>No lessons mention “{q}”</h2>
          <p className="muted">Try fewer or different words — every word must appear in the lesson.</p>
        </div>
      )}

      {state.results.length > 0 && (
        <>
          <div className="search-filters" role="group" aria-label="Filter by topic">
            <button type="button" className={`chip ${!topicFilter ? 'on' : ''}`} aria-pressed={!topicFilter} onClick={() => set({ q, topic: '', replace: true })}>All topics · {state.results.length}</button>
            {topics.map((t) => (
              <button type="button" key={t.slug} className={`chip ${topicFilter === t.slug ? 'on' : ''}`} aria-pressed={topicFilter === t.slug} onClick={() => set({ q, topic: t.slug, replace: true })}>{t.title} · {t.count}</button>
            ))}
          </div>
          <p className="muted small">{shown.length} lesson{shown.length === 1 ? '' : 's'} found{state.results.length >= 40 ? ' (showing the 40 best matches)' : ''}</p>
          <div className="search-results">
            {shown.map((h) => (
              <Link key={`${h.topic.slug}/${h.module.slug}/${h.section.slug}`} to={lessonUrl(h, q)} className={`search-hit card ${h.unlocked ? '' : 'locked'}`}>
                <div className="search-hit-icon">{h.unlocked ? <BookOpen size={18} /> : <Lock size={16} />}</div>
                <div className="grow">
                  <div className="muted small">{h.topic.title} · Module {h.module.index}: {h.module.title}</div>
                  <h3><Highlight text={h.section.title} terms={terms} /></h3>
                  {h.paywalled
                    ? <p className="small muted">Part of the full course — unlock it to read this lesson.</p>
                    : <p className="small"><Highlight text={h.snippet} terms={terms} /></p>}
                  {!h.unlocked && <span className="search-locked-note small">{h.enrolled === false ? 'Enroll in this course to open it' : 'Locked — opens the module preview'}</span>}
                </div>
              </Link>
            ))}
          </div>
        </>
      )}
    </Page>
  )
}
