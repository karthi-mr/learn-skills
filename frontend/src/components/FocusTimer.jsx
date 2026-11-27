// Pomodoro UI: the topbar button (shows the countdown while running) and the timer panel with the break coach.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, Brain, Check, ChevronDown, Coffee, Flame, Lightbulb, Pause, Play, RotateCcw, Settings2, SkipForward, Timer, X } from 'lucide-react'
import { api } from '../api'
import { MODE_LABEL, formatClock, useFocus } from '../focus'

const BREAK_TIPS = [
  ['Stand up and stretch', 'Roll your shoulders, stretch your back and neck. Sitting still for hours drains focus.'],
  ['Rest your eyes (20-20-20)', 'Look at something about 20 feet (6 m) away for 20 seconds. Screens tire the eye muscles.'],
  ['Drink some water', 'Even mild dehydration lowers concentration. Refill your glass before the next session.'],
  ['Walk for a minute', 'A short walk increases blood flow and helps the brain consolidate what you just learned.'],
  ["Don't open social feeds", "Scrolling isn't rest — it fills your working memory with new information. Look away from screens instead."],
  ['Breathe slowly', 'Four slow breaths (in 4 s, out 6 s) calm the nervous system before the next block.'],
]
const RECALL_PROMPTS = [
  'Without looking: what are the 2–3 key ideas from the last session?',
  'Explain the main concept in one sentence, as if to a friend.',
  'What was confusing? Write the question you would ask a teacher.',
  'Write one example of where you could use what you just learned.',
]

export function FocusButton() {
  const f = useFocus()
  if (!f) return null
  const running = f.state.status !== 'idle'
  const label = running ? formatClock(f.remaining) : 'Focus'
  return (
    <button type="button" className={`focus-btn ${running ? `on ${f.state.mode}` : ''} ${f.state.status === 'paused' ? 'paused' : ''}`}
      onClick={() => f.setOpen(!f.open)} title="Pomodoro focus timer" aria-label={running ? `Focus timer: ${label} left` : 'Open the focus timer'} aria-expanded={f.open}>
      {f.state.mode === 'focus' ? <Timer size={15} /> : <Coffee size={15} />}
      <span className="focus-btn-text">{label}</span>
    </button>
  )
}

function Ring({ fraction, mode, children }) {
  const r = 70
  const c = 2 * Math.PI * r
  return (
    <div className={`focus-ring ${mode}`}>
      <svg viewBox="0 0 160 160" aria-hidden>
        <circle cx="80" cy="80" r={r} className="focus-ring-track" />
        <circle cx="80" cy="80" r={r} className="focus-ring-bar" strokeDasharray={c} strokeDashoffset={c * (1 - fraction)} />
      </svg>
      <div className="focus-ring-inner">{children}</div>
    </div>
  )
}

function NumberField({ label, value, min, max, onChange, suffix = 'min' }) {
  return (
    <label className="focus-field">
      <span>{label}</span>
      <span className="focus-field-input">
        <input type="number" min={min} max={max} value={value} onChange={(e) => {
          const v = Math.round(Number(e.target.value))
          if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v)))
        }} />
        <small>{suffix}</small>
      </span>
    </label>
  )
}

function Toggle({ label, checked, onChange, hint }) {
  return (
    <label className="focus-toggle" title={hint}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  )
}

