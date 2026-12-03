// Opened from the confirm-your-email message (/verify-email#token=…). Works signed in or not — the link may be
// opened on another device; when you're signed in here, the banner goes away at once.
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { CheckCircle2, Loader2, MailWarning } from 'lucide-react'
import { api, tokenStore } from '../api'
import { useAuth } from '../auth'
import ThemeSwitch from '../components/ThemeSwitch'

// The token arrives in the URL fragment (#token=…) so it never reaches server logs or Referer headers.
const tokenFromHash = () => new URLSearchParams(window.location.hash.slice(1)).get('token') || ''

export default function VerifyEmailPage() {
  const { user, setUser } = useAuth()
  const [state, setState] = useState(() => (tokenFromHash() ? { busy: true } : { error: 'This page needs the link from your confirmation email.' }))
  const sent = useRef(false)

  useEffect(() => {
    const token = tokenFromHash()
    if (!token || sent.current) return
    sent.current = true                                    // once, even when React runs effects twice in development
    api.verifyEmail(token)
      .then((r) => {
        setState({ done: r.detail, email: r.email })
        window.history.replaceState(null, '', '/verify-email')
        if (tokenStore.get()) api.me().then(setUser).catch(() => {})
      })
      .catch((err) => setState({ error: err.message }))
  }, [setUser])

  return (
    <div className="auth auth-single">
      <div className="bg-blobs" aria-hidden><span className="blob b1" /><span className="blob b2" /><span className="blob b3" /></div>
      <div className="auth-corner"><ThemeSwitch /></div>
      <section className="auth-card card verify-card">
        <div className="brand"><span className="brand-mark">⚡</span><span>Skill<span className="grad-text">Forge</span></span></div>
        {state.busy && <h2><Loader2 size={22} className="spin" /> Confirming your email…</h2>}
        {state.done && (
          <>
            <h2><CheckCircle2 size={22} className="verify-ok" /> Email confirmed</h2>
            <p className="muted">{state.email} is confirmed. Thank you!</p>
          </>
        )}
        {state.error && (
          <>
            <h2><MailWarning size={22} /> Couldn't confirm</h2>
            <p className="form-error">{state.error}</p>
            <p className="muted small">Sign in and use <strong>Resend email</strong> in the banner at the top for a new link.</p>
          </>
        )}
        <Link to={user ? '/' : '/login'} className="btn btn-primary mt">{user ? 'Go to your dashboard' : 'Log in'}</Link>
      </section>
    </div>
  )
}
