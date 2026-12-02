import LearningPaths from '../components/LearningPaths'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Library, Pin, Search, X } from 'lucide-react'
import { api } from '../api'
import { ErrorState, Loader, Page } from '../components/ui'
import TopicCard, { matchesTopic, sortTopics, useTopicPins, useTopicViewModes } from '../components/TopicCard'

function TopicGrid({ items, onTogglePin, onToggleView, delayBase = 0 }) {
  return (
    <div className="topics-grid">
      <AnimatePresence initial={false}>
        {items.map((t, i) => (
          <motion.div key={t.slug} layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }}
            transition={{ delay: delayBase + i * 0.05, layout: { duration: 0.35 } }}>
            <TopicCard topic={t} onTogglePin={onTogglePin} onToggleView={onToggleView} compact />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

export default function TopicsPage() {
  const [topics, setTopics] = useState(null)
  const [error, setError] = useState(null)
  const [query, setQuery] = useState('')
  const [show, setShow] = useState('all')            // all | enrolled | not-enrolled
  const searchRef = useRef(null)
  const [togglePin, pinError] = useTopicPins(setTopics)
  const [toggleView, viewError] = useTopicViewModes(setTopics)

  useEffect(() => { api.topics().then((t) => setTopics(sortTopics(t))).catch(setError) }, [])

  // "/" jumps to the search box.
  useEffect(() => {
    const onKey = (e) => {
      const typing = ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)
      if (e.key === '/' && !typing) { e.preventDefault(); searchRef.current?.focus() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const visible = useMemo(() => (topics || []).filter((t) => matchesTopic(t, query)
    && (show === 'all' || (show === 'enrolled' ? t.enrolled : !t.enrolled))), [topics, query, show])

  if (error) return <ErrorState error={error} />
  if (!topics) return <Loader />

  const pinned = visible.filter((t) => t.pinned)
  const others = visible.filter((t) => !t.pinned)
  const totalPinned = topics.filter((t) => t.pinned).length

  return (
    <Page>
      <section className="hero-row">
        <div>
          <p className="eyebrow">Catalogue</p>
          <h1 className="page-title">All topics</h1>
          <p className="muted lead">
            {topics.length} learning tracks · {totalPinned} pinned. Pin the ones you're working on to keep them at the top.
          </p>
        </div>
      </section>

      {!query && <LearningPaths topics={topics} />}

      <label className="topic-search card">
        <Search size={18} className="muted" />
        <input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') { setQuery(''); e.currentTarget.blur() } }}
          placeholder="Filter topics, modules or lessons…  (e.g. xlookup, docker, rebase)"
          aria-label="Filter topics"
        />
        {query ? (
          <button type="button" className="icon-btn" onClick={() => { setQuery(''); searchRef.current?.focus() }} title="Clear filter" aria-label="Clear filter"><X size={16} /></button>
        ) : (
          <kbd className="kbd">/</kbd>
        )}
      </label>
      <div className="seg topics-filter" role="tablist" aria-label="Show courses">
        {[['all', 'All courses'], ['enrolled', `Enrolled (${topics.filter((t) => t.enrolled).length})`], ['not-enrolled', 'Not enrolled']].map(([v, label]) => (
          <button key={v} type="button" role="tab" aria-selected={show === v} className={show === v ? 'on' : ''} onClick={() => setShow(v)}>{label}</button>
        ))}
      </div>
      {(pinError || viewError) && <p className="pin-error small">{pinError || viewError}</p>}

      <section className="topics-section" aria-labelledby="pinned-heading">
        <div className="tracks-head">
          <h2 className="section-title" id="pinned-heading"><Pin size={18} /> Pinned</h2>
          <span className="muted small">{pinned.length}{query ? ` of ${totalPinned}` : ''}</span>
        </div>
        {pinned.length > 0 ? (
          <TopicGrid items={pinned} onTogglePin={togglePin} onToggleView={toggleView} />
        ) : (
          <div className="card topics-empty">
            <Pin size={20} className="muted" />
            <span className="muted">
              {query && totalPinned ? `No pinned topics match “${query}”.` : 'Nothing pinned yet — use the pin button on any topic below to keep it here.'}
            </span>
          </div>
        )}
      </section>

      <section className="topics-section" aria-labelledby="topics-heading">
        <div className="tracks-head">
          <h2 className="section-title" id="topics-heading"><Library size={18} /> Topics</h2>
          <span className="muted small">{others.length}{query ? ` of ${topics.length - totalPinned}` : ''}</span>
        </div>
        {others.length > 0 ? (
          <TopicGrid items={others} onTogglePin={togglePin} onToggleView={toggleView} delayBase={0.05} />
        ) : (
          <div className="card topics-empty">
            <Search size={20} className="muted" />
            <span className="muted">{query ? `No other topics match “${query}”.` : 'Every topic is pinned.'}</span>
          </div>
        )}
      </section>
    </Page>
  )
}
