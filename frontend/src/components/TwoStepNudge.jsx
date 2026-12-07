// "Turn on two-step sign-in" — a quiet banner under the top bar for accounts without it. Learners can hide it for 30 days;
// for an admin account it says why it matters more and only hides until the next visit.
import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { ShieldCheck, X } from 'lucide-react'

const DAYS = 30
const key = (user) => `skillforge.twoStepNudge.${user.id}`
function hiddenNow(user) {
  try {
    if (user.is_admin) return sessionStorage.getItem(key(user)) === '1'
    const until = Number(localStorage.getItem(key(user)) || 0)
    return until > Date.now()
  } catch { return false }
}

export default function TwoStepNudge({ user }) {
  const [hide, setHide] = useState(() => (user ? hiddenNow(user) : true))
  const { pathname } = useLocation()
  // after the email banner (one at a time), and not on the Account page, where the setting itself is
  if (!user || user.two_factor || user.email_verified === false || hide || pathname === '/account') return null
  const later = () => {
    try {
      if (user.is_admin) sessionStorage.setItem(key(user), '1')
      else localStorage.setItem(key(user), String(Date.now() + DAYS * 86_400_000))
    } catch { /* ignore */ }
    setHide(true)
  }
  return (
    <div className={`verify-banner twostep-nudge${user.is_admin ? ' admin' : ''}`} role="status">
      <ShieldCheck size={17} aria-hidden />
      <span className="grow">
        {user.is_admin
          ? <><strong>Your admin account has no two-step sign-in.</strong> Anyone with its password can change courses, prices and accounts.</>
          : <>Protect your progress and certificates: turn on two-step sign-in, so a stolen password isn't enough.</>}
      </span>
      <Link className="btn btn-primary btn-sm" to="/account#two-step">Turn it on</Link>
      <button type="button" className="icon-btn" onClick={later} title={user.is_admin ? 'Hide until next time' : `Hide for ${DAYS} days`}
        aria-label={user.is_admin ? 'Hide until next time' : `Hide for ${DAYS} days`}><X size={16} /></button>
    </div>
  )
}
