// Study plans: the pace badge, today's checklist and the dashboard card. The Planner page reuses these.
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { CalendarDays, CheckCircle2, Circle, ClipboardCheck, FlaskConical, GraduationCap, Lock, PlayCircle, Timer } from 'lucide-react'
import { api } from '../api'
import { useFocus } from '../focus'

export const STATUS = {
  on_track: { label: 'On track', color: 'var(--ok-text)' },
  ahead: { label: 'Ahead', color: 'var(--teal-text)' },
  behind: { label: 'Behind', color: 'var(--warn-text)' },
  overdue: { label: 'Overdue', color: 'var(--bad-text)' },
  completed: { label: 'Completed', color: 'var(--accent-text)' },
}
const KIND_ICON = { lesson: PlayCircle, test: ClipboardCheck, project: FlaskConical, exam: GraduationCap }

export const fmtDate = (iso, opts = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString([], opts)
export const fmtMinutes = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`)
export const pomodoros = (minutes, focus) => Math.max(1, Math.ceil(minutes / Math.max(1, focus)))

export function StatusBadge({ plan }) {
  const s = STATUS[plan.status] || STATUS.on_track
  const days = Math.abs(plan.days_diff)
  const extra = (plan.status === 'ahead' || plan.status === 'behind') && days >= 1
    ? ` · ${days >= 1.5 ? Math.round(days) : 1} day${Math.round(days) > 1 ? 's' : ''}` : ''
  return <span className="chip plan-status" style={{ '--chip': s.color }}>{s.label}{extra}</span>
}

export function PaceLine({ plan }) {
  const f = useFocus()
  const focus = f?.settings.focus || 25
  if (plan.status === 'completed') return <p className="muted small">Every step is done. 🎉</p>
  if (plan.status === 'overdue') return <p className="muted small">The target date has passed with {plan.remaining.items} steps left — set a new date.</p>
  return (
    <p className="muted small plan-pace">
      {plan.remaining.items} steps · {fmtMinutes(plan.remaining.minutes)} left · {plan.study_days_left} study day{plan.study_days_left === 1 ? '' : 's'} to {fmtDate(plan.target_date, { day: 'numeric', month: 'short' })}
      {' '}→ <strong>~{fmtMinutes(plan.minutes_per_day)}/day</strong> ({pomodoros(plan.minutes_per_day, focus)} 🍅)
      {plan.heavy && <span className="plan-heavy"> · that's a heavy load; consider a later date</span>}
    </p>
  )
}

// One step of a schedule; lessons can start a focus session straight away.
export function PlanItem({ item, topic, onFocus }) {
  const Icon = item.done ? CheckCircle2 : item.unlocked ? (KIND_ICON[item.kind] || Circle) : Lock
  return (
    <li className={`plan-item ${item.done ? 'done' : ''} ${item.unlocked ? '' : 'locked'}`}>
      <Icon size={15} className="plan-item-icon" />
      <span className="grow">
        {item.unlocked && !item.done ? <Link to={item.path}>{item.title}</Link> : <span>{item.title}</span>}
        {item.module && <small className="muted"> · {item.module}</small>}
      </span>
      <small className="muted">{item.minutes} min</small>
      {onFocus && item.kind === 'lesson' && item.unlocked && !item.done && (
        <button type="button" className="icon-btn plan-focus" title="Open the lesson and start a focus session" aria-label={`Focus on ${item.title}`}
                onClick={() => onFocus(item, topic)}><Timer size={14} /></button>
      )}
    </li>
  )
}

export function useStartFocus() {
  const f = useFocus()
  const navigate = useNavigate()
  return (item, topic) => {
    const [, , t, m, s] = item.path.split('/')
    f?.startWith({ topic: t, module: m, section: s, title: item.title, topicTitle: topic?.title })
    navigate(item.path)
  }
}

export function TodayList({ plan, limit }) {
  const startFocus = useStartFocus()
  const day = plan.today
  if (plan.status === 'completed') return null
  if (!day) {
    const next = plan.schedule[0]
    return <p className="muted small">Rest day — {next ? <>next study day is <strong>{fmtDate(next.date)}</strong>.</> : 'no study days left before the target.'}</p>
  }
  const items = limit ? day.items.slice(0, limit) : day.items
  const done = day.items.filter((i) => i.done).length
  return (
    <div className="plan-today">
      <div className="plan-today-head">
        <strong>Today</strong>
        <span className="muted small">{done}/{day.items.length} done · {fmtMinutes(day.done_minutes)} of {fmtMinutes(day.minutes)}</span>
      </div>
      <ul className="plan-items">
        {items.map((i) => <PlanItem key={i.key} item={i} topic={plan.topic} onFocus={startFocus} />)}
      </ul>
      {limit && day.items.length > limit && <p className="muted small">+{day.items.length - limit} more</p>}
      {done === day.items.length && <p className="plan-done-msg small"><CheckCircle2 size={14} /> Today's share is done — anything extra puts you ahead.</p>}
    </div>
  )
}

export function PlanProgress({ plan }) {
  const color = plan.topic.gradient?.[0] || 'var(--accent)'
  return (
    <div className="plan-progress" title={`${plan.percent}% of the work left when the plan was set`}>
      <div className="bar"><div className="bar-fill" style={{ width: `${Math.min(100, plan.percent)}%`, background: color }} /></div>
      <small className="muted">{plan.percent}%</small>
    </div>
  )
}

// Dashboard card: every plan's pace and today's checklist.
export default function PlanCard({ hideEmpty = false }) {
  const [plans, setPlans] = useState(null)
  const startFocus = useStartFocus()
  useEffect(() => { api.plans().then((r) => setPlans(r.plans)).catch(() => setPlans([])) }, [])
  if (plans === null || (hideEmpty && !plans.length)) return null

  const next = plans.map((p) => ({ p, item: p.today?.items.find((i) => !i.done && i.unlocked && i.kind === 'lesson') })).find((x) => x.item)
  return (
    <section className="card dash-card plan-card">
      <div className="dash-card-head">
        <h2 className="section-title"><CalendarDays size={18} /> Study plan</h2>
        <Link className="muted small" to="/planner">{plans.length ? 'Open the planner' : 'Planner'}</Link>
      </div>
      {plans.length === 0 ? (
        <div className="plan-empty">
          <p className="muted">Pick a topic and a finish date — the planner works out what to do each day, sizes it in Pomodoros, and tells you if you're on track.</p>
          <Link className="btn btn-primary btn-sm" to="/planner"><CalendarDays size={14} /> Make a study plan</Link>
        </div>
      ) : (
        <>
          {plans.slice(0, 3).map((p) => (
            <div key={p.topic.slug} className="plan-mini" style={{ '--g1': p.topic.gradient?.[0] }}>
              <div className="plan-mini-head">
                <Link to={`/planner?topic=${p.topic.slug}`}><strong>{p.topic.title}</strong></Link>
                <span className="muted small">by {fmtDate(p.target_date, { day: 'numeric', month: 'short' })}</span>
                <StatusBadge plan={p} />
              </div>
              <PlanProgress plan={p} />
              <TodayList plan={p} limit={4} />
            </div>
          ))}
          {plans.length > 3 && <p className="muted small">+{plans.length - 3} more plans in the planner</p>}
          {next && (
            <div className="row gap-sm wrap">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => startFocus(next.item, next.p.topic)}>
                <Timer size={14} /> Focus on “{next.item.title}”
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
