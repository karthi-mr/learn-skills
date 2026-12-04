// Admin → Insights: for one course, where learners drop off (enrolled → modules → final exam → certificate) and how
// every quiz question does (% answered right, hardest first) — to find lessons that lose people and questions that
// are too hard, too easy or simply wrong. Data: backend/app/course_insights.py.
import { useEffect, useMemo, useState } from 'react'
import { BarChart3, HelpCircle, TrendingDown } from 'lucide-react'
import { api } from '../api'
import { Loader } from './ui'

const SHOW = 50
const pctOf = (n, d) => (d ? Math.round((100 * n) / d) : 0)

export default function AdminInsights() {
  const [courses, setCourses] = useState(null)
  const [slug, setSlug] = useState('')
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')        // all | hard | easy
  const [minAnswers, setMinAnswers] = useState(1)
  const [shown, setShown] = useState(SHOW)

  useEffect(() => {
    api.adminInsightCourses().then((c) => { setCourses(c); setSlug((s) => s || c[0]?.slug || '') }).catch((e) => setError(e.message))
  }, [])
  useEffect(() => {
    if (!slug) return undefined
    let alive = true
    setData(null); setShown(SHOW)
    api.adminInsight(slug).then((d) => alive && setData(d)).catch((e) => alive && setError(e.message))
    return () => { alive = false }
  }, [slug])

  const questions = useMemo(() => {
    const qs = (data?.questions || []).filter((q) => q.answered >= minAnswers)
    return filter === 'hard' ? qs.filter((q) => q.percent < 50) : filter === 'easy' ? qs.filter((q) => q.percent >= 95).reverse() : qs
  }, [data, filter, minAnswers])

  if (error) return <div className="form-error">{error}</div>
  if (!courses) return <Loader variant="inline" />

  const steps = data?.funnel.steps || []
  const top = steps[0]?.count || 0
  // the biggest drop between two steps (where most learners stop)
  let worst = null
  for (let i = 1; i < steps.length; i++) {
    const lost = steps[i - 1].count - steps[i].count
    if (lost > 0 && (!worst || lost > worst.lost)) worst = { i, lost }
  }

  return (
    <>
      <section className="card insights-card">
        <div className="row between center-v wrap admin-users-head">
          <h2 className="section-title"><TrendingDown size={18} /> Where learners drop off</h2>
          <div className="row center-v admin-filters">
            <select value={slug} onChange={(e) => setSlug(e.target.value)} aria-label="Course">
              {courses.map((c) => <option key={c.slug} value={c.slug}>{c.title}{c.built_here ? ' (built here)' : ''}</option>)}
            </select>
          </div>
        </div>
        <p className="muted small cb-lead">Everyone enrolled in the course, and how many of them reached each step — counted with the same rules learners see on their own course page.</p>
        {!data ? <Loader variant="inline" /> : top === 0 ? <p className="muted">Nobody has enrolled in {data.title} yet.</p> : (
          <>
            {worst && (
              <p className="ins-callout small"><TrendingDown size={14} /> The biggest drop is between <strong>{steps[worst.i - 1].label}</strong> and <strong>{steps[worst.i].label}</strong>{steps[worst.i].detail ? ` (“${steps[worst.i].detail}”)` : ''}: {worst.lost} learner{worst.lost === 1 ? '' : 's'} ({pctOf(worst.lost, steps[worst.i - 1].count)}%) stop there.</p>
            )}
            <ol className="ins-funnel">
              {steps.map((st, i) => {
                const p = pctOf(st.count, top)
                return (
                  <li key={i} className={worst?.i === i ? 'worst' : ''}>
                    <div className="ins-label"><strong>{st.label}</strong>{st.detail && <span className="muted small"> · {st.detail}</span>}</div>
                    <div className="ins-bar" aria-hidden><span style={{ width: `${Math.max(p, st.count ? 1.5 : 0)}%` }} /></div>
                    <div className="ins-num"><strong>{st.count}</strong> <span className="muted small">{p}%</span></div>
                  </li>
                )
              })}
            </ol>
            {data.funnel.capped && <p className="muted small">Counted over the newest {data.funnel.learners.toLocaleString()} enrollments.</p>}
          </>
        )}
      </section>

      <section className="card insights-card">
        <div className="row between center-v wrap admin-users-head">
          <h2 className="section-title"><HelpCircle size={18} /> Quiz questions {data && <span className="muted small">· {questions.length} answered at least {minAnswers === 1 ? 'once' : `${minAnswers} times`}</span>}</h2>
          <div className="row center-v admin-filters">
            <select value={filter} onChange={(e) => { setFilter(e.target.value); setShown(SHOW) }} aria-label="Which questions">
              <option value="all">All — hardest first</option>
              <option value="hard">Under 50% right</option>
              <option value="easy">95% or more right</option>
            </select>
            <select value={minAnswers} onChange={(e) => { setMinAnswers(Number(e.target.value)); setShown(SHOW) }} aria-label="Minimum answers">
              {[1, 3, 5, 10, 25].map((n) => <option key={n} value={n}>{n === 1 ? 'Any number of answers' : `${n}+ answers`}</option>)}
            </select>
          </div>
        </div>
        <p className="muted small cb-lead">Lesson quizzes, module tests and the final exam. A question most people miss may be too hard, unclear or have the wrong answer marked; one everybody gets right may be too easy.</p>
        {!data ? <Loader variant="inline" /> : questions.length ? (
          <>
            <div className="admin-table-wrap">
              <table className="insights-table ins-questions">
                <thead><tr><th>Where</th><th>Question</th><th>Right answer</th><th className="num">Answered</th><th>Right</th></tr></thead>
                <tbody>{questions.slice(0, shown).map((q, i) => (
                  <tr key={i}>
                    <td className="small"><strong>Module {q.module_index}</strong><div className="muted">{q.where} · Q{q.number}</div></td>
                    <td className="ins-q">{q.q}</td>
                    <td className="small">{q.answer}</td>
                    <td className="num">{q.answered}</td>
                    <td className="ins-pct">
                      <div className={`ins-pct-bar ${q.percent < 50 ? 'bad' : q.percent >= 95 ? 'easy' : 'ok'}`}><span style={{ width: `${q.percent}%` }} /></div>
                      <strong>{q.percent}%</strong>
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            {questions.length > shown && <button type="button" className="btn btn-ghost btn-sm ins-more" onClick={() => setShown(shown + SHOW)}>Show {Math.min(SHOW, questions.length - shown)} more</button>}
          </>
        ) : <p className="muted"><BarChart3 size={14} /> No answers {filter !== 'all' || minAnswers > 1 ? 'match these filters' : 'in this course'} yet.</p>}
      </section>
    </>
  )
}
