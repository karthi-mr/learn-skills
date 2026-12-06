import { useState } from 'react'
import { motion } from 'framer-motion'
import { Link, useLocation } from 'react-router'
import canvasConfetti from 'canvas-confetti'
import { api } from '../api'
import UnlockDialog from './UnlockDialog'
import { Atom, Binary, BookOpen, Compass, Terminal, Brain, ChevronRight, Cloud, Code2, Database, FlaskConical, Gauge, Layers, Lock, Rocket, Server, ShieldCheck, Trophy, Zap, AlertTriangle, Table2, BarChart3, Filter, Sigma, Search, Users, Wand2, LayoutDashboard, Shield, Network, KeyRound, Siren, Globe, Flame, Target, GraduationCap, Timer, Award, Palette, LayoutGrid, Image as ImageIcon, TextCursorInput, Type as TypeIcon, Smartphone, Sparkles, Accessibility, FileCode2, Columns3, Box, Heading1, MapPinOff, RotateCw, Braces, Repeat, SquareFunction, List, Boxes, Bug, Clock, Package, MousePointerClick, Puzzle } from 'lucide-react'

export const ICONS = {
  rocket: Rocket, 'shield-check': ShieldCheck, layers: Layers, database: Database, lock: Lock, server: Server,
  zap: Zap, book: BookOpen, flask: FlaskConical, gauge: Gauge, brain: Brain, cloud: Cloud, trophy: Trophy, code: Code2, binary: Binary, terminal: Terminal, atom: Atom, compass: Compass,
  table: Table2, chart: BarChart3, filter: Filter, sigma: Sigma, search: Search, users: Users, wand: Wand2, dashboard: LayoutDashboard,
  shield: Shield, network: Network, key: KeyRound, siren: Siren, globe: Globe,
  flame: Flame, target: Target, graduation: GraduationCap, timer: Timer, award: Award,
  palette: Palette, 'layout-grid': LayoutGrid, image: ImageIcon, 'form-input': TextCursorInput, type: TypeIcon, smartphone: Smartphone,
  sparkles: Sparkles, accessibility: Accessibility, 'file-code': FileCode2, columns: Columns3, box: Box, heading: Heading1,
  braces: Braces, repeat: Repeat, function: SquareFunction, list: List, boxes: Boxes, bug: Bug, clock: Clock, package: Package, pointer: MousePointerClick, puzzle: Puzzle,
}

export function Icon({ name, size = 22, ...rest }) {
  const C = ICONS[name] || BookOpen
  return <C size={size} {...rest} />
}

export function Page({ children, className = '' }) {
  return (
    <motion.div
      className={`page ${className}`}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.15, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  )
}

export function ProgressRing({ percent = 0, size = 64, stroke = 6, color = 'var(--accent)', label, sub }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const offset = c - (Math.min(100, Math.max(0, percent)) / 100) * c
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--ring-track)" strokeWidth={stroke} fill="none" />
        <motion.circle
          cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none"
          strokeLinecap="round" strokeDasharray={c}
          initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: offset }}
          transition={{ duration: 1.1, ease: 'easeOut' }}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="ring-label">
        <strong style={{ fontSize: size > 100 ? 30 : 14 }}>{label ?? `${percent}%`}</strong>
        {sub && <span>{sub}</span>}
      </div>
    </div>
  )
}

export function Bar({ percent, color = 'var(--accent)' }) {
  return (
    <div className="bar">
      <motion.div className="bar-fill" style={{ background: color }} initial={{ width: 0 }} animate={{ width: `${percent}%` }} transition={{ duration: 0.9, ease: 'easeOut' }} />
    </div>
  )
}

export function FullPageLoader() {
  return (
    <div className="full-loader">
      <div className="spinner" />
    </div>
  )
}

// Placeholder shapes in the layout of a typical page while its data loads (instead of a lone spinner).
export function Loader({ variant = 'page' }) {
  if (variant === 'inline') return <div className="loader-wrap"><div className="spinner" /></div>
  return (
    <div className="skeleton-page" aria-busy="true" aria-live="polite">
      <span className="visually-hidden">Loading…</span>
      <div className="sk sk-crumb" />
      <div className="sk sk-title" />
      <div className="sk sk-line" />
      <div className="sk sk-line short" />
      <div className="sk-grid">
        <div className="sk sk-card" /><div className="sk sk-card" /><div className="sk sk-card" />
      </div>
      <div className="sk sk-line" />
      <div className="sk sk-line" />
      <div className="sk sk-line short" />
    </div>
  )
}

export function ErrorState({ error, back }) {
  if (error?.status === 404) return <NotFound message={error.message} />
  if (error?.status === 403 && /^Enroll in /.test(error?.message || '')) return <EnrollPrompt message={error.message} />
  if (error?.status === 402) return <PaywallPrompt message={error.message} />
  const locked = error?.status === 403
  return (
    <Page>
      <div className="card empty-state">
        <div className={`empty-icon ${locked ? 'locked' : ''}`}>{locked ? <Lock size={34} /> : <AlertTriangle size={34} />}</div>
        <h2>{locked ? 'Locked for now' : 'Something went wrong'}</h2>
        <p className="muted">{error?.message}</p>
        <div className="row gap-sm wrap empty-actions">
          {back && <Link className="btn btn-primary" to={back}>Go back</Link>}
          {!locked && <button type="button" className="btn btn-ghost" onClick={() => window.location.reload()}><RotateCw size={15} /> Try again</button>}
        </div>
      </div>
    </Page>
  )
}

