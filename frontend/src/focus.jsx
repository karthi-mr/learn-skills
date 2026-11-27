// Pomodoro focus timer: shared state for the whole app (topbar chip, timer panel, dashboard card, lessons).
// The timer keeps running across page changes and reloads (state lives in localStorage with an absolute end time),
// stays in sync between tabs, and logs each finished focus block to the server exactly once.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { api } from './api'
import { useAuth } from './auth'

export const DEFAULT_SETTINGS = { focus: 25, short: 5, long: 15, longEvery: 4, dailyTarget: 4, autoStart: false, sound: true, notify: false }
const STATE_KEY = 'skillforge.focus.state'
const SETTINGS_KEY = 'skillforge.focus.settings'
const LOGGED_KEY = 'skillforge.focus.logged'
export const MODE_LABEL = { focus: 'Focus', short: 'Short break', long: 'Long break' }

const read = (key, fallback) => { try { return { ...fallback, ...JSON.parse(localStorage.getItem(key) || '{}') } } catch { return fallback } }
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* private mode */ } }
const minutesFor = (mode, s) => (mode === 'focus' ? s.focus : mode === 'short' ? s.short : s.long)

const idleState = (settings) => ({ mode: 'focus', status: 'idle', endsAt: null, remainingMs: settings.focus * 60_000, cycle: 0, startedAt: null, lesson: null })

let audioCtx = null
function chime() {
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)()
    const now = audioCtx.currentTime
    ;[0, 0.28, 0.56].forEach((t, i) => {
      const osc = audioCtx.createOscillator()
      const gain = audioCtx.createGain()
      osc.type = 'sine'
      osc.frequency.value = [660, 880, 990][i]
      gain.gain.setValueAtTime(0.0001, now + t)
      gain.gain.exponentialRampToValueAtTime(0.25, now + t + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + t + 0.25)
      osc.connect(gain).connect(audioCtx.destination)
      osc.start(now + t)
      osc.stop(now + t + 0.27)
    })
  } catch { /* audio unavailable */ }
}
const unlockAudio = () => { try { audioCtx ||= new (window.AudioContext || window.webkitAudioContext)(); audioCtx.resume() } catch { /* ignore */ } }

