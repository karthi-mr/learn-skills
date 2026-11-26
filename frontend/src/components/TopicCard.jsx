import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Pin, PinOff } from 'lucide-react'
import { api } from '../api'
import { Bar, Icon, ProgressRing } from './ui'

// Pinned topics first (oldest pin first), then the rest in their normal course order.
export function sortTopics(list) {
  const time = (t) => (t.pinned_at ? new Date(t.pinned_at).getTime() : 0)
  return [...list].sort((a, b) => (Number(b.pinned) - Number(a.pinned)) || (a.pinned ? time(a) - time(b) : a.order - b.order))
}

// Every whitespace-separated term must appear somewhere in the topic's searchable text.
export function matchesTopic(topic, query) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  const hay = topic.search_text || `${topic.title} ${topic.tagline} ${topic.tags.join(' ')}`.toLowerCase()
  return terms.every((term) => hay.includes(term))
}

// Optimistic pin/unpin with roll-back; returns [togglePin, pinError].
export function useTopicPins(setTopics) {
  const [pinError, setPinError] = useState('')
  const togglePin = async (e, topic) => {
    e.preventDefault()
    e.stopPropagation()
    const pinned = !topic.pinned
    const update = (list, value, at) => sortTopics(list.map((t) => (t.slug === topic.slug ? { ...t, pinned: value, pinned_at: at } : t)))
    setPinError('')
    setTopics((list) => update(list, pinned, pinned ? new Date().toISOString() : null))
    try {
      await api.setTopicPin(topic.slug, pinned)
    } catch (err) {
      setTopics((list) => update(list, topic.pinned, topic.pinned_at))   // roll back
      setPinError(`Couldn't ${pinned ? 'pin' : 'unpin'} ${topic.title}: ${err.message}`)
    }
  }
  return [togglePin, pinError]
}

export default function TopicCard({ topic: t, onTogglePin, compact = false }) {
  return (
    <Link to={`/learn/${t.slug}`} className={`topic-card card ${t.pinned ? 'is-pinned' : ''} ${compact ? 'compact' : ''}`} style={{ '--g1': t.gradient[0], '--g2': t.gradient[1] }}>
      <div className="topic-glow" />
      <div className="topic-top">
        <div className="topic-icon"><Icon name={t.icon} size={compact ? 24 : 28} /></div>
        <div className="topic-top-right">
          <button
            type="button"
            className={`pin-btn ${t.pinned ? 'on' : ''}`}
            onClick={(e) => onTogglePin(e, t)}
            aria-pressed={t.pinned}
            aria-label={t.pinned ? `Unpin ${t.title}` : `Pin ${t.title}`}
            title={t.pinned ? 'Unpin' : 'Pin to top'}
          >
            {t.pinned ? <PinOff size={16} /> : <Pin size={16} />}
          </button>
          <ProgressRing percent={t.percent} size={compact ? 58 : 70} stroke={compact ? 6 : 7} color={t.gradient[0]} />
        </div>
      </div>
      {t.pinned && <span className="pinned-badge"><Pin size={12} /> Pinned</span>}
      <h3>{t.title}</h3>
      <p className="muted">{t.tagline}</p>
      <div className="tag-row">{(compact ? t.tags.slice(0, 5) : t.tags).map((tag) => <span key={tag} className="tag">{tag}</span>)}</div>
      <div className="topic-meta">
        <span>{t.modules_total} modules</span><span>·</span><span>{t.sections_total} sections</span><span>·</span><span>{t.level}</span>
      </div>
      <Bar percent={t.percent} color={`linear-gradient(90deg, ${t.gradient[0]}, ${t.gradient[1]})`} />
      <div className="topic-cta">
        <span>{t.completed ? '🏆 Track completed!' : t.percent > 0 ? 'Continue learning' : 'Start learning'}</span>
        <ArrowRight size={18} />
      </div>
    </Link>
  )
}
