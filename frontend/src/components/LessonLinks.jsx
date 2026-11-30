// End of a lesson: "Keep exploring" — related lessons (worked out from what the lessons talk about, app/related.py)
// and the topic's further reading (official documentation, from topic.yaml).
import { Link } from 'react-router'
import { ArrowRight, BookOpen, ExternalLink, Library } from 'lucide-react'

export default function LessonLinks({ related = [], reading = [], topic }) {
  if (!related.length && !reading.length) return null
  return (
    <section className="lesson-links" aria-label="Keep exploring">
      <h2 className="lesson-links-title">{related.length ? 'Keep exploring' : 'Further reading'}</h2>
      <div className="lesson-links-grid">
        {related.length > 0 && (
          <div className="lesson-links-col">
            <h3><BookOpen size={15} /> Related lessons</h3>
            <ul className="related-list">
              {related.map((r) => (
                <li key={`${r.topic}/${r.module}/${r.section}`}>
                  <Link to={`/learn/${r.topic}/${r.module}/${r.section}`} className="related-item">
                    <span className="grow">
                      <strong>{r.title}</strong>
                      <span className="muted small">{r.topic !== topic ? `${r.topic_title} · ` : ''}{r.module_title}</span>
                    </span>
                    <ArrowRight size={15} />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        {reading.length > 0 && (
          <div className="lesson-links-col">
            {related.length > 0 && <h3><Library size={15} /> Further reading</h3>}
            <ul className="reading-list">
              {reading.map((r) => (
                <li key={r.url}>
                  <a href={r.url} target="_blank" rel="noopener noreferrer" className="reading-item">
                    <span className="grow">{r.title}<span className="muted small reading-host">{hostOf(r.url)}</span></span>
                    <ExternalLink size={14} aria-label="opens in a new tab" />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  )
}

const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' } }