export function formatClock(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

const FocusContext = createContext(null)

export function FocusProvider({ children }) {
  const { user } = useAuth()
  const [settings, setSettingsState] = useState(() => read(SETTINGS_KEY, DEFAULT_SETTINGS))
  const [state, setState] = useState(() => read(STATE_KEY, idleState(read(SETTINGS_KEY, DEFAULT_SETTINGS))))
  const [now, setNow] = useState(Date.now())
  const [open, setOpen] = useState(false)
  const [pageLesson, setPageLesson] = useState(null)       // the lesson currently on screen (set by LessonPage)
  const [stats, setStats] = useState(null)
  const [finished, setFinished] = useState(null)            // {mode, at} — drives the break coach
  const stateRef = useRef(state)
  stateRef.current = state

  const save = useCallback((next) => { setState(next); write(STATE_KEY, next) }, [])
  const setSettings = useCallback((patch) => {
    setSettingsState((prev) => {
      const next = { ...prev, ...patch }
      write(SETTINGS_KEY, next)
      const s = stateRef.current
      if (s.status === 'idle') save({ ...s, remainingMs: minutesFor(s.mode, next) * 60_000 })
      return next
    })
  }, [save])

  const refreshStats = useCallback(() => { if (user) api.focusStats().then(setStats).catch(() => {}) }, [user])
  useEffect(() => { refreshStats() }, [refreshStats])

  // keep tabs in sync
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === STATE_KEY && e.newValue) setState(JSON.parse(e.newValue))
      if (e.key === SETTINGS_KEY && e.newValue) setSettingsState(JSON.parse(e.newValue))
      if (e.key === LOGGED_KEY) refreshStats()
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [refreshStats])

  const finish = useCallback((s) => {
    const wasFocus = s.mode === 'focus'
    if (wasFocus && user) {
      let already = null
      try { already = localStorage.getItem(LOGGED_KEY) } catch { /* ignore */ }
      if (already !== String(s.endsAt)) {               // another tab may have logged this block already
        write(LOGGED_KEY, s.endsAt)
        const l = s.lesson || {}
        api.logFocus({ minutes: s.plannedMin || settings.focus, started_at: new Date(s.startedAt).toISOString(),
                       topic: l.topic, module: l.module, section: l.section, label: l.title || '' })
          .then(setStats).catch(() => {})
      }
    }
    const cycle = wasFocus ? s.cycle + 1 : s.cycle
    const nextMode = wasFocus ? (cycle % settings.longEvery === 0 ? 'long' : 'short') : 'focus'
    const ms = minutesFor(nextMode, settings) * 60_000
    const t = Date.now()
    const next = settings.autoStart
      ? { ...s, mode: nextMode, status: 'running', startedAt: t, endsAt: t + ms, remainingMs: ms, cycle, plannedMin: minutesFor(nextMode, settings) }
      : { ...s, mode: nextMode, status: 'idle', startedAt: null, endsAt: null, remainingMs: ms, cycle }
    if (nextMode === 'focus' && s.mode === 'long') next.cycle = 0
    save(next)
    setFinished({ mode: s.mode, at: t })
    if (settings.sound) chime()
    if (settings.notify && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(wasFocus ? 'Focus session complete 🍅' : 'Break over — back to it!', {
          body: wasFocus ? `Take a ${minutesFor(nextMode, settings)}-minute ${nextMode === 'long' ? 'long ' : ''}break. Stand up, stretch, recall what you learned.` : `Next: ${settings.focus} minutes of focus.`,
          tag: 'skillforge-focus',
        })
      } catch { /* ignore */ }
    }
    if (wasFocus) setOpen(true)                       // open the break coach
  }, [save, settings, user])

  // tick
  useEffect(() => {
    if (state.status !== 'running') return undefined
    const tick = () => {
      const t = Date.now()
      setNow(t)
      const s = stateRef.current
      if (s.status === 'running' && s.endsAt && t >= s.endsAt) finish(s)
    }
    tick()
    const id = setInterval(tick, 500)
    return () => clearInterval(id)
  }, [state.status, state.endsAt, finish])

  const remaining = state.status === 'running' ? Math.max(0, state.endsAt - now) : state.remainingMs
  const total = minutesFor(state.mode, settings) * 60_000

  // countdown in the tab title
  const baseTitle = useRef(document.title)
  useEffect(() => {
    if (state.status === 'running') document.title = `${formatClock(remaining)} ${state.mode === 'focus' ? '🍅 Focus' : '☕ Break'} · SkillForge`
    else if (state.status === 'paused') document.title = `⏸ ${formatClock(remaining)} · SkillForge`
    else document.title = baseTitle.current
  }, [state.status, state.mode, remaining])

  const actions = useMemo(() => ({
    start: () => {
      unlockAudio()
      const s = stateRef.current
      const t = Date.now()
      const ms = s.status === 'paused' ? s.remainingMs : (s.remainingMs || minutesFor(s.mode, settings) * 60_000)
      save({ ...s, status: 'running', startedAt: s.status === 'paused' ? s.startedAt : t, endsAt: t + ms,
             plannedMin: s.status === 'paused' ? s.plannedMin : Math.round(ms / 60_000),
             lesson: s.mode === 'focus' ? (s.status === 'paused' ? s.lesson : pageLesson) : s.lesson })
      setNow(t)                     // no stale countdown before the first tick
      setFinished(null)
    },
    // start a focus block for a specific lesson (planner "Start focus"); a running timer is left alone
    startWith: (lesson) => {
      const s = stateRef.current
      if (s.status === 'running') return false
      unlockAudio()
      const t = Date.now()
      const fresh = s.mode !== 'focus' || s.status === 'idle'
      const ms = fresh ? settings.focus * 60_000 : s.remainingMs
      save({ ...s, mode: 'focus', status: 'running', startedAt: fresh ? t : s.startedAt, endsAt: t + ms,
             remainingMs: ms, plannedMin: fresh ? settings.focus : s.plannedMin, lesson: lesson || pageLesson })
      setNow(t)
      setFinished(null)
      return true
    },
    pause: () => {
      const s = stateRef.current
      if (s.status === 'running') save({ ...s, status: 'paused', remainingMs: Math.max(0, s.endsAt - Date.now()), endsAt: null })
    },
    reset: () => {
      const s = stateRef.current
      save({ ...s, status: 'idle', endsAt: null, startedAt: null, remainingMs: minutesFor(s.mode, settings) * 60_000 })
    },
    skip: () => {
      const s = stateRef.current
      const t = Date.now()
      if (s.mode === 'focus') {        // skipping focus doesn't count it as a pomodoro
        const ms = settings.short * 60_000
        save({ ...s, mode: 'short', status: 'idle', endsAt: null, startedAt: null, remainingMs: ms })
      } else {
        save({ ...s, mode: 'focus', status: 'idle', endsAt: null, startedAt: null, remainingMs: settings.focus * 60_000, cycle: s.mode === 'long' ? 0 : s.cycle })
      }
      setFinished(null)
      return t
    },
    setMode: (mode) => {
      const s = stateRef.current
      save({ ...s, mode, status: 'idle', endsAt: null, startedAt: null, remainingMs: minutesFor(mode, settings) * 60_000 })
      setFinished(null)
    },
    dismissFinished: () => setFinished(null),
  }), [save, settings, pageLesson])

  const value = {
    settings, setSettings, state, remaining, total, open, setOpen, pageLesson, setPageLesson,
    lesson: state.status !== 'idle' ? state.lesson : pageLesson, stats, refreshStats, finished, ...actions,
  }
  return <FocusContext.Provider value={value}>{children}</FocusContext.Provider>
}

export function useFocus() {
  return useContext(FocusContext)
}
