import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowRight, BookA, Bookmark, NotebookPen, Search, X } from 'lucide-react'
import { api } from '../api'
import Markdown from '../components/Markdown'
import { ErrorState, Loader, Page } from '../components/ui'

const TABS = [
  { id: 'bookmarks', label: 'Bookmarks', icon: Bookmark },
  { id: 'notes', label: 'Notes', icon: NotebookPen },
  { id: 'glossary', label: 'Glossary', icon: BookA },
]

const lessonUrl = (x) => `/learn/${x.topic.slug}/${x.module.slug}/${x.section.slug}`

function when(iso) {
  return iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : ''
}

function LessonRow({ item, children }) {
  return (
    <Link to={lessonUrl(item)} className="card nb-row" style={{ '--g1': item.topic.gradient[0] }}>
      <span className="nb-dot" />
      <span className="grow">
        <span className="eyebrow">{item.topic.title} · Module {item.module.index}: {item.module.title}</span>
        <strong>{item.section.title}</strong>
        {children}
      </span>
      <ArrowRight size={16} />
    </Link>
  )
}

function Glossary({ entries }) {
  const [q, setQ] = useState('')
  const [topic, setTopic] = useState('')
  const topics = useMemo(() => [...new Map(entries.map((e) => [e.topic.slug, e.topic])).values()].sort((a, b) => a.title.localeCompare(b.title)), [entries])
  const visible = useMemo(() => {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean)
    return entries.filter((e) => (!topic || e.topic.slug === topic) && terms.every((t) => `${e.term} ${e.definition}`.toLowerCase().includes(t)))
  }, [entries, q, topic])
  const groups = useMemo(() => {
    const g = new Map()
    for (const e of visible) {
      const ch = e.term.replace(/^[^A-Za-z0-9]+/, '').charAt(0).toUpperCase()
      const key = /[A-Z]/.test(ch) ? ch : '#'
      if (!g.has(key)) g.set(key, [])
      g.get(key).push(e)
    }
    return [...g.entries()]
  }, [visible])

  return (
    <>
      <label className="topic-search card">
        <Search size={18} className="muted" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search terms and definitions… (e.g. container, BGP, XLOOKUP)" aria-label="Search glossary" />
        {q && <button type="button" className="icon-btn" onClick={() => setQ('')} aria-label="Clear search"><X size={16} /></button>}
      </label>
      <div className="chip-row" role="group" aria-label="Filter by topic">
        <button type="button" className={`chip-btn ${!topic ? 'on' : ''}`} onClick={() => setTopic('')}>All topics</button>
        {topics.map((t) => <button key={t.slug} type="button" className={`chip-btn ${topic === t.slug ? 'on' : ''}`} onClick={() => setTopic(t.slug)}>{t.title}</button>)}
      </div>
      <p className="muted small">{visible.length} of {entries.length} terms · collected from every lesson's definition boxes</p>
      {groups.length > 0 && (
        <nav className="az-bar" aria-label="Jump to letter">
          {groups.map(([letter]) => <a key={letter} href={`#gl-${letter}`}>{letter}</a>)}
        </nav>
      )}
      {groups.length === 0 && <div className="card no-results"><Search size={22} className="muted" /><h3>No terms match</h3></div>}
      {groups.map(([letter, items]) => (
        <section key={letter} id={`gl-${letter}`} className="gl-group">
          <h2 className="gl-letter">{letter}</h2>
          <div className="gl-list">
            {items.map((e) => (
              <article key={`${e.topic.slug}:${e.term}`} className="card gl-entry" style={{ '--g1': e.topic.gradient[0] }}>
                <header>
                  <h3>{e.term}</h3>
                  <span className="gl-topic">{e.topic.title}</span>
                </header>
                <Markdown className="gl-def">{e.definition}</Markdown>
                <Link className="gl-source small" to={lessonUrl(e)}>From M{e.module.index} · {e.section.title} <ArrowRight size={13} /></Link>
              </article>
            ))}
          </div>
        </section>
      ))}
    </>
  )
}

export default function NotebookPage() {
  const [params, setParams] = useSearchParams()
  const tab = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'bookmarks'
  const [notebook, setNotebook] = useState(null)
  const [glossary, setGlossary] = useState(null)
  const [error, setError] = useState(null)
  const glossaryRequested = useRef(false)

  useEffect(() => { api.notebook().then(setNotebook).catch(setError) }, [])
  useEffect(() => {
    if (tab === 'glossary' && !glossaryRequested.current) {
      glossaryRequested.current = true
      api.glossary().then((g) => setGlossary(g.entries)).catch(setError)
    }
  }, [tab])

  if (error) return <ErrorState error={error} />
  if (!notebook) return <Loader />

  const bookmarks = notebook.items.filter((i) => i.bookmarked)
  const notes = notebook.items.filter((i) => i.note.trim())
  const counts = { bookmarks: bookmarks.length, notes: notes.length, glossary: glossary?.length }

  return (
    <Page>
      <section className="hero-row">
        <div>
          <p className="eyebrow">Your study space</p>
          <h1 className="page-title">Notebook</h1>
          <p className="muted lead">Lessons you bookmarked, notes you wrote, and a glossary of every key term across all courses.</p>
        </div>
      </section>

      <div className="tabs big-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setParams({ tab: t.id }, { replace: true })}>
            <t.icon size={16} /> {t.label}{counts[t.id] != null ? ` (${counts[t.id]})` : ''}
          </button>
        ))}
      </div>

      {tab === 'bookmarks' && (
        bookmarks.length === 0 ? (
          <div className="card nb-empty"><Bookmark size={22} className="muted" /><p className="muted">No bookmarks yet — use the <strong>Bookmark</strong> button at the top of any lesson to save it here.</p></div>
        ) : (
          <div className="nb-list">
            {bookmarks.map((b, i) => (
              <motion.div key={lessonUrl(b)} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
                <LessonRow item={b}><span className="muted small">Saved {when(b.updated_at)}</span></LessonRow>
              </motion.div>
            ))}
          </div>
        )
      )}

      {tab === 'notes' && (
        notes.length === 0 ? (
          <div className="card nb-empty"><NotebookPen size={22} className="muted" /><p className="muted">No notes yet — every lesson has a <strong>My notes</strong> box under the content. Notes are private and saved automatically.</p></div>
        ) : (
          <div className="nb-list">
            {notes.map((n, i) => (
              <motion.div key={lessonUrl(n)} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
                <LessonRow item={n}>
                  <span className="nb-note">{n.note}</span>
                  <span className="muted small">Edited {when(n.updated_at)}</span>
                </LessonRow>
              </motion.div>
            ))}
          </div>
        )
      )}

      {tab === 'glossary' && (glossary ? <Glossary entries={glossary} /> : <Loader />)}
    </Page>
  )
}