function BreakCoach({ lesson, onDone }) {
  const pick = useMemo(() => Math.floor(Math.random() * 1000), [])
  const [tip] = useState(BREAK_TIPS[pick % BREAK_TIPS.length])
  const [prompt] = useState(RECALL_PROMPTS[pick % RECALL_PROMPTS.length])
  const [text, setText] = useState('')
  const [saved, setSaved] = useState('idle')        // idle | saving | saved | error

  const saveToNotes = async () => {
    if (!lesson?.section || !text.trim()) return
    setSaved('saving')
    try {
      const current = await api.note(lesson.topic, lesson.module, lesson.section)
      const stamp = new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
      const note = `${(current.note || '').trimEnd()}\n\n🍅 Recall — ${stamp}\n${text.trim()}`.trim().slice(0, 10_000)
      await api.saveNote(lesson.topic, lesson.module, lesson.section, { note })
      window.dispatchEvent(new CustomEvent('skillforge:note-updated', { detail: { topic: lesson.topic, module: lesson.module, section: lesson.section, note } }))
      setSaved('saved')
    } catch { setSaved('error') }
  }

  return (
    <div className="break-coach">
      <div className="break-tip"><Coffee size={16} /><div><strong>{tip[0]}</strong><span>{tip[1]}</span></div></div>
      <div className="break-recall">
        <div className="break-recall-head"><Brain size={15} /> Quick recall <span className="muted small">— the fastest way to remember more</span></div>
        <p className="small">{prompt}</p>
        <textarea rows={3} value={text} onChange={(e) => { setText(e.target.value); setSaved('idle') }} placeholder="Write from memory — no peeking…" maxLength={2000} />
        <div className="row gap-sm wrap">
          {lesson?.section ? (
            <button type="button" className="btn btn-primary btn-sm" disabled={!text.trim() || saved === 'saving' || saved === 'saved'} onClick={saveToNotes}>
              {saved === 'saved' ? <><Check size={14} /> Saved to your notes</> : <><BookOpen size={14} /> Save to lesson notes</>}
            </button>
          ) : <span className="muted small">Open a lesson before your next session to save recalls to its notes.</span>}
          <Link to="/" className="btn btn-ghost btn-sm" onClick={onDone}>Review flashcards</Link>
        </div>
        {saved === 'error' && <div className="form-error small">Couldn't save — try again.</div>}
      </div>
    </div>
  )
}

export function FocusPanel() {
  const f = useFocus()
  const [showSettings, setShowSettings] = useState(false)
  const [showWhy, setShowWhy] = useState(false)
  const panelRef = useRef(null)

  useEffect(() => {
    if (!f?.open) return undefined
    const onKey = (e) => { if (e.key === 'Escape') f.setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [f])

  if (!f || !f.open) return null
  const { state, settings, stats, lesson } = f
  const running = state.status === 'running'
  const isBreak = state.mode !== 'focus'
  const doneInCycle = state.cycle % settings.longEvery
  const today = stats?.today?.sessions ?? 0
  const notifySupported = typeof window !== 'undefined' && 'Notification' in window

  const toggleNotify = async (on) => {
    if (on && notifySupported && Notification.permission !== 'granted') {
      const res = await Notification.requestPermission().catch(() => 'denied')
      if (res !== 'granted') { f.setSettings({ notify: false }); return }
    }
    f.setSettings({ notify: on })
  }

  return (
    <div className="focus-panel" role="dialog" aria-label="Pomodoro focus timer" ref={panelRef}>
      <div className="focus-panel-head">
        <strong><Timer size={16} /> Focus timer</strong>
        <span className="muted small grow">Pomodoro technique</span>
        <button type="button" className="icon-btn" onClick={() => f.setOpen(false)} aria-label="Close the focus timer"><X size={16} /></button>
      </div>

      <div className="focus-modes" role="tablist">
        {['focus', 'short', 'long'].map((m) => (
          <button key={m} type="button" role="tab" aria-selected={state.mode === m} className={state.mode === m ? 'on' : ''}
            onClick={() => f.setMode(m)}>{MODE_LABEL[m]}</button>
        ))}
      </div>

      {f.finished?.mode === 'focus' && isBreak && state.status === 'idle' && (
        <div className="focus-celebrate">🍅 Session complete! {today ? `That's ${today} today.` : ''} Time for a {state.mode === 'long' ? 'long' : 'short'} break.</div>
      )}
      {f.finished && !isBreak && f.finished.mode !== 'focus' && state.status === 'idle' && (
        <div className="focus-celebrate">☕ Break's over — ready for the next focus session?</div>
      )}

      <Ring fraction={f.total ? 1 - f.remaining / f.total : 0} mode={state.mode}>
        <div className="focus-time">{formatClock(f.remaining)}</div>
        <div className="focus-mode-label">{state.status === 'paused' ? 'Paused' : MODE_LABEL[state.mode]}</div>
      </Ring>

      <div className="focus-cycle" title={`Long break after ${settings.longEvery} focus sessions`}>
        {Array.from({ length: settings.longEvery }, (_, i) => <i key={i} className={i < doneInCycle ? 'done' : ''} />)}
      </div>

      <div className="focus-controls">
        <button type="button" className="icon-btn" onClick={f.reset} title="Reset" aria-label="Reset the timer"><RotateCcw size={17} /></button>
        {running
          ? <button type="button" className="btn btn-primary focus-main" onClick={f.pause}><Pause size={17} /> Pause</button>
          : <button type="button" className="btn btn-primary focus-main" onClick={f.start}><Play size={17} /> {state.status === 'paused' ? 'Resume' : `Start ${isBreak ? 'break' : 'focus'}`}</button>}
        <button type="button" className="icon-btn" onClick={f.skip} title={isBreak ? 'Skip the break' : 'Skip to the break (not counted)'} aria-label="Skip"><SkipForward size={17} /></button>
      </div>

      <div className="focus-lesson">
        <BookOpen size={14} />
        {lesson?.title
          ? <span>{state.mode === 'focus' && state.status !== 'idle' ? 'Studying' : 'Linked to'}: <strong>{lesson.title}</strong></span>
          : <span className="muted">Open a lesson first to link this session to it.</span>}
      </div>

      {isBreak && <BreakCoach lesson={lesson} onDone={() => f.setOpen(false)} />}

      <div className="focus-today">
        <span>🍅 <strong>{today}</strong> / {settings.dailyTarget} today</span>
        <span>{stats?.today?.minutes ?? 0} min</span>
        {stats?.streak > 0 && <span><Flame size={13} /> {stats.streak}-day streak</span>}
      </div>

      <button type="button" className="focus-collapse" onClick={() => setShowSettings((s) => !s)} aria-expanded={showSettings}>
        <Settings2 size={14} /> Settings <ChevronDown size={14} className={showSettings ? 'up' : ''} />
      </button>
      {showSettings && (
        <div className="focus-settings">
          <div className="focus-fields">
            <NumberField label="Focus" value={settings.focus} min={5} max={90} onChange={(v) => f.setSettings({ focus: v })} />
            <NumberField label="Short break" value={settings.short} min={1} max={30} onChange={(v) => f.setSettings({ short: v })} />
            <NumberField label="Long break" value={settings.long} min={5} max={60} onChange={(v) => f.setSettings({ long: v })} />
            <NumberField label="Long break every" value={settings.longEvery} min={2} max={8} suffix="sessions" onChange={(v) => f.setSettings({ longEvery: v })} />
            <NumberField label="Daily target" value={settings.dailyTarget} min={1} max={16} suffix="🍅" onChange={(v) => f.setSettings({ dailyTarget: v })} />
          </div>
          <Toggle label="Start the next session automatically" checked={settings.autoStart} onChange={(v) => f.setSettings({ autoStart: v })} />
          <Toggle label="Play a sound when a session ends" checked={settings.sound} onChange={(v) => f.setSettings({ sound: v })} />
          {notifySupported && <Toggle label="Show a desktop notification" checked={settings.notify} onChange={toggleNotify}
            hint="Your browser will ask for permission" />}
          <div className="row gap-sm wrap">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => f.setSettings({ focus: 25, short: 5, long: 15, longEvery: 4 })}>Classic 25 / 5</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => f.setSettings({ focus: 50, short: 10, long: 20, longEvery: 3 })}>Deep work 50 / 10</button>
          </div>
        </div>
      )}

      <button type="button" className="focus-collapse" onClick={() => setShowWhy((s) => !s)} aria-expanded={showWhy}>
        <Lightbulb size={14} /> How to use it well <ChevronDown size={14} className={showWhy ? 'up' : ''} />
      </button>
      {showWhy && (
        <ul className="focus-why small">
          <li><strong>One task per session.</strong> Decide what you'll study before you press Start — one lesson, one quiz or one project step.</li>
          <li><strong>Protect the 25 minutes.</strong> Phone face down, notifications off. If a distraction pops up, jot it down and carry on.</li>
          <li><strong>Really rest in breaks.</strong> Move, look away from screens, drink water. Scrolling isn't a break.</li>
          <li><strong>Recall before you review.</strong> Writing what you remember (the box in each break) strengthens memory far more than re-reading — that's retrieval practice.</li>
          <li><strong>Take the long break.</strong> After four sessions your attention needs 15–30 minutes to recover.</li>
          <li><strong>Spread it out.</strong> Two sessions a day for a week beat one 5-hour cram — spacing is what makes knowledge stick.</li>
        </ul>
      )}
    </div>
  )
}
