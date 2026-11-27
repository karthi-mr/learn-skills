// Dashboard card: today's Pomodoros against the daily target, focus minutes, streak and the last 7 days.
import { Flame, Play, Timer } from 'lucide-react'
import { useFocus } from '../focus'

const dayName = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString([], { weekday: 'narrow' })

export default function FocusCard() {
  const f = useFocus()
  if (!f) return null
  const { stats, settings } = f
  const today = stats?.today?.sessions ?? 0
  const target = settings.dailyTarget
  const week = stats?.week || []
  const maxMin = Math.max(1, ...week.map((d) => d.minutes))
  const running = f.state.status !== 'idle'

  return (
    <section className="card dash-card focus-card">
      <div className="dash-card-head">
        <h2 className="section-title"><Timer size={18} /> Focus</h2>
        <span className="muted small">Pomodoro technique</span>
      </div>
      <div className="focus-card-top">
        <div className="focus-tomatoes" aria-label={`${today} of ${target} focus sessions today`}>
          {Array.from({ length: Math.max(target, today) }, (_, i) => <span key={i} className={i < today ? 'done' : ''}>🍅</span>)}
        </div>
        <div className="focus-card-stats">
          <span><strong>{today}</strong>/{target} today</span>
          <span><strong>{stats?.today?.minutes ?? 0}</strong> min</span>
          {stats?.streak > 0 && <span><Flame size={13} /> <strong>{stats.streak}</strong>-day streak</span>}
        </div>
      </div>
      {week.length > 0 && (
        <div className="focus-week" aria-label="Focus minutes over the last 7 days">
          {week.map((d) => (
            <div key={d.date} className="focus-day" title={`${d.date}: ${d.sessions} sessions, ${d.minutes} min`}>
              <span className="focus-bar"><i style={{ height: `${(d.minutes / maxMin) * 100}%` }} /></span>
              <small>{dayName(d.date)}</small>
            </div>
          ))}
        </div>
      )}
      <div className="row gap-sm wrap focus-card-foot">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => { f.setOpen(true); if (!running) f.start() }}>
          <Play size={14} /> {running ? 'Open the timer' : `Start a ${settings.focus}-minute focus`}
        </button>
        {stats?.top_topics?.[0] && <span className="muted small">Most focus this week: <strong>{stats.top_topics[0].title}</strong> ({stats.top_topics[0].minutes} min)</span>}
        {!stats?.total?.sessions && <span className="muted small">Open a lesson, then start a session — breaks include a quick recall exercise.</span>}
      </div>
    </section>
  )
}