/** Past module 1 of a course that isn't unlocked yet: unlock it right here (pay, XP or coupon) and carry on. */
function PaywallPrompt({ message }) {
  const { pathname } = useLocation()
  const topic = pathname.split('/')[2]
  const [open, setOpen] = useState(false)
  const [unlocked, setUnlocked] = useState(false)
  return (
    <Page>
      <div className="card empty-state">
        <div className="empty-icon locked"><Lock size={34} /></div>
        <h2>Unlock the full course</h2>
        <p className="muted">{message}</p>
        <div className="row gap-sm wrap empty-actions">
          <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}><Lock size={16} /> Unlock the course</button>
          <Link className="btn btn-ghost" to={`/learn/${topic}`}>See the course page</Link>
        </div>
      </div>
      {open && <UnlockDialog topic={topic} onClose={() => { setOpen(false); if (unlocked) window.location.reload() }} onUnlocked={() => setUnlocked(true)} />}
    </Page>
  )
}

/** Opening a lesson, quiz, test or project of a course you haven't enrolled in: enroll right here and carry on. */
function EnrollPrompt({ message }) {
  const { pathname } = useLocation()
  const topic = pathname.split('/')[2]
  const title = /^Enroll in (.+?) to start/.exec(message)?.[1] || 'this course'
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const go = async () => {
    setBusy(true); setErr('')
    try { await api.enroll(topic); window.dispatchEvent(new Event('skillforge:progress')); window.location.reload() }
    catch (e) { setErr(e.message); setBusy(false) }
  }
  return (
    <Page>
      <div className="card empty-state">
        <div className="empty-icon"><GraduationCap size={34} /></div>
        <h2>Enroll in {title} to start learning</h2>
        <p className="muted">Lessons, quizzes and projects open once you've enrolled in the course. It's free, and you can leave at any time — your progress is kept.</p>
        {err && <div className="form-error">{err}</div>}
        <div className="row gap-sm wrap empty-actions">
          <button type="button" className="btn btn-primary" onClick={go} disabled={busy}><GraduationCap size={16} /> Enroll in {title}</button>
          <Link className="btn btn-ghost" to={`/learn/${topic}`}>See the course page</Link>
        </div>
      </div>
    </Page>
  )
}

const pretty = (slug) => slug.replace(/-/g, ' ')

/**
 * A friendly "not found": what's missing (lesson, module, topic or page), and where to go instead — the module or topic
 * it would belong to, a search for the words in the address, the dashboard. `message` is the server's ("Section 'x'
 * not found" / "Module …" / "Topic …"); without one (an unknown address) it's a page.
 */
export function NotFound({ message = '' }) {
  const { pathname } = useLocation()
  const [, root, topic, module, section] = pathname.split('/')
  const learn = root === 'learn'
  const what = /^Topic/.test(message) ? 'topic' : /^Module/.test(message) ? 'module' : /^Section|lesson/i.test(message) ? 'lesson' : 'page'
  const last = decodeURIComponent((section && section !== 'quiz' ? section : module || topic || pathname.split('/').filter(Boolean).pop() || '') || '')
  const words = pretty(last).trim()
  return (
    <Page>
      <div className="card empty-state not-found">
        <div className="empty-icon"><MapPinOff size={34} /></div>
        <h2>We couldn’t find that {what}</h2>
        <p className="muted">The link may be mistyped, or the {what} was renamed or moved.{words ? <> Here are some ways to find “{words}”:</> : ''}</p>
        <div className="row gap-sm wrap empty-actions">
          {words && <Link className="btn btn-primary" to={`/search?q=${encodeURIComponent(words)}`}><Search size={15} /> Search for “{words}”</Link>}
          {learn && what === 'lesson' && module && <Link className="btn btn-ghost" to={`/learn/${topic}/${module}`}><BookOpen size={15} /> This module’s lessons</Link>}
          {learn && (what === 'lesson' || what === 'module') && topic && <Link className="btn btn-ghost" to={`/learn/${topic}`}><Compass size={15} /> The {pretty(topic)} topic</Link>}
          {(!learn || what === 'topic') && <Link className="btn btn-ghost" to="/topics"><Compass size={15} /> All topics</Link>}
          <Link className="btn btn-ghost" to="/"><LayoutDashboard size={15} /> Dashboard</Link>
        </div>
      </div>
    </Page>
  )
}

export function Crumbs({ items }) {
  return (
    <nav className="crumbs">
      {items.map((it, i) => (
        <span key={i} className="crumb">
          {it.to ? <Link to={it.to}>{it.label}</Link> : <span>{it.label}</span>}
          {i < items.length - 1 && <ChevronRight size={14} />}
        </span>
      ))}
    </nav>
  )
}

// Drawn on the page itself: the library's default runs in a worker made from a blob: URL, which the Content-Security-
// Policy (script-src 'self') rightly blocks.
const confetti = canvasConfetti.create(null, { resize: true, useWorker: false })

export function celebrate(big = false) {
  const colors = ['#00c9a7', '#7c5cff', '#ffc43d', '#ff4d8d', '#3d9bff']
  confetti({ particleCount: big ? 220 : 120, spread: big ? 110 : 80, origin: { y: 0.6 }, colors })
  if (big) {
    setTimeout(() => confetti({ particleCount: 120, angle: 60, spread: 70, origin: { x: 0 }, colors }), 250)
    setTimeout(() => confetti({ particleCount: 120, angle: 120, spread: 70, origin: { x: 1 }, colors }), 400)
  }
}
