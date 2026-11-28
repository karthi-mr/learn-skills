// Study planner: set a goal ("finish NumPy & pandas by 31 Dec, on weekdays"), preview the day-by-day schedule,
// then follow it. Pace (on track / ahead / behind) is measured against an even split of the work.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CalendarDays, ChevronDown, ChevronUp, Pencil, Save, Trash2 } from 'lucide-react'
import { api } from '../api'
import { useFocus } from '../focus'
import { ErrorState, Loader, Page } from '../components/ui'
import { PaceLine, PlanItem, PlanProgress, StatusBadge, TodayList, fmtDate, fmtMinutes, pomodoros, useStartFocus } from '../components/PlanCard'
import { confirmDialog } from '../components/Dialog'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']      // index = Python weekday (Monday = 0)
const PRESETS = [['2 weeks', 14], ['1 month', 30], ['2 months', 61], ['3 months', 91]]

const isoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return isoLocal(d) }

function Schedule({ plan }) {
  const startFocus = useStartFocus()
  return (
    <ol className="plan-schedule">
      {plan.schedule.map((day) => (
        <li key={day.date} className={day.today ? 'today' : ''}>
          <div className="plan-day-head">
            <strong>{day.today ? 'Today' : fmtDate(day.date)}</strong>
            <span className="muted small">{fmtMinutes(day.minutes)}</span>
          </div>
          <ul className="plan-items">
            {day.items.map((i) => <PlanItem key={i.key} item={i} topic={plan.topic} onFocus={startFocus} />)}
          </ul>
        </li>
      ))}
    </ol>
  )
}

