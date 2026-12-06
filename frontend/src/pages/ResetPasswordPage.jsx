import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { KeyRound, Loader2 } from 'lucide-react'
import { api } from '../api'
import { useAuth } from '../auth'
import ThemeSwitch from '../components/ThemeSwitch'

// The token arrives in the URL fragment (#token=…) so it never reaches server logs or Referer headers.
const tokenFromHash = () => new URLSearchParams(window.location.hash.slice(1)).get('token') || ''

export default function ResetPasswordPage() {
  const { acceptToken } = useAuth()
  const navigate = useNavigate()
  const [token] = useState(tokenFromHash)
  const [pw, setPw] = useState({ a: '', b: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (pw.a !== pw.b) { setError("The two passwords don't match"); return }
    setBusy(true); setError('')
    try {
      const res = await api.resetPassword(token, pw.a)
      window.history.replaceState(null, '', '/reset-password')
      if (res.two_factor_required) { navigate('/login', { replace: true, state: { notice: res.detail } }); return }   // still needs the code
      acceptToken(res)
      navigate('/', { replace: true })
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  return (
    <div className="auth auth-single">
      <div className="bg-blobs" aria-hidden><span className="blob b1" /><span className="blob b2" /><span className="blob b3" /></div>
      <div className="auth-corner"><ThemeSwitch /></div>
      <section className="auth-card card">
        <div className="brand"><span className="brand-mark">⚡</span><span>Skill<span className="grad-text">Forge</span></span></div>
        <h2><KeyRound size={22} /> Choose a new password</h2>
        {!token ? (
          <p className="form-error">This page needs the link from your reset email. <Link to="/login">Ask for a new one</Link>.</p>
        ) : (
          <form onSubmit={submit} className="form">
            <label><span>New password</span><input type="password" value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} minLength={8} required autoFocus placeholder="At least 8 characters" /></label>
            <label><span>Repeat it</span><input type="password" value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} minLength={8} required /></label>
            {error && <div className="form-error">{error}</div>}
            <button className="btn btn-primary btn-lg" disabled={busy}>{busy && <Loader2 size={18} className="spin" />} Save and log in</button>
            <p className="muted small">Saving signs out every other device that's logged in to this account.</p>
          </form>
        )}
        <Link to="/login" className="link-btn mt">← Back to log in</Link>
      </section>
    </div>
  )
}
