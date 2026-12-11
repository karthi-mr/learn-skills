import { useState } from 'react'
import { CalendarCheck, Hourglass } from 'lucide-react'
import { Bar } from './ui'
import { HOURS, clampHours, finishAt, fmtDuration } from '../lib/studyTime'

// How many hours a week the learner studies — one setting for every course, kept in this browser.
const KEY = 'skillforge:hoursPerWeek'

const readHours = () => {
  try { return clampHours(localStorage.getItem(KEY)) } catch { return HOURS.default }
}

/** The course page's "Time to finish" card: total time, what's left, and when you'll be done at your pace. */
export default function TimeToFinish({ time, enrolled, color }) {
  const [hours, setHours] = useState(readHours)
  if (!time) return null
  const started = time.done_minutes > 0
  const finished = time.remaining_minutes === 0
  const left = finished ? null : finishAt(time.remaining_minutes, hours)

  const change = (n) => {
    setHours(n)
    try { localStorage.setItem(KEY, String(n)) } catch { /* private mode: keep it for this visit */ }
  }

  return (
    <section className="time-card card" aria-label="Time to finish the course" style={{ '--tc': color }}>
      <div className="time-head">
        <p className="eyebrow"><Hourglass size={13} /> Time to finish</p>
        <div className="time-stats">
          <div>
            <strong>{fmtDuration(time.total_minutes)}</strong>
            <span className="muted small">whole course</span>
          </div>
          {started && (
            <div>
              <strong>{fmtDuration(time.done_minutes)}</strong>
              <span className="muted small">done</span>
            </div>
          )}
          <div className="time-left">
            <strong>{finished ? 'All done 🎉' : fmtDuration(time.remaining_minutes)}</strong>
            <span className="muted small">{finished ? 'nothing left' : started ? 'remaining' : enrolled ? 'to go' : 'if you start now'}</span>
          </div>
        </div>
        {started && <Bar percent={time.percent} color={color} />}
      </div>

      {!finished && (
        <div className="time-pace">
          <label className="time-slider">
            <span>Study hours per week <strong>{hours} h</strong></span>
            <input
              type="range" min={HOURS.min} max={HOURS.max} step={HOURS.step} value={hours}
              onChange={(e) => change(Number(e.target.value))}
              aria-label="Study hours per week" aria-valuetext={`${hours} hours a week`}
            />
            <span className="time-scale muted small"><span>{HOURS.min} h</span><span>{HOURS.max} h</span></span>
          </label>
          <p className="time-result">
            <CalendarCheck size={16} /> At {hours} h a week you'll finish in <strong>about {left.span}</strong>
            {' '}— around <strong>{left.date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</strong>.
          </p>
        </div>
      )}
      <p className="muted small time-note">Estimated from each lesson's reading time plus its quiz, each project or module test, and the final exam.</p>
    </section>
  )
}
