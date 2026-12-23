import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Award, BookCheck, CheckCircle2, Clock, FlaskConical, Flame, Layers, Lock, Printer, Sparkles, Target, Trophy } from 'lucide-react'
import { api } from '../api'
import { InsightsTabs } from '../components/PageTabs'
import { Bar, Crumbs, ErrorState, Icon, Loader, Page, ProgressRing } from '../components/ui'

const STATUS = { completed: 'Completed', in_progress: 'In progress', not_started: 'Not started' }
const fmtDay = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—')
const fmtMinutes = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim())

function Stat({ icon: I, label, value, sub, tone }) {
  return (
    <div className={`tile card tone-${tone}`}>
      <div className="tile-icon"><I size={20} /></div>
      <div className="tile-value">{value}</div>
      <div className="tile-label">{label}</div>
      {sub && <div className="tile-sub muted small">{sub}</div>}
    </div>
  )
}

export default function SummaryPage() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => { api.summary().then(setData).catch(setError) }, [])

  if (error) return <ErrorState error={error} back="/" />
  if (!data) return <Loader />

  const o = data.overall
  const sectionPct = o.sections_total ? Math.round((100 * o.sections_passed) / o.sections_total) : 0
  const earned = data.achievements.filter((a) => a.achieved).length

  return (
    <Page className="summary-page">
      <Crumbs items={[{ label: 'Dashboard', to: '/' }, { label: 'Insights', to: '/insights' }, { label: 'Progress summary' }]} />
      <header className="insights-head no-print">
        <p className="eyebrow">Your learning analytics</p>
        <h1 className="page-title">Insights</h1>
        <p className="lead">Everything you've finished so far, ready to print or save.</p>
      </header>
      <InsightsTabs />
      <header className="summary-head card">
        <ProgressRing percent={sectionPct} size={118} stroke={10} color="var(--accent)" sub="sections" />
        <div className="grow">
          <p className="eyebrow">Learning summary</p>
          <h2 className="page-title">{data.learner.name}</h2>
          <p className="muted">
            Member since {fmtDay(data.learner.member_since)} · Level {o.level} · {o.xp.toLocaleString()} XP · report generated {fmtDay(data.generated_at)}
          </p>
        </div>
        <button type="button" className="btn btn-ghost no-print" onClick={() => window.print()}><Printer size={16} /> Print / save as PDF</button>
      </header>

      <section className="tiles summary-tiles">
        <Stat icon={Layers} tone="violet" label="Topics" value={`${o.topics_started}/${o.topics_total}`} sub={`${o.topics_completed} completed`} />
        <Stat icon={Award} tone="amber" label="Modules completed" value={`${o.modules_completed}/${o.modules_total}`} />
        <Stat icon={BookCheck} tone="teal" label="Sections mastered" value={`${o.sections_passed}/${o.sections_total}`} />
        <Stat icon={FlaskConical} tone="pink" label="Projects passed" value={o.projects_passed} />
        <Stat icon={Target} tone="violet" label="Quiz questions answered" value={o.questions_answered.toLocaleString()} />
        <Stat icon={Clock} tone="teal" label="Lesson time mastered" value={fmtMinutes(o.learning_minutes)} sub="estimated from passed sections" />
        <Stat icon={Flame} tone="amber" label="Longest streak" value={`${o.longest_streak} d`} />
        <Stat icon={Sparkles} tone="pink" label="Problems solved" value={o.problems_solved} />
      </section>

      <section className="card summary-card">
        <h2 className="section-title">Progress by topic</h2>
        <div className="table-wrap">
          <table className="insights-table summary-table">
            <thead>
              <tr><th scope="col">Topic</th><th scope="col">Status</th><th scope="col">Progress</th><th scope="col">Modules</th><th scope="col">Sections</th><th scope="col">Projects / tests</th><th scope="col">Now on</th><th scope="col">Last active</th></tr>
            </thead>
            <tbody>
              {data.topics.map((t) => (
                <tr key={t.slug}>
                  <td>
                    <Link to={`/learn/${t.slug}`} className="summary-topic" style={{ '--g1': t.gradient[0], '--g2': t.gradient[1] }}>
                      <span className="summary-topic-icon"><Icon name={t.icon} size={16} /></span>{t.title}
                    </Link>
                  </td>
                  <td><span className={`status-pill sp-${t.status === 'not_started' ? 'locked' : t.status}`}>{STATUS[t.status]}</span></td>
                  <td className="summary-progress"><Bar percent={t.percent} color={t.gradient[0]} /><span className="small">{t.percent}%</span></td>
                  <td>{t.modules_completed}/{t.modules_total}</td>
                  <td>{t.sections_passed}/{t.sections_total}</td>
                  <td>{t.projects_passed}{t.tests_passed ? ` + ${t.tests_passed} test${t.tests_passed > 1 ? 's' : ''}` : ''}</td>
                  <td className="muted small">{t.status === 'completed' ? '🏆 done' : t.current_module ? `${t.status === 'not_started' ? 'Starts with ' : ''}M${t.current_module.index}: ${t.current_module.title}` : '—'}</td>
                  <td className="muted small">{fmtDay(t.last_activity)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="insights-grid">
        <section className="card summary-card">
          <h2 className="section-title"><Trophy size={18} /> Completed modules</h2>
          {data.completed_modules.length === 0
            ? <p className="muted">No modules completed yet — pass every section quiz and the project to complete one.</p>
            : (
              <ol className="timeline">
                {data.completed_modules.map((m) => (
                  <li key={`${m.topic.slug}/${m.module.slug}`}>
                    <span className="timeline-dot"><CheckCircle2 size={14} /></span>
                    <div>
                      <Link to={`/learn/${m.topic.slug}/${m.module.slug}`}><strong>{m.module.title}</strong></Link>
                      <div className="muted small">{m.topic.title} · Module {m.module.index} · {m.test_score ? `test ${m.test_score}` : `project ${m.project_score}/100`} · {fmtDay(m.completed_at)}</div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
        </section>

        <section className="card summary-card">
          <div className="row between center-v">
            <h2 className="section-title"><Award size={18} /> Achievements</h2>
            <span className="muted small">{earned}/{data.achievements.length} earned</span>
          </div>
          <div className="achievements">
            {data.achievements.map((a) => (
              <div key={a.id} className={`achievement ${a.achieved ? 'on' : ''}`} title={a.description}>
                <span className="achievement-icon">{a.achieved ? <Icon name={a.icon} size={18} /> : <Lock size={15} />}</span>
                <span className="grow">
                  <strong>{a.title}</strong>
                  <span className="muted small">{a.description}{a.achieved_at ? ` · ${fmtDay(a.achieved_at)}` : ''}</span>
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </Page>
  )
}