function PlanEditor({ topics, plans, initialTopic, onSaved, editRef }) {
  const f = useFocus()
  const focus = f?.settings.focus || 25
  const [topic, setTopic] = useState(initialTopic || '')
  const [target, setTarget] = useState(addDays(30))
  const [days, setDays] = useState([0, 1, 2, 3, 4])
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const existing = plans.find((p) => p.topic.slug === topic)

  // editing an existing plan starts from its saved goal
  useEffect(() => {
    if (existing) { setTarget(existing.target_date); setDays(existing.study_days) }
  }, [existing?.topic.slug]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!topic || !target || !days.length) { setPreview(null); return undefined }
    const id = setTimeout(() => {
      api.previewPlan({ topic, target_date: target, study_days: days })
        .then((p) => { setPreview(p); setError('') })
        .catch((e) => { setPreview(null); setError(e.message) })
    }, 250)
    return () => clearTimeout(id)
  }, [topic, target, days])

  const toggleDay = (d) => setDays((ds) => (ds.includes(d) ? ds.filter((x) => x !== d) : [...ds, d].sort()))
  const save = async () => {
    setSaving(true); setError('')
    try { onSaved(await api.savePlan(topic, { target_date: target, study_days: days })) } catch (e) { setError(e.message) } finally { setSaving(false) }
  }
  editRef.current = (slug) => setTopic(slug)

  const first = preview?.schedule.slice(0, 7) || []
  return (
    <section className="card plan-editor">
      <h2 className="section-title"><CalendarDays size={18} /> {existing ? 'Change the plan' : 'New plan'}</h2>
      <div className="plan-form">
        <label>Topic
          <select value={topic} onChange={(e) => setTopic(e.target.value)}>
            <option value="">Choose a topic…</option>
            {topics.map((t) => <option key={t.slug} value={t.slug}>{t.title}{t.completed ? ' (done)' : ` — ${t.percent}%`}</option>)}
          </select>
        </label>
        <label>Finish by
          <input type="date" value={target} min={addDays(0)} max={addDays(730)} onChange={(e) => setTarget(e.target.value)} />
        </label>
        <div className="plan-presets">
          {PRESETS.map(([label, n]) => (
            <button key={label} type="button" className={`chip-btn ${target === addDays(n) ? 'on' : ''}`} onClick={() => setTarget(addDays(n))}>{label}</button>
          ))}
        </div>
        <div className="plan-weekdays" role="group" aria-label="Study days">
          <span>Study on</span>
          {WEEKDAYS.map((w, i) => (
            <button key={w} type="button" aria-pressed={days.includes(i)} className={`chip-btn ${days.includes(i) ? 'on' : ''}`} onClick={() => toggleDay(i)}>{w}</button>
          ))}
        </div>
      </div>
      {error && <p className="form-error">{error}</p>}
      {preview && (
        <div className="plan-preview">
          {preview.remaining.items === 0 ? (
            <p className="muted">Everything in this topic is already done — nothing to plan.</p>
          ) : (
            <>
              <div className="plan-preview-stats">
                <span><strong>{preview.remaining.items}</strong> steps left</span>
                <span><strong>{fmtMinutes(preview.remaining.minutes)}</strong> of work</span>
                <span><strong>{preview.study_days_left}</strong> study days</span>
                <span><strong>~{fmtMinutes(preview.minutes_per_day)}</strong>/day</span>
                <span><strong>{pomodoros(preview.minutes_per_day, focus)}</strong> 🍅 of {focus} min a day</span>
              </div>
              {preview.heavy && <p className="plan-heavy small">That's more than 3 hours a study day — a later date or more study days will be easier to keep up.</p>}
              <p className="muted small">First week:</p>
              <ul className="plan-week">
                {first.map((d) => (
                  <li key={d.date}><strong>{d.today ? 'Today' : fmtDate(d.date)}</strong> <span className="muted">{d.items.map((i) => i.title).join(' · ')}</span></li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      <div className="row gap-sm wrap">
        <button type="button" className="btn btn-primary" disabled={!preview || !preview.remaining.items || saving} onClick={save}>
          <Save size={16} /> {existing ? 'Update plan' : 'Save plan'}
        </button>
        {existing && <span className="muted small">Updating restarts the pace from today.</span>}
      </div>
    </section>
  )
}

function PlanPanel({ plan, onEdit, onDelete, open, setOpen }) {
  return (
    <section className="card plan-panel" id={`plan-${plan.topic.slug}`} style={{ '--g1': plan.topic.gradient?.[0] }}>
      <div className="plan-panel-head">
        <div className="grow">
          <h2 className="plan-title"><Link to={`/learn/${plan.topic.slug}`}>{plan.topic.title}</Link></h2>
          <span className="muted small">
            Finish by <strong>{fmtDate(plan.target_date, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}</strong>
            {' · '}{plan.study_days.length === 7 ? 'every day' : plan.study_days.map((d) => WEEKDAYS[d]).join(', ')}
          </span>
        </div>
        <StatusBadge plan={plan} />
        <button type="button" className="icon-btn" title="Edit" aria-label={`Edit the ${plan.topic.title} plan`} onClick={() => onEdit(plan.topic.slug)}><Pencil size={15} /></button>
        <button type="button" className="icon-btn" title="Remove" aria-label={`Remove the ${plan.topic.title} plan`} onClick={() => onDelete(plan)}><Trash2 size={15} /></button>
      </div>
      <PlanProgress plan={plan} />
      <PaceLine plan={plan} />
      <TodayList plan={plan} />
      {plan.status === 'overdue' && plan.up_next.length > 0 && (
        <ul className="plan-items">{plan.up_next.map((i) => <PlanItem key={i.key} item={i} topic={plan.topic} />)}</ul>
      )}
      {plan.schedule.length > (plan.today ? 1 : 0) && (
        <>
          <button type="button" className="link-btn plan-toggle" onClick={() => setOpen(!open)}>
            {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />} {open ? 'Hide' : 'Show'} the next {plan.schedule.length} study days
          </button>
          {open && <Schedule plan={plan} />}
        </>
      )}
    </section>
  )
}

export default function PlannerPage() {
  const [params] = useSearchParams()
  const [topics, setTopics] = useState(null)
  const [plans, setPlans] = useState(null)
  const [error, setError] = useState(null)
  const [open, setOpen] = useState({})
  const editRef = useRef(() => {})
  const editorEl = useRef(null)
  const wanted = params.get('topic') || ''

  const load = () => api.plans().then((r) => setPlans(r.plans)).catch(setError)
  useEffect(() => {
    api.topics().then(setTopics).catch(setError)
    load()
  }, [])
  useEffect(() => {      // ?topic= opens that plan's schedule
    if (wanted && plans?.some((p) => p.topic.slug === wanted)) {
      setOpen((o) => ({ ...o, [wanted]: true }))
      setTimeout(() => document.getElementById(`plan-${wanted}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
    }
  }, [wanted, plans?.length]) // eslint-disable-line react-hooks/exhaustive-deps

  const sortedTopics = useMemo(() => (topics || []).slice().sort((a, b) => a.title.localeCompare(b.title)), [topics])
  if (error) return <ErrorState error={error} />
  if (!topics || !plans) return <Loader />

  const onSaved = (plan) => {
    setPlans((ps) => [...ps.filter((p) => p.topic.slug !== plan.topic.slug), plan].sort((a, b) => a.target_date.localeCompare(b.target_date)))
    setOpen((o) => ({ ...o, [plan.topic.slug]: true }))
  }
  const onEdit = (slug) => { editRef.current(slug); editorEl.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
  const onDelete = async (plan) => {
    if (!await confirmDialog({ title: `Remove the plan for ${plan.topic.title}?`, message: 'Only the plan goes — your progress in the topic isn’t affected.', confirmLabel: 'Remove plan', danger: true })) return
    await api.deletePlan(plan.topic.slug).catch(() => {})
    setPlans((ps) => ps.filter((p) => p.topic.slug !== plan.topic.slug))
  }

  return (
    <Page className="planner-page">
      <header className="page-head">
        <p className="eyebrow">Study planner</p>
        <h1 className="page-title">Plan it, then just follow today's list</h1>
        <p className="lead">Pick a topic and a finish date. The planner spreads the lessons, module tests, projects and final exam over your study days, sizes each day in Pomodoros, and keeps checking whether you're on track.</p>
      </header>
      <div ref={editorEl}>
        <PlanEditor topics={sortedTopics} plans={plans} initialTopic={plans.some((p) => p.topic.slug === wanted) ? '' : wanted} onSaved={onSaved} editRef={editRef} />
      </div>
      {plans.length > 0 && <h2 className="section-title plan-list-title">Your plans</h2>}
      {plans.map((p) => (
        <PlanPanel key={p.topic.slug} plan={p} onEdit={onEdit} onDelete={onDelete}
                   open={!!open[p.topic.slug]} setOpen={(v) => setOpen((o) => ({ ...o, [p.topic.slug]: v }))} />
      ))}
    </Page>
  )
}
