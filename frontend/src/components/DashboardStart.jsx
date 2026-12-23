// Top of the Dashboard: a three-step welcome for new learners (goal → topic → first lesson), and for everyone else
// a big "Continue" card for the next thing to do.
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ArrowRight, BookOpen, CheckCircle2, Clock, History, Library, Loader2, PlayCircle, X } from 'lucide-react'
import { ago, readResume } from '../lib/resume'
import { PATHS, choosePath, pathProgress } from '../lib/paths'
import { api } from '../api'
import { useEnroll } from './useEnroll'
import { Icon } from './ui'

const DISMISSED = 'skillforge.welcome.dismissed'
const GOALS = [[1, 'Light', 'one lesson or quiz a day'], [2, 'Steady', 'two a day'], [3, 'Serious', 'three a day'], [5, 'Intense', 'five a day']]

export function shouldWelcome(summary) {
  let dismissed = false
  try { dismissed = localStorage.getItem(DISMISSED) === '1' } catch { /* ignore */ }
  return !dismissed && !summary.overall.topics_started
}

export function Welcome({ goal, onGoal, onDone }) {
  const navigate = useNavigate()
  const [step, setStep] = useState(1)
  const [topics, setTopics] = useState(null)
  const [pick, setPick] = useState(null)
  const [byGoal, setByGoal] = useState(true)          // step 2: choose a learning path (its first topic), or any topic
  const [path, setPath] = useState(null)
  useEffect(() => { if (step === 2 && !topics) api.topics().then(setTopics).catch(() => setTopics([])) }, [step, topics])
  const dismiss = () => { try { localStorage.setItem(DISMISSED, '1') } catch { /* ignore */ } onDone() }
  const { enroll, busy: starting, error, dialog } = useEnroll(pick?.slug, async () => {
    if (byGoal && path) choosePath(path)
    try {
      const t = await api.topic(pick.slug)
      const m = t.modules?.[0]
      const s = m?.sections?.[0]
      try { localStorage.setItem(DISMISSED, '1') } catch { /* ignore */ }
      navigate(s ? `/learn/${pick.slug}/${m.slug}/${s.slug}` : `/learn/${pick.slug}`)
    } catch { navigate(`/learn/${pick.slug}`) }
  })
  return (
    <section className="card welcome" aria-labelledby="welcome-title">
      <button type="button" className="icon-btn welcome-close" onClick={dismiss} aria-label="Skip the welcome" title="Skip"><X size={16} /></button>
      <p className="eyebrow">Welcome to SkillForge</p>
      <h2 id="welcome-title" className="welcome-title">Let's get you started in three steps</h2>
      <ol className="welcome-steps" aria-label="Steps">
        {['Pick a daily goal', 'Choose a topic', 'Try your first lesson'].map((label, i) => (
          <li key={label} className={step === i + 1 ? 'on' : step > i + 1 ? 'done' : ''} aria-current={step === i + 1 ? 'step' : undefined}>
            <span className="ws-num">{step > i + 1 ? <CheckCircle2 size={16} /> : i + 1}</span>{label}
          </li>
        ))}
      </ol>

      {step === 1 && (
        <div className="welcome-body">
          <p className="muted">How much do you want to do each day? A lesson read or a quiz passed counts as one. You can change it any time.</p>
          <div className="welcome-goals" role="radiogroup" aria-label="Daily goal">
            {GOALS.map(([n, name, hint]) => (
              <button key={n} type="button" role="radio" aria-checked={goal === n} className={`wg ${goal === n ? 'on' : ''}`} onClick={() => onGoal(n)}>
                <strong>{name}</strong><span className="muted small">{hint}</span>
              </button>
            ))}
          </div>
          <div className="welcome-actions"><button type="button" className="btn btn-primary" onClick={() => setStep(2)}>Next <ArrowRight size={16} /></button></div>
        </div>
      )}

      {step === 2 && (
        <div className="welcome-body">
          <p className="muted">Pick a goal and we'll suggest the order — or choose any topic. You can take as many as you like later.</p>
          <div className="seg welcome-mode" role="group" aria-label="Choose by">
            <button type="button" className={byGoal ? 'on' : ''} aria-pressed={byGoal} onClick={() => setByGoal(true)}>By goal</button>
            <button type="button" className={!byGoal ? 'on' : ''} aria-pressed={!byGoal} onClick={() => setByGoal(false)}>All topics</button>
          </div>
          {!topics ? <p className="muted small"><Loader2 size={14} className="spin" /> Loading topics…</p> : byGoal ? (
            <div className="welcome-paths" role="radiogroup" aria-label="Goal">
              {PATHS.map((p) => {
                const steps = pathProgress(p, topics).steps
                const first = steps[0]?.topic
                return (
                  <button key={p.id} type="button" role="radio" aria-checked={path === p.id} className={`wp-path ${path === p.id ? 'on' : ''}`}
                    onClick={() => { setPath(p.id); setPick(first) }} disabled={!first}>
                    <strong>{p.title}</strong>
                    <span className="muted small">{steps.map((st) => st.topic.title).join(' → ')}</span>
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="welcome-topics" role="radiogroup" aria-label="Topic">
              {topics.map((t) => (
                <button key={t.slug} type="button" role="radio" aria-checked={pick?.slug === t.slug} className={`wt ${pick?.slug === t.slug ? 'on' : ''}`}
                  onClick={() => { setPick(t); setPath(null) }} style={{ '--g1': t.gradient?.[0], '--g2': t.gradient?.[1] }}>
                  <span className="wt-icon"><Icon name={t.icon} size={18} /></span>
                  <span className="grow"><strong>{t.title}</strong><span className="muted small">{t.level}</span></span>
                </button>
              ))}
            </div>
          )}
          <div className="welcome-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setStep(1)}>Back</button>
            <button type="button" className="btn btn-primary" onClick={() => setStep(3)} disabled={!pick}>Next <ArrowRight size={16} /></button>
          </div>
        </div>
      )}

      {step === 3 && pick && (
        <div className="welcome-body">
          <p>You picked <strong>{pick.title}</strong>. Each lesson takes about 10–20 minutes and ends with a short quiz — get 70% or more to unlock the next one.</p>
          <div className="welcome-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setStep(2)}>Back</button>
            <button type="button" className="btn btn-primary btn-lg" onClick={enroll} disabled={starting}>
              {starting ? <Loader2 size={18} className="spin" /> : <PlayCircle size={18} />} Start the first lesson
            </button>
          </div>
          {error && <div className="form-error">{error}</div>}
          {dialog}
        </div>
      )}
    </section>
  )
}

const KIND = { lesson: 'Next lesson', quiz: 'Retry the quiz', project: 'Module project', test: 'Module test' }

export function ContinueCard({ step, link }) {
  if (!step) return null
  const title = step.section ? step.section.title : `Module ${step.module.index}: ${step.module.title}`
  return (
    <Link to={link} className="card continue-hero">
      <span className="ch-icon"><PlayCircle size={30} /></span>
      <span className="grow">
        <span className="eyebrow">Continue · {step.topic.title}</span>
        <strong className="ch-title">{title}</strong>
        <span className="ch-meta muted small">
          {KIND[step.kind] || 'Next step'} · Module {step.module.index}: {step.module.title}
          {step.section?.minutes ? <> · <Clock size={12} /> ~{step.section.minutes} min</> : null}
        </span>
        <span className="ch-bar" aria-label={`${step.percent}% of ${step.topic.title} done`}><span style={{ width: `${step.percent}%` }} /></span>
      </span>
      <span className="btn btn-primary ch-go">Continue <ArrowRight size={16} /></span>
    </Link>
  )
}

/** A new learner who closed the welcome: one clear way to begin. */
export function StartCard() {
  return (
    <Link to="/topics" className="card continue-hero">
      <span className="ch-icon"><Library size={28} /></span>
      <span className="grow">
        <span className="eyebrow">Start here</span>
        <strong className="ch-title">Choose your first course</strong>
        <span className="ch-meta muted small">Open a course, press Enroll, and take the first lesson.</span>
      </span>
      <span className="btn btn-primary ch-go">Browse courses <ArrowRight size={16} /></span>
    </Link>
  )
}

/** "Pick up where you stopped": the last lesson you had open (lib/resume.js). */
export function ResumeStrip() {
  const { lesson } = readResume()
  if (!lesson) return null
  return (
    <section className="resume-strip" aria-label="Pick up where you stopped">
      <span className="muted small resume-label"><History size={14} /> Pick up where you stopped</span>
      <Link to={lesson.path} className="resume-item card" title="Opens at the spot you left">
        <BookOpen size={16} />
        <span className="grow"><strong>{lesson.title}</strong><span className="muted small">{lesson.topicTitle} · {lesson.moduleTitle} · {ago(lesson.at)}</span></span>
        <ArrowRight size={15} />
      </Link>
    </section>
  )
}
