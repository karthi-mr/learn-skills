// Topics page → "Learning paths": suggested orders through the topics, with where you are on each (✓ done, the next
// topic highlighted). The path you chose (getting-started card, or "Follow this path" here) comes first.
import { useState } from 'react'
import { Link } from 'react-router'
import { ArrowRight, Check, Route } from 'lucide-react'
import { PATHS, choosePath, chosenPath, pathProgress } from '../lib/paths'

export default function LearningPaths({ topics }) {
  const [mine, setMine] = useState(chosenPath)
  const paths = PATHS.map((p) => pathProgress(p, topics)).filter((p) => p.total >= 2)
  const ordered = [...paths.filter((p) => p.id === mine), ...paths.filter((p) => p.id !== mine)]
  if (!ordered.length) return null
  return (
    <section className="paths" aria-label="Learning paths">
      <div className="paths-head">
        <h2 className="section-title"><Route size={18} /> Learning paths</h2>
        <span className="muted small">a suggested order for a goal — any topic can still be taken on its own</span>
      </div>
      <div className="paths-list">
        {ordered.map((p) => (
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
          </div>
        ))}
      </div>
    </section>
  )
}
