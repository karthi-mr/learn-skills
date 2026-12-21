import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import { motion } from 'framer-motion'
import { ArrowRight, Brain, Fingerprint, FlaskConical, Loader2, Lock, Trophy } from 'lucide-react'
import { api } from '../api'
import { useAuth } from '../auth'
import ThemeSwitch from '../components/ThemeSwitch'
import LegalLinks from '../components/LegalLinks'
import { APP_VERSION } from '../version'
import { cancelled, getPasskey, passkeysSupported } from '../passkeys'

const FEATURES = [
  { icon: Brain, title: 'Interactive lessons', text: 'Live code playgrounds, flashcards, step-throughs and instant knowledge checks.' },
  { icon: Trophy, title: 'Scored quizzes', text: 'Every section ends with a scored quiz. Get 70% or more to unlock the next one.' },
  { icon: FlaskConical, title: 'Auto-graded projects', text: 'Upload your code — we run hidden tests and real requests against it and score it out of 100.' },
  { icon: Lock, title: 'Mastery-based path', text: 'Modules unlock only when you have truly mastered the previous one.' },
]

export default function AuthPage() {
  const { user, login, register, acceptToken } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  // ?ref=CODE (an invite link) opens sign-up with the friend's code filled in; it's remembered for this browser
  const refParam = new URLSearchParams(location.search).get('ref')?.trim().slice(0, 40) || ''
  if (refParam) { try { localStorage.setItem('sf-referral', refParam) } catch { /* private mode */ } }
  const savedRef = refParam || (() => { try { return localStorage.getItem('sf-referral') || '' } catch { return '' } })()
  const [mode, setMode] = useState(location.state?.signup || refParam ? 'register' : 'login')
  const [form, setForm] = useState({ name: '', email: '', password: '', code: '', adult: false, referral: savedRef })
  const [showRef, setShowRef] = useState(!!savedRef)
  const [needCode, setNeedCode] = useState(false)          // two-step sign-in: the password was right, now the code
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(location.state?.notice || '')

  if (user) return <Navigate to={location.state?.from || '/'} replace />

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const withPasskey = async () => {
    setError(''); setBusy(true)
    try {
      const credential = await getPasskey(await api.passkeyLoginOptions())
      acceptToken(await api.passkeyLogin(credential))
      navigate(location.state?.from || '/', { replace: true })
    } catch (err) {
      if (!cancelled(err)) setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  const submit = async (e) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      if (mode === 'forgot') { setSent((await api.forgotPassword(form.email)).detail); return }
      if (mode === 'login') await login(form.email, form.password, needCode ? form.code : undefined)
      else {
        const res = await register(form.name, form.email, form.password, form.adult, form.referral.trim())
        try { localStorage.removeItem('sf-referral') } catch { /* private mode */ }
        if (res?.pending) { setSent(res.detail); setMode('login'); return }     // the server asks to confirm the email first
      }
      navigate(location.state?.from || '/', { replace: true })
    } catch (err) {
      if (err.body?.two_factor_required && mode === 'login') {
        setError(needCode ? err.message : '')
        setNeedCode(true)
        setForm((f) => ({ ...f, code: '' }))
      } else setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth">
      <div className="bg-blobs" aria-hidden><span className="blob b1" /><span className="blob b2" /><span className="blob b3" /></div>
      <div className="auth-corner">
        <ThemeSwitch />
        <span className="version-badge" title={`SkillForge version ${APP_VERSION}`}>v{APP_VERSION}</span>
      </div>
      <motion.section className="auth-hero" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5 }}>
        <div className="brand big"><span className="brand-mark">⚡</span><span>Skill<span className="grad-text">Forge</span></span></div>
        <h1 className="hero-title">Stop reading.<br /><span className="grad-text">Start building.</span></h1>
        <p className="hero-sub">An interactive learning platform where every concept is something you run, test and ship.</p>
        <Link className="catalog-link" to="/courses">Browse all the courses — module 1 of each is free <ArrowRight size={16} /></Link>
        <div className="feature-grid">
          {FEATURES.map((f, i) => (
            <motion.div key={f.title} className="feature" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.08 }}>
              <div className="feature-icon"><f.icon size={20} /></div>
              <div><strong>{f.title}</strong><p>{f.text}</p></div>
            </motion.div>
          ))}
        </div>
      </motion.section>

      <motion.section className="auth-card card" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.1 }}>
        <div className="seg">
          <button className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')} type="button">Log in</button>
          <button className={mode === 'register' ? 'on' : ''} onClick={() => { setMode('register'); setNeedCode(false) }} type="button">Create account</button>
        </div>
        {mode === 'forgot' ? (
          <>
            <h2>Forgot your password? 🔑</h2>
            <p className="muted">Enter your account's email and we'll send you a link to choose a new password.</p>
            {sent ? (
              <div className="form-ok">{sent} <span className="muted small">No email? Ask whoever runs this SkillForge server — the link is also written to its log.</span></div>
            ) : (
              <form onSubmit={submit} className="form">
                <label><span>Email</span><input type="email" value={form.email} onChange={set('email')} placeholder="you@example.com" required autoFocus /></label>
                {error && <div className="form-error">{error}</div>}
                <button className="btn btn-primary btn-lg" disabled={busy}>{busy && <Loader2 size={18} className="spin" />} Send reset link</button>
              </form>
            )}
            <button type="button" className="link-btn mt" onClick={() => { setMode('login'); setSent(''); setError('') }}>← Back to log in</button>
          </>
        ) : (<>
        <h2>{mode === 'login' ? 'Welcome back 👋' : 'Start your journey 🚀'}</h2>
        <p className="muted">{mode === 'login' ? 'Pick up right where you left off.' : 'Free, forever. Your progress is saved automatically.'}</p>
        <form onSubmit={submit} className="form">
          {mode === 'register' && (
            <label><span>Name</span><input value={form.name} onChange={set('name')} placeholder="Ada Lovelace" required /></label>
          )}
          <label><span>Email</span><input type="email" value={form.email} onChange={set('email')} placeholder="you@example.com" required /></label>
          <label><span>Password</span><input type="password" value={form.password} onChange={set('password')} placeholder={mode === 'register' ? 'At least 8 characters' : 'Your password'} minLength={mode === 'register' ? 8 : undefined}
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'} required /></label>
          {mode === 'login' && needCode && (
            <label><span>Code from your authenticator app</span><input value={form.code} onChange={set('code')}
              autoComplete="one-time-code" placeholder="123456" maxLength={12} required autoFocus />
              <span className="muted small">Lost your phone? Enter one of your recovery codes instead.</span></label>
          )}
          {mode === 'register' && (showRef ? (
            <label><span>Invite code <span className="muted">(optional)</span></span>
              <input value={form.referral} onChange={set('referral')} placeholder="ASHA7K2M" maxLength={40} autoComplete="off" spellCheck={false} />
              {form.referral && <span className="muted small">Your friend&apos;s invite gives you a discount on your first course or pass.</span>}</label>
          ) : (
            <button type="button" className="link-btn auth-ref-toggle" onClick={() => setShowRef(true)}>Have an invite code?</button>
          ))}
          {mode === 'register' && (
            <label className="auth-consent">
              <input type="checkbox" checked={form.adult} onChange={(e) => setForm((f) => ({ ...f, adult: e.target.checked }))} required />
              <span>I&apos;m <strong>18 or older</strong> and I agree to the{' '}
                <a href="/terms" target="_blank" rel="noopener">Terms of Service</a> and{' '}
                <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.</span>
            </label>
          )}
          {sent && mode === 'login' && <div className="form-ok">{sent}</div>}
          {error && <div className="form-error">{error}</div>}
          <button className="btn btn-primary btn-lg" disabled={busy}>
            {busy && <Loader2 size={18} className="spin" />} {mode === 'login' ? 'Log in' : 'Create account'}
          </button>
          {mode === 'login' && <button type="button" className="link-btn" onClick={() => { setMode('forgot'); setError('') }}>Forgot password?</button>}
        </form>
        {mode === 'login' && !needCode && passkeysSupported() && (<>
          <div className="auth-or" aria-hidden><span>or</span></div>
          <button type="button" className="btn btn-ghost btn-lg auth-passkey" onClick={withPasskey} disabled={busy}><Fingerprint size={18} /> Sign in with a passkey</button>
        </>)}
        </>)}
      </motion.section>
      <LegalLinks className="auth-legal-links" />
    </div>
  )
}
