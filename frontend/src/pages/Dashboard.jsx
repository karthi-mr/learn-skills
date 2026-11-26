import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  ArrowRight, Award, BookCheck, Brain, CheckCircle2, ClipboardCheck, Clock, Flame, FlaskConical, Library, Lock,
  PlayCircle, RefreshCw, Sparkles, Target, TrendingDown, XCircle,
} from 'lucide-react'
import { api } from '../api'
import { useAuth } from '../auth'
import CodeBlock from '../components/CodeBlock'
import Markdown from '../components/Markdown'
import { ErrorState, Icon, Loader, Page, ProgressRing } from '../components/ui'

const GOAL_KEY = 'skillforge.dailyGoal'
const GOALS = [1, 2, 3, 5]

function readGoal() {
  try { const g = Number(localStorage.getItem(GOAL_KEY)); return GOALS.includes(g) ? g : 2 } catch { return 2 }
}
function saveGoal(g) {
  try { localStorage.setItem(GOAL_KEY, String(g)) } catch { /* private mode etc. — the goal just isn't remembered */ }
}

function timeAgo(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

function stepLink(s) {
  const m = `/learn/${s.topic.slug}/${s.module.slug}`
  if (s.kind === 'test') return `${m}/test`
  if (s.kind === 'project' || s.kind === 'deferred_project') return `${m}/project`
  if (s.kind === 'quiz') return `${m}/${s.section.slug}/quiz`
  return `${m}/${s.section.slug}`
}
const STEP_TEXT = {
  lesson: ['Next lesson', PlayCircle],
  quiz: ['Retry the quiz', RefreshCw],
  project: ['Build the module project', FlaskConical],
  test: ['Take the module test', ClipboardCheck],
  deferred_project: ['Project saved for later', Clock],
}

function DailyReview() {
  const [n, setN] = useState(0)
  const [q, setQ] = useState(null)
  const [state, setState] = useState('loading')   // loading | ready | none | error
  const [choice, setChoice] = useState(null)
  const [result, setResult] = useState(null)
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    setState('loading'); setChoice(null); setResult(null)
    api.dailyReview(n).then((r) => { setQ(r); setState('ready') })
      .catch((e) => setState(e.status === 404 ? 'none' : 'error'))
  }, [n])

  const check = async (i) => {
    if (result || checking) return
    setChoice(i); setChecking(true)
    try { setResult(await api.answerReview({ ...q.ref, choice: i })) } catch { setChoice(null) } finally { setChecking(false) }
  }

  return (
    <section className="card dash-card daily-review" style={q ? { '--g1': q.topic.gradient[0] } : undefined}>
      <div className="dash-card-head">
        <h2 className="section-title"><Brain size={18} /> Daily review</h2>
        {state === 'ready' && <span className="muted small">{q.source === 'passed' ? 'from a section you passed' : 'a taste of a first lesson'}</span>}
      </div>
      {state === 'loading' && <p className="muted">Picking today's question…</p>}
      {state === 'none' && <p className="muted">No review questions yet — pass your first quiz and they'll start appearing here.</p>}
      {state === 'error' && <p className="muted">Couldn't load today's question. Try again later.</p>}
      {state === 'ready' && (
        <>
          <div className="eyebrow">{q.topic.title} · {q.section.title}</div>
          <Markdown className="q-text">{q.q}</Markdown>
          {q.code && <CodeBlock code={q.code} lang={q.code_lang || 'python'} compact />}
          <div className="review-opts">
            {q.options.map((o, i) => {
              const cls = result ? (i === result.answer ? 'right' : i === choice ? 'wrong' : '') : ''
              return (
                <button key={i} type="button" className={`review-opt review-btn ${cls}`} onClick={() => check(i)} disabled={!!result || checking}>
                  <span className="opt-letter">{String.fromCharCode(65 + i)}</span><Markdown className="inline-md">{o}</Markdown>
                  {result && i === result.answer && <span className="tagline">correct</span>}
                  {result && i === choice && i !== result.answer && <span className="tagline">your answer</span>}
                </button>
              )
            })}
          </div>
          {result && (
            <div className={`review-verdict ${result.correct ? 'ok' : 'bad'}`}>
              {result.correct ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
              <span className="grow">
                <strong>{result.correct ? 'Nice — still remembered!' : 'Not quite.'}</strong>{' '}
                {result.explain && <Markdown className="inline-md">{result.explain}</Markdown>}
              </span>
            </div>
          )}
          <div className="row gap-sm wrap daily-actions">
            {result && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setN((x) => x + 1)}><RefreshCw size={14} /> Another question</button>}
            <Link className="btn btn-ghost btn-sm" to={`/learn/${q.ref.topic}/${q.ref.module}/${q.ref.section}`}>Open the lesson <ArrowRight size={14} /></Link>
          </div>
        </>
      )}
    </section>
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [goal, setGoal] = useState(readGoal)

  useEffect(() => {
    api.dashboard().then(setData).catch(setError)     // one request: stats + insights + summary
  }, [])

  if (error) return <ErrorState error={error} />
  if (!data) return <Loader />

  const { stats, insights, summary } = data
  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const streak = insights.totals.current_streak
  const tiles = [
    { icon: Sparkles, label: 'Total XP', value: stats.xp.toLocaleString(), tone: 'violet' },
    { icon: BookCheck, label: 'Sections mastered', value: stats.sections_completed, tone: 'teal' },
    { icon: Award, label: 'Modules completed', value: stats.modules_completed, tone: 'amber' },
    { icon: Flame, label: 'Day streak', value: streak, tone: 'pink' },
  ]

  const week = insights.heatmap.slice(-7)
  const today = week[week.length - 1]
  const doneToday = today?.total || 0
  const goalPct = Math.min(100, Math.round((100 * doneToday) / goal))

  const steps = insights.next_steps.filter((s) => s.kind !== 'deferred_project').slice(0, 3)
  const deferred = insights.next_steps.filter((s) => s.kind === 'deferred_project')
  const weak = insights.weak_spots.filter((w) => !w.passed || w.attempts >= 3).slice(0, 3)

  const earned = summary.achievements.filter((a) => a.achieved)
  const recentEarned = [...earned].sort((a, b) => (b.achieved_at || '').localeCompare(a.achieved_at || '')).slice(0, 2)
  const nextUp = summary.achievements.filter((a) => !a.achieved).slice(0, 3)

  const changeGoal = (g) => { setGoal(g); saveGoal(g) }

  return (
    <Page>
      <section className="hero-row">
        <div>
          <p className="eyebrow">{greet},</p>
          <h1 className="page-title">{user.name} <span className="wave">👋</span></h1>
          <p className="muted lead">
            {doneToday >= goal ? `Daily goal reached — ${doneToday} activit${doneToday === 1 ? 'y' : 'ies'} today. 🎉`
              : streak > 0 ? `You're on a ${streak}-day streak — keep it going today!`
                : 'Ready to level up? Every quiz you pass earns XP.'}
          </p>
        </div>
        <div className="level-card card">
          <ProgressRing percent={stats.level_progress} size={84} stroke={8} label={`Lv ${stats.level}`} color="#7c5cff" />
          <div>
            <div className="muted small">Level progress</div>
            <div className="level-num">{stats.level_progress}%</div>
            <div className="muted small">{500 - (stats.xp % 500)} XP to level {stats.level + 1}</div>
          </div>
        </div>
      </section>

      <section className="tiles">
        {tiles.map((t, i) => (
          <motion.div key={t.label} className={`tile card tone-${t.tone}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }}>
            <div className="tile-icon"><t.icon size={20} /></div>
            <div className="tile-value">{t.value}</div>
            <div className="tile-label">{t.label}</div>
          </motion.div>
        ))}
      </section>

      <div className="dash-grid">
        <div className="dash-col">
          <section className="card dash-card">
            <div className="dash-card-head">
              <h2 className="section-title"><PlayCircle size={18} /> Continue where you left off</h2>
              <Link className="muted small" to="/insights">All insights →</Link>
            </div>
            {steps.length === 0 ? (
              <div className="dash-empty">
                <p className="muted">{summary.overall.topics_started ? 'Nothing in progress right now.' : "You haven't started a track yet."} Pick a topic to begin.</p>
                <Link className="btn btn-primary" to="/topics"><Library size={16} /> Browse topics</Link>
              </div>
            ) : (
              <div className="continue-list">
                {steps.map((s, i) => {
                  const [label, StepIcon] = STEP_TEXT[s.kind] || STEP_TEXT.lesson
                  return (
                    <motion.div key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.06 }}>
                      <Link to={stepLink(s)} className={`continue-row ${i === 0 ? 'primary' : ''}`}>
                        <span className="continue-icon"><StepIcon size={18} /></span>
                        <span className="grow">
                          <span className="eyebrow">{s.topic.title} · {s.percent}% done</span>
                          <strong>{s.section ? s.section.title : `Module ${s.module.index}: ${s.module.title}`}</strong>
                          <span className="muted small">{label} · Module {s.module.index}: {s.module.title}</span>
                        </span>
                        <ArrowRight size={18} />
                      </Link>
                    </motion.div>
                  )
                })}
              </div>
            )}
            {deferred.length > 0 && (
              <div className="skip-box deferred small">
                <Clock size={16} />
                <span>{deferred.length} project{deferred.length > 1 ? 's' : ''} saved for later:{' '}
                  {deferred.map((d, i) => <span key={i}>{i > 0 && ', '}<Link to={stepLink(d)}>{d.topic.title} M{d.module.index}</Link></span>)}
                </span>
              </div>
            )}
          </section>

          <DailyReview />

          {weak.length > 0 && (
            <section className="card dash-card">
              <div className="dash-card-head">
                <h2 className="section-title"><TrendingDown size={18} /> Worth another look</h2>
                <span className="muted small">sections you found hardest</span>
              </div>
              {weak.map((w) => {
                const url = `/learn/${w.topic.slug}/${w.module.slug}/${w.section.slug}`
                return (
                  <div key={url} className="weak-row">
                    <div className="grow">
                      <div className="weak-title">{w.section.title}</div>
                      <div className="muted small">{w.topic.title} · best {w.best_score}/{w.total} · {w.attempts} attempt{w.attempts === 1 ? '' : 's'}</div>
                    </div>
                    <Link className="btn btn-ghost btn-sm" to={url}>Review</Link>
                    <Link className="btn btn-primary btn-sm" to={`${url}/quiz`}>Retake</Link>
                  </div>
                )
              })}
            </section>
          )}
        </div>

        <div className="dash-col">
          <section className="card dash-card">
            <div className="dash-card-head">
              <h2 className="section-title"><Target size={18} /> Today</h2>
              <span className="muted small"><Flame size={13} /> {streak}-day streak · best {summary.overall.longest_streak}</span>
            </div>
            <div className="goal-row">
              <ProgressRing percent={goalPct} size={92} stroke={9} color={goalPct >= 100 ? 'var(--ok)' : '#ff6fa3'} label={`${doneToday}/${goal}`} sub="today" />
              <div className="grow">
                <strong>{doneToday >= goal ? 'Goal reached! 🎉' : `${goal - doneToday} more to hit your goal`}</strong>
                <div className="muted small">Quizzes, tests, projects and problems all count.</div>
                <div className="goal-picker" role="group" aria-label="Daily goal">
                  <span className="muted small">Daily goal:</span>
                  {GOALS.map((g) => (
                    <button key={g} type="button" className={`chip-btn ${g === goal ? 'on' : ''}`} onClick={() => changeGoal(g)} aria-pressed={g === goal}>{g}</button>
                  ))}
                </div>
              </div>
            </div>
            <div className="week-strip" aria-label="Activity over the last 7 days">
              {week.map((d) => {
                const day = new Date(`${d.date}T12:00:00`)
                return (
                  <div key={d.date} className={`week-day ${d.total ? 'on' : ''} ${d === today ? 'today' : ''}`} title={`${d.date}: ${d.total} activit${d.total === 1 ? 'y' : 'ies'}`}>
                    <span className="week-dot">{d.total || ''}</span>
                    <span className="muted small">{day.toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
                  </div>
                )
              })}
            </div>
          </section>

          <section className="card dash-card">
            <div className="dash-card-head">
              <h2 className="section-title"><Award size={18} /> Achievements</h2>
              <Link className="muted small" to="/summary">{earned.length}/{summary.achievements.length} earned →</Link>
            </div>
            <div className="achievements one-col">
              {recentEarned.map((a) => (
                <div key={a.id} className="achievement on" title={a.description}>
                  <span className="achievement-icon"><Icon name={a.icon} size={18} /></span>
                  <span className="grow"><strong>{a.title}</strong><span className="muted small">{a.description}</span></span>
                </div>
              ))}
              {nextUp.map((a) => (
                <div key={a.id} className="achievement" title={a.description}>
                  <span className="achievement-icon"><Lock size={15} /></span>
                  <span className="grow"><strong>Next: {a.title}</strong><span className="muted small">{a.description}</span></span>
                </div>
              ))}
            </div>
          </section>

          <section className="card dash-card">
            <div className="dash-card-head">
              <h2 className="section-title"><Clock size={18} /> Recent activity</h2>
            </div>
            <div className="activity">
              {stats.activity.length === 0 && <p className="muted center pad">No activity yet — your first quiz is waiting! 🎯</p>}
              {stats.activity.slice(0, 6).map((a, i) => (
                <div key={i} className="activity-row">
                  <div className={`activity-icon ${a.passed ? 'ok' : 'bad'}`}>
                    {a.kind === 'project' ? <FlaskConical size={16} /> : a.passed ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
                  </div>
                  <div className="grow">
                    <div className="activity-label">{a.label}</div>
                    <div className="muted small">{timeAgo(a.at)}</div>
                  </div>
                  <div className={`score-pill ${a.passed ? 'ok' : 'bad'}`}>{a.score}</div>
                </div>
              ))}
            </div>
          </section>

          <Link to="/topics" className="card dash-card browse-card">
            <Library size={22} />
            <span className="grow"><strong>Browse all topics</strong><span className="muted small">{summary.overall.topics_total} learning tracks · pin your favourites</span></span>
            <ArrowRight size={18} />
          </Link>
        </div>
      </div>
    </Page>
  )
}
