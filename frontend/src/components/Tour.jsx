import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, X } from 'lucide-react'
import { api } from '../api'
import { useAuth } from '../auth'

// The first-visit tour: a few stops around the top bar, each pointing at the thing it explains. Shown once to a new
// account (user.tour_seen false) on the dashboard; finishing or skipping it is remembered on the server, and
// "Take the tour" in the account menu shows it again. `target` is a CSS selector; a stop without one (or whose
// element isn't on screen, e.g. a narrow window) is shown in the middle.
export const STOPS = [
  { title: 'Welcome to SkillForge 👋', text: 'A quick look around — 9 short stops. Use the arrow keys, or press Esc to skip.' },
  { target: '.topnav a[href="/"]', title: 'Dashboard', text: 'Your day at a glance: the lesson to continue, flashcards due, your streak and goals.' },
  { target: '.topnav a[href="/topics"]', title: 'Topics and learning paths', text: 'Every course, and paths that put them in order for a goal. Finish a whole path for a path certificate. Already know some of a course? Take its placement test to skip ahead.' },
  { target: '.topbar .lesson-search', title: 'Search', text: 'Find any lesson, term or exercise across every course.' },
  { target: '.topnav a[href="/planner"]', title: 'Planner', text: 'Plan study sessions on a calendar and get the daily review of what you got wrong.' },
  { target: '.topnav a[href="/notebook"]', title: 'Notebook', text: 'Python notebooks with data files and charts — your own, or the course ones.' },
  { target: '.topnav a[href="/playground"]', title: 'Playground', text: 'Run code in many languages. Visualize steps through it line by line, showing every variable.' },
  { target: '.topnav a[href="/insights"]', title: 'Insights', text: 'Time studied, strong and weak areas, and how your scores change — plus a progress summary you can print.' },
  { target: '.topbar .chip-xp', title: 'XP and level', text: 'Lessons, quizzes and projects earn XP. Spend it on hints when a project check fails, or on unlocking paid courses.' },
  { target: '.topbar .user-menu', title: 'Your account', text: 'Settings, certificates, the weekly progress email — and "Take the tour" to see this again.' },
]

export default function Tour() {
  const { user, setUser } = useAuth()
  const [step, setStep] = useState(0)
  const [box, setBox] = useState(null)          // the target's rectangle, or null: centre the card
  const card = useRef(null)
  const stop = STOPS[step]

  const finish = useCallback(() => {
    setUser((u) => (u ? { ...u, tour_seen: true } : u))
    api.setTour(true).catch(() => {})
  }, [setUser])

  useLayoutEffect(() => {
    const place = () => {
      const el = stop.target ? document.querySelector(stop.target) : null
      const r = el?.getBoundingClientRect()
      setBox(r && r.width > 0 && r.height > 0 ? { top: r.top, left: r.left, width: r.width, height: r.height } : null)
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [stop])

  useEffect(() => { card.current?.focus({ preventScroll: true }) }, [step])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); finish() }
      else if (e.key === 'ArrowRight') setStep((s) => Math.min(s + 1, STOPS.length - 1))
      else if (e.key === 'ArrowLeft') setStep((s) => Math.max(s - 1, 0))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [finish])

  if (!user) return null
  const last = step === STOPS.length - 1
  const pad = 6
  const width = 340
  let style = { left: '50%', top: '30%', transform: 'translateX(-50%)' }
  if (box) {
    const left = Math.min(Math.max(12, box.left + box.width / 2 - width / 2), window.innerWidth - width - 12)
    style = { left, top: box.top + box.height + pad + 12 }
  }
  return (
    <div className="tour" role="presentation">
      {box
        ? <div className="tour-ring" style={{ top: box.top - pad, left: box.left - pad, width: box.width + pad * 2, height: box.height + pad * 2 }} />
        : <div className="tour-dim" />}
      <div className="tour-card card" role="dialog" aria-modal="true" aria-labelledby="tour-title" tabIndex={-1} ref={card} style={{ ...style, width }}>
        <button type="button" className="icon-btn tour-close" onClick={finish} aria-label="Skip the tour" title="Skip the tour (Esc)"><X size={15} /></button>
        <p className="eyebrow">Tour · {step + 1} of {STOPS.length}</p>
        <h3 id="tour-title">{stop.title}</h3>
        <p className="muted">{stop.text}</p>
        <div className="tour-dots" aria-hidden>{STOPS.map((s, i) => <span key={s.title} className={i === step ? 'on' : ''} />)}</div>
        <div className="tour-actions">
          {step === 0
            ? <button type="button" className="btn btn-ghost" onClick={finish}>Skip</button>
            : <button type="button" className="btn btn-ghost" onClick={() => setStep(step - 1)}><ArrowLeft size={15} /> Back</button>}
          <button type="button" className="btn btn-primary" onClick={last ? finish : () => setStep(step + 1)}>
            {last ? 'Finish' : step === 0 ? 'Show me' : 'Next'} {!last && <ArrowRight size={15} />}
          </button>
        </div>
      </div>
    </div>
  )
}
