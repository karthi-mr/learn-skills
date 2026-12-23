import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { motion } from 'framer-motion'
import { AlertTriangle, ArrowRight, BookOpen, CalendarDays, Clock, Crosshair, Flame, FlaskConical, HelpCircle, Lightbulb, Target, TrendingUp } from 'lucide-react'
import { api } from '../api'
import { InsightsTabs } from '../components/PageTabs'
import { Chart } from '../components/widgets/Visuals'
import { Bar, Crumbs, ErrorState, Loader, Page } from '../components/ui'

const DAY_LABELS = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun']
const BLOCKS = [['Night', 0], ['Early', 4], ['Morning', 8], ['Afternoon', 12], ['Evening', 16], ['Late', 20]]
const fmtHour = (h) => `${String(h).padStart(2, '0')}:00`
const fmtDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
const pct = (v) => (v == null ? '—' : `${v}%`)
// A y-axis maximum that divides into 5 whole-number ticks (avoids 3.1, 6.2 … tick labels).
const niceMax = (values) => Math.max(5, Math.ceil((Math.max(0, ...values) * 1.1) / 5) * 5)

function Kpi({ icon: I, label, value, sub, tone }) {
  return (
    <div className={`tile card tone-${tone}`}>
      <div className="tile-icon"><I size={20} /></div>
      <div className="tile-value">{value}</div>
      <div className="tile-label">{label}</div>
      {sub && <div className="tile-sub muted small">{sub}</div>}
    </div>
  )
}

function Heatmap({ days }) {
  const max = Math.max(1, ...days.map((d) => d.total))
  const first = new Date(`${days[0].date}T00:00:00`)
  const pad = (first.getDay() + 6) % 7                      // Monday-first rows
  const cells = [...Array(pad).fill(null), ...days]
  const columns = Math.ceil(cells.length / 7)
  const level = (n) => (n === 0 ? 0 : Math.min(4, Math.ceil((n / max) * 4)))
  // Label a column with its month name only when the month changes from the previous column.
  let previous = null
  const months = Array.from({ length: columns }, (_, c) => {
    const d = cells.slice(c * 7, c * 7 + 7).find(Boolean)
    const label = d ? new Date(`${d.date}T00:00:00`).toLocaleDateString(undefined, { month: 'short' }) : null
    const show = label && label !== previous
    previous = label ?? previous
    return show ? label : ''
  })
  return (
    <div className="heatmap-wrap">
      <div className="heatmap-months" style={{ '--weeks': columns }}>
        <span />
        {months.map((m, i) => <span key={i}>{m}</span>)}
      </div>
      <div className="heatmap" style={{ '--weeks': columns }}>
        <div className="heatmap-days">{DAY_LABELS.map((d, i) => <span key={i}>{d}</span>)}</div>
        {Array.from({ length: columns }, (_, c) => (
          <div key={c} className="heatmap-col">
            {Array.from({ length: 7 }, (_, r) => {
              const d = cells[c * 7 + r]
              if (!d) return <span key={r} className="hm-cell hm-empty" />
              const tip = `${fmtDate(d.date)}: ${d.total ? `${d.quizzes} quiz${d.quizzes === 1 ? '' : 'zes'}, ${d.projects} project${d.projects === 1 ? '' : 's'}, ${d.problems} problem${d.problems === 1 ? '' : 's'}${d.earlier ? ', study in a course you started over' : ''}` : 'no activity'}`
              return <span key={r} className={`hm-cell hm-${level(d.total)}`} title={tip} aria-label={tip} />
            })}
          </div>
        ))}
      </div>
      <div className="heatmap-legend muted small">
        Less {[0, 1, 2, 3, 4].map((l) => <span key={l} className={`hm-cell hm-${l}`} />)} More
      </div>
    </div>
  )
}

function lessonUrl(item) {
  return `/learn/${item.topic.slug}/${item.module.slug}/${item.section.slug}`
}

