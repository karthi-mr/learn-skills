import { motion } from 'framer-motion'
import { Link } from 'react-router-dom'
import confetti from 'canvas-confetti'
import { Atom, Binary, BookOpen, Compass, Terminal, Brain, ChevronRight, Cloud, Code2, Database, FlaskConical, Gauge, Layers, Lock, Rocket, Server, ShieldCheck, Trophy, Zap, AlertTriangle, Table2, BarChart3, Filter, Sigma, Search, Users, Wand2, LayoutDashboard, Shield, Network, KeyRound, Siren, Globe, Flame, Target, GraduationCap, Timer, Award, Palette, LayoutGrid, Image as ImageIcon, TextCursorInput, Type as TypeIcon, Smartphone, Sparkles, Accessibility, FileCode2, Columns3, Box, Heading1 } from 'lucide-react'

const ICONS = {
  rocket: Rocket, 'shield-check': ShieldCheck, layers: Layers, database: Database, lock: Lock, server: Server,
  zap: Zap, book: BookOpen, flask: FlaskConical, gauge: Gauge, brain: Brain, cloud: Cloud, trophy: Trophy, code: Code2, binary: Binary, terminal: Terminal, atom: Atom, compass: Compass,
  table: Table2, chart: BarChart3, filter: Filter, sigma: Sigma, search: Search, users: Users, wand: Wand2, dashboard: LayoutDashboard,
  shield: Shield, network: Network, key: KeyRound, siren: Siren, globe: Globe,
  flame: Flame, target: Target, graduation: GraduationCap, timer: Timer, award: Award,
  palette: Palette, 'layout-grid': LayoutGrid, image: ImageIcon, 'form-input': TextCursorInput, type: TypeIcon, smartphone: Smartphone,
  sparkles: Sparkles, accessibility: Accessibility, 'file-code': FileCode2, columns: Columns3, box: Box, heading: Heading1,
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
  const locked = error?.status === 403
  return (
    <Page>
      <div className="card empty-state">
        <div className={`empty-icon ${locked ? 'locked' : ''}`}>{locked ? <Lock size={34} /> : <AlertTriangle size={34} />}</div>
        <h2>{locked ? 'Locked for now' : 'Something went wrong'}</h2>
        <p className="muted">{error?.message}</p>
        {back && <Link className="btn btn-primary" to={back}>Go back</Link>}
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

export function celebrate(big = false) {
  const colors = ['#00c9a7', '#7c5cff', '#ffc43d', '#ff4d8d', '#3d9bff']
  confetti({ particleCount: big ? 220 : 120, spread: big ? 110 : 80, origin: { y: 0.6 }, colors })
  if (big) {
    setTimeout(() => confetti({ particleCount: 120, angle: 60, spread: 70, origin: { x: 0 }, colors }), 250)
    setTimeout(() => confetti({ particleCount: 120, angle: 120, spread: 70, origin: { x: 1 }, colors }), 400)
  }
}
