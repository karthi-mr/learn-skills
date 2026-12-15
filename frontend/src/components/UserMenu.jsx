// The avatar menu (top bar): who's signed in, Account, Certificates, the colour theme and Log out — so the top bar
// keeps room for the navigation and search. Esc or a click outside closes it; ↑ / ↓ move between the items.
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Award, Compass, LogOut, ShieldCheck, Sparkles, UserRound } from 'lucide-react'
import { api } from '../api'
import { useAuth } from '../auth'
import ThemeSwitch from './ThemeSwitch'
import { whatsNewUnseen } from '../lib/whatsNew'

export default function UserMenu({ user, onLogout }) {
  const [open, setOpen] = useState(false)
  const [unseen, setUnseen] = useState(whatsNewUnseen)
  useEffect(() => {
    const update = () => setUnseen(whatsNewUnseen())
    window.addEventListener('sf-whats-new-seen', update)
    window.addEventListener('storage', update)
    return () => { window.removeEventListener('sf-whats-new-seen', update); window.removeEventListener('storage', update) }
  }, [])
  const box = useRef(null)
  const menu = useRef(null)
  const navigate = useNavigate()
  const { setUser } = useAuth()
  const takeTour = () => {
    setUser((u) => (u ? { ...u, tour_seen: false } : u))
    api.setTour(false).catch(() => {})
    navigate('/')
  }

  useEffect(() => {
    if (!open) return undefined
    const away = (e) => { if (!box.current?.contains(e.target)) setOpen(false) }
    const key = (e) => {
      if (e.key === 'Escape') { setOpen(false); box.current?.querySelector('.avatar')?.focus() }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const items = [...menu.current.querySelectorAll('[role="menuitem"], .theme-switch button')]
        const i = items.indexOf(document.activeElement)
        const next = items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]
        if (next) { e.preventDefault(); next.focus() }
      }
    }
    document.addEventListener('mousedown', away)
    window.addEventListener('keydown', key)
    setTimeout(() => menu.current?.querySelector('[role="menuitem"]')?.focus(), 0)
    return () => { document.removeEventListener('mousedown', away); window.removeEventListener('keydown', key) }
  }, [open])

  const initial = user?.name?.[0]?.toUpperCase() || '?'
  return (
    <div className="user-menu" ref={box}>
      <button type="button" className="avatar" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}
        title={`${user?.name || ''} · account, theme, log out`} aria-label="Your account menu">{initial}
        {unseen && <span className="wn-dot wn-dot-avatar" aria-hidden />}</button>
      {open && (
        <div className="user-menu-pop card" role="menu" aria-label="Your account" ref={menu}>
          <div className="um-who">
            <span className="avatar um-avatar" aria-hidden>{initial}</span>
            <span className="grow"><strong>{user?.name}</strong><span className="muted small">{user?.email}</span></span>
          </div>
          <Link to="/account" role="menuitem" className="um-item" onClick={() => setOpen(false)}><UserRound size={15} /> Account settings</Link>
          <Link to="/account#certificates" role="menuitem" className="um-item" onClick={() => setOpen(false)}><Award size={15} /> Certificates</Link>
          {user?.is_admin && <Link to="/admin" role="menuitem" className="um-item" onClick={() => setOpen(false)}><ShieldCheck size={15} /> Admin</Link>}
          <button type="button" role="menuitem" className="um-item" onClick={() => { setOpen(false); takeTour() }}><Compass size={15} /> Take the tour</button>
          <Link to="/whats-new" role="menuitem" className="um-item" onClick={() => setOpen(false)}><Sparkles size={15} /> What&apos;s new
            {unseen && <span className="wn-dot" aria-label="new version" />}</Link>
          <div className="um-theme"><span className="muted small">Theme</span><ThemeSwitch /></div>
          <button type="button" role="menuitem" className="um-item um-logout" onClick={() => { setOpen(false); onLogout() }}><LogOut size={15} /> Log out</button>
        </div>
      )}
    </div>
  )
}