export default function InsightsPage() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => { api.insights().then(setData).catch(setError) }, [])

  if (error) return <ErrorState error={error} back="/" />
  if (!data) return <Loader />

  const t = data.totals
  const empty = t.quiz_attempts === 0 && t.project_submissions === 0 && t.problems_solved === 0
  const weeksWithScores = data.weekly.filter((w) => w.avg_score != null)
  const blocks = BLOCKS.map(([name, start]) => {
    const hs = data.hours.slice(start, start + 4)
    const acts = hs.reduce((a, h) => a + h.activities, 0)
    const scored = hs.filter((h) => h.avg_score != null)
    const weighted = scored.reduce((a, h) => a + h.avg_score * h.activities, 0)
    const weight = scored.reduce((a, h) => a + h.activities, 0)
    return { name: `${name} ${fmtHour(start).slice(0, 2)}–${fmtHour((start + 4) % 24).slice(0, 2)}`, acts, score: weight ? Math.round(weighted / weight) : 0 }
  })

  return (
    <Page>
      <Crumbs items={[{ label: 'Dashboard', to: '/' }, { label: 'Insights' }]} />
      <header className="insights-head">
        <p className="eyebrow">Your learning analytics</p>
        <h1 className="page-title">Insights</h1>
        <p className="lead">How, when and how well you're learning — and where to focus next.</p>
      </header>
      <InsightsTabs />

      {empty ? (
        <div className="card empty-state">
          <div className="empty-icon"><TrendingUp size={30} /></div>
          <h2>No activity yet</h2>
          <p className="muted">Take a quiz or submit a project and your insights will appear here.</p>
          <Link className="btn btn-primary" to="/">Pick a topic <ArrowRight size={16} /></Link>
        </div>
      ) : (
        <>
          <section className="tiles insights-tiles">
            <Kpi icon={Flame} tone="amber" label="Current streak" value={`${t.current_streak} day${t.current_streak === 1 ? '' : 's'}`} sub={`Longest: ${t.longest_streak} day${t.longest_streak === 1 ? '' : 's'}`} />
            <Kpi icon={Target} tone="violet" label="Quiz accuracy" value={pct(t.quiz_accuracy)} sub={`${t.quiz_attempts} attempts`} />
            <Kpi icon={Crosshair} tone="teal" label="First-try pass rate" value={pct(t.first_try_pass_rate)} sub="sections passed on the first attempt" />
            <Kpi icon={CalendarDays} tone="pink" label="Active days (30 d)" value={t.active_days_30} sub={t.best_hour != null ? `Best scores around ${fmtHour(t.best_hour)}` : 'Keep going to find your best hour'} />
          </section>

          <section className="card insights-card">
            <div className="row between center-v wrap">
              <h2 className="section-title">Activity — last 12 months</h2>
              <span className="muted small">{(() => { const n = data.heatmap.filter((d) => d.total).length; return `${n} active day${n === 1 ? '' : 's'}` })()}</span>
            </div>
            <Heatmap days={data.heatmap} />
          </section>

          <div className="insights-grid">
            <section className="card insights-card">
              <h2 className="section-title"><TrendingUp size={18} /> Weekly activity</h2>
              <Chart source={JSON.stringify({
                type: 'bar', x: data.weekly.map((w, i) => (i % 2 === data.weekly.length % 2 ? '' : fmtDate(w.week))), yLabel: 'count',
                yMax: niceMax(data.weekly.flatMap((w) => [w.quiz_attempts, w.projects])),
                series: [{ name: 'quiz attempts', data: data.weekly.map((w) => w.quiz_attempts) }, { name: 'project submissions', data: data.weekly.map((w) => w.projects) }],
              })} />
            </section>
            <section className="card insights-card">
              <h2 className="section-title"><Target size={18} /> Average quiz score by week</h2>
              {weeksWithScores.length ? (
                <Chart source={JSON.stringify({
                  type: 'line', x: weeksWithScores.map((w) => fmtDate(w.week)), yLabel: '%', yMax: 100,
                  series: [{ name: 'average score %', data: weeksWithScores.map((w) => w.avg_score) }],
                  note: 'Pass mark is 70%. Weeks without quizzes are skipped.',
                })} />
              ) : <p className="muted">No quizzes in the last 12 weeks.</p>}
            </section>
          </div>

          <div className="insights-grid">
            <section className="card insights-card">
              <h2 className="section-title"><Clock size={18} /> When you study</h2>
              <Chart source={JSON.stringify({
                type: 'bar', x: blocks.map((b) => b.name.split(' ')[0]), yLabel: 'activities',
                yMax: niceMax(blocks.map((b) => b.acts)),
                series: [{ name: 'quizzes + projects', data: blocks.map((b) => b.acts) }],
                note: blocks.filter((b) => b.acts).map((b) => `${b.name}: avg ${b.score || '—'}%`).join(' · ') || undefined,
              })} />
            </section>
            <section className="card insights-card">
              <h2 className="section-title"><BookOpen size={18} /> Accuracy by topic</h2>
              {data.per_topic.length === 0 && <p className="muted">No quizzes yet.</p>}
              <div className="topic-acc">
                {data.per_topic.map((r) => (
                  <div key={r.slug} className="topic-acc-row" style={{ '--g1': r.gradient[0] }}>
                    <div className="row between"><strong>{r.title}</strong><span className="muted small">{r.quiz_attempts} attempts · {r.sections_attempted} sections</span></div>
                    <div className="acc-line"><span className="small">Accuracy</span><Bar percent={r.accuracy} color={r.gradient[0]} /><span className="small acc-val">{r.accuracy}%</span></div>
                    <div className="acc-line"><span className="small">First try</span><Bar percent={r.first_try_pass_rate} color={r.gradient[1]} /><span className="small acc-val">{r.first_try_pass_rate}%</span></div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <div className="insights-grid">
            <section className="card insights-card">
              <h2 className="section-title"><AlertTriangle size={18} /> Weak spots</h2>
              {data.weak_spots.length === 0
                ? <p className="muted">Nothing stands out — every section you tried was passed within two attempts. 🎉</p>
                : data.weak_spots.map((w) => (
                  <div key={lessonUrl(w)} className="weak-row">
                    <div className="grow">
                      <div className="weak-title">{w.section.title}</div>
                      <div className="muted small">{w.topic.title} · Module {w.module.index} · best {w.best_score}/{w.total} · {w.attempts} attempt{w.attempts === 1 ? '' : 's'}</div>
                    </div>
                    <span className={`score-pill ${w.passed ? 'ok' : 'bad'}`}>{w.passed ? 'passed' : 'not passed'}</span>
                    <Link className="btn btn-ghost btn-sm" to={lessonUrl(w)}>Review</Link>
                    <Link className="btn btn-primary btn-sm" to={`${lessonUrl(w)}/quiz`}>Retake</Link>
                  </div>
                ))}
            </section>
            <section className="card insights-card">
              <h2 className="section-title"><HelpCircle size={18} /> Most-missed questions</h2>
              {data.most_missed.length === 0
                ? <p className="muted">No repeated mistakes recorded yet.</p>
                : data.most_missed.map((m, i) => (
                  <Link key={i} to={lessonUrl(m)} className="missed-row">
                    <span className="missed-count">{m.wrong}×</span>
                    <span className="grow">
                      <span className="missed-q">{m.question}</span>
                      <span className="muted small">{m.topic.title} · {m.section.title} · missed {m.wrong} of {m.answered}</span>
                    </span>
                  </Link>
                ))}
            </section>
          </div>

          {data.projects.length > 0 && (
            <section className="card insights-card">
              <h2 className="section-title"><FlaskConical size={18} /> Projects</h2>
              <div className="table-wrap">
                <table className="insights-table">
                  <thead><tr><th scope="col">Project</th><th scope="col">Topic</th><th scope="col">Submissions</th><th scope="col">Best</th><th scope="col">Attempts to pass</th></tr></thead>
                  <tbody>
                    {data.projects.map((p) => (
                      <tr key={`${p.topic.slug}/${p.module.slug}`}>
                        <td><Link to={`/learn/${p.topic.slug}/${p.module.slug}/project`}>{p.title}</Link></td>
                        <td className="muted">{p.topic.title} · M{p.module.index}</td>
                        <td>{p.submissions}</td>
                        <td><span className={`score-pill ${p.passed ? 'ok' : 'bad'}`}>{p.best_score}/100</span></td>
                        <td>{p.attempts_to_pass ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {t.avg_attempts_to_pass_project != null && <p className="muted small">On average you pass a project in {t.avg_attempts_to_pass_project} submission{t.avg_attempts_to_pass_project === 1 ? '' : 's'}.</p>}
            </section>
          )}

          {data.next_steps.length > 0 && (
            <section className="insights-card">
              <h2 className="section-title"><Lightbulb size={18} /> Pick up where you left off</h2>
              <div className="next-grid">
                {data.next_steps.map((s, i) => {
                  const to = s.kind === 'test' ? `/learn/${s.topic.slug}/${s.module.slug}/test`
                    : (s.kind === 'project' || s.kind === 'deferred_project') ? `/learn/${s.topic.slug}/${s.module.slug}/project`
                    : s.kind === 'quiz' ? `/learn/${s.topic.slug}/${s.module.slug}/${s.section.slug}/quiz`
                      : `/learn/${s.topic.slug}/${s.module.slug}/${s.section.slug}`
                  return (
                    <motion.div key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                      <Link to={to} className="card next-card">
                        <span className="eyebrow">{s.topic.title} · {s.percent}% done</span>
                        <strong>{s.kind === 'test' ? `Module ${s.module.index} test` : s.kind === 'project' || s.kind === 'deferred_project' ? `Module ${s.module.index} project` : s.section.title}</strong>
                        <span className="muted small">{s.kind === 'test' ? 'All quizzes passed — take the module test' : s.kind === 'deferred_project' ? '⏳ Saved for later — finish it to complete the module' : s.kind === 'project' ? 'All quizzes passed — build the project' : s.kind === 'quiz' ? 'Retry the quiz' : 'Next lesson'} · Module {s.module.index}: {s.module.title}</span>
                        <span className="next-go">Go <ArrowRight size={14} /></span>
                      </Link>
                    </motion.div>
                  )
                })}
              </div>
            </section>
          )}
        </>
      )}
    </Page>
  )
}
