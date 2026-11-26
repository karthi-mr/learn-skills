import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { CheckCircle2, ExternalLink, Lightbulb, Target } from 'lucide-react'
import { api } from '../api'
import { Bar } from './ui'

const LEVELS = ['All', 'Easy', 'Medium', 'Hard']
let cache = null // solved slugs shared between lesson pages in this tab

export default function ProblemList({ problems, color = 'var(--accent)' }) {
  const [solved, setSolved] = useState(() => new Set(cache || []))
  const [filter, setFilter] = useState('All')
  const [openHints, setOpenHints] = useState({})
  const [saving, setSaving] = useState({})

  useEffect(() => {
    api.problemProgress().then((r) => { cache = r.solved; setSolved(new Set(r.solved)) }).catch(() => {})
  }, [])

  const toggle = async (slug) => {
    const done = !solved.has(slug)
    const next = new Set(solved)
    done ? next.add(slug) : next.delete(slug)
    setSolved(next) // optimistic
    cache = [...next]
    setSaving((s) => ({ ...s, [slug]: true }))
    try {
      await api.setProblem(slug, done)
      window.dispatchEvent(new Event('skillforge:progress'))
    } catch {
      const revert = new Set(next)
      done ? revert.delete(slug) : revert.add(slug)
      setSolved(revert)
      cache = [...revert]
    } finally {
      setSaving((s) => ({ ...s, [slug]: false }))
    }
  }

  const shown = useMemo(() => problems.filter((p) => filter === 'All' || p.difficulty === filter), [problems, filter])
  const doneCount = problems.filter((p) => solved.has(p.slug)).length
  const pct = problems.length ? Math.round((doneCount / problems.length) * 100) : 0

  return (
    <section className="problems card" style={{ '--mc': color }}>
      <div className="problems-head">
        <div className="problems-title">
          <Target size={20} />
          <div>
            <h3>Practice problems</h3>
            <p className="muted small">Solve them on LeetCode, then tick them off. Progress is saved to your account.</p>
          </div>
        </div>
        <div className="problems-count"><strong>{doneCount}</strong>/{problems.length} solved</div>
      </div>
      <Bar percent={pct} color={color} />
      <div className="problems-filter">
        {LEVELS.map((l) => (
          <button key={l} className={filter === l ? 'on' : ''} onClick={() => setFilter(l)}>
            {l}{l !== 'All' && <span className="muted"> {problems.filter((p) => p.difficulty === l).length}</span>}
          </button>
        ))}
      </div>
      <ol className="problem-rows">
        {shown.map((p) => {
          const done = solved.has(p.slug)
          return (
            <motion.li key={p.slug} layout className={`problem-row ${done ? 'done' : ''}`}>
              <label className="problem-check" title={done ? 'Mark as not solved' : 'Mark as solved'}>
                <input type="checkbox" checked={done} disabled={saving[p.slug]} onChange={() => toggle(p.slug)} />
                <span className="box">{done && <CheckCircle2 size={18} />}</span>
              </label>
              <div className="grow">
                <a className="problem-link" href={`https://leetcode.com/problems/${p.slug}/`} target="_blank" rel="noreferrer">
                  {p.title} <ExternalLink size={13} />
                </a>
                {p.hint && openHints[p.slug] && <div className="problem-hint">💡 {p.hint}</div>}
              </div>
              {p.hint && (
                <button className="hint-btn" onClick={() => setOpenHints((h) => ({ ...h, [p.slug]: !h[p.slug] }))} title="Show the pattern hint">
                  <Lightbulb size={14} /> {openHints[p.slug] ? 'Hide' : 'Hint'}
                </button>
              )}
              <span className={`diff diff-${p.difficulty.toLowerCase()}`}>{p.difficulty}</span>
            </motion.li>
          )
        })}
      </ol>
    </section>
  )
}
