import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Award, Download, KeyRound, Loader2, ShieldAlert, Trash2, UserRound } from 'lucide-react'
import { api } from '../api'
import { useAuth } from '../auth'
import { Page } from '../components/ui'

function Status({ state }) {
  if (!state) return null
  return <div className={state.ok ? 'form-ok' : 'form-error'}>{state.text}</div>
}

function useAction() {
  const [busy, setBusy] = useState(false)
  const [state, setState] = useState(null)
  const run = async (fn, okText) => {
    setBusy(true); setState(null)
    try { await fn(); if (okText) setState({ ok: true, text: okText }) } catch (e) { setState({ ok: false, text: e.message }) } finally { setBusy(false) }
  }
  return { busy, state, run, setState }
}

function Profile() {
  const { user, setUser } = useAuth()
  const [name, setName] = useState(user.name)
  const a = useAction()
  return (
    <section className="card account-card">
      <h2><UserRound size={18} /> Profile</h2>
      <form className="form" onSubmit={(e) => { e.preventDefault(); a.run(async () => setUser(await api.updateProfile(name)), 'Saved.') }}>
        <label><span>Name <em className="muted">— shown on your certificates</em></span><input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} required /></label>
        <label><span>Email</span><input value={user.email} disabled /></label>
        <Status state={a.state} />
        <button className="btn btn-primary" disabled={a.busy || !name.trim() || name.trim() === user.name}>{a.busy && <Loader2 size={16} className="spin" />} Save name</button>
      </form>
    </section>
  )
}

function Password() {
  const { acceptToken } = useAuth()
  const [f, setF] = useState({ current: '', next: '', again: '' })
  const a = useAction()
  const submit = (e) => {
    e.preventDefault()
    if (f.next !== f.again) { a.setState({ ok: false, text: "The new passwords don't match" }); return }
    a.run(async () => { acceptToken(await api.changePassword(f.current, f.next)); setF({ current: '', next: '', again: '' }) },
      'Password changed. Other devices have been signed out.')
  }
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  return (
    <section className="card account-card">
      <h2><KeyRound size={18} /> Change password</h2>
      <form className="form" onSubmit={submit}>
        <label><span>Current password</span><input type="password" autoComplete="current-password" value={f.current} onChange={set('current')} required /></label>
        <label><span>New password</span><input type="password" autoComplete="new-password" minLength={8} value={f.next} onChange={set('next')} required placeholder="At least 8 characters" /></label>
        <label><span>Repeat new password</span><input type="password" autoComplete="new-password" minLength={8} value={f.again} onChange={set('again')} required /></label>
        <Status state={a.state} />
        <button className="btn btn-primary" disabled={a.busy}>{a.busy && <Loader2 size={16} className="spin" />} Change password</button>
      </form>
    </section>
  )
}

function Certificates() {
  const [certs, setCerts] = useState(null)
  useEffect(() => { api.certificates().then(setCerts).catch(() => setCerts([])) }, [])
  return (
    <section className="card account-card">
      <h2><Award size={18} /> Certificates</h2>
      {!certs ? <Loader2 size={18} className="spin" /> : certs.length === 0 ? (
        <p className="muted">Complete every module of a track and pass its final exam to earn a certificate.</p>
      ) : (
        <ul className="cert-list">
          {certs.map((c) => (
            <li key={c.code}>
              <Link to={`/certificate/${c.code}`}><strong>{c.topic.title}</strong></Link>
              <span className="muted small">exam {c.exam_score}/{c.exam_total} · {new Date(c.issued_at).toLocaleDateString()}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function ExportData() {
  const a = useAction()
  const download = () => a.run(async () => {
    const data = await api.exportData()
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    const link = Object.assign(document.createElement('a'), { href: url, download: `skillforge-export-${new Date().toISOString().slice(0, 10)}.json` })
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }, 'Your export has been downloaded.')
  return (
    <section className="card account-card">
      <h2><Download size={18} /> Download your data</h2>
      <p className="muted">One JSON file with everything SkillForge stores about you: profile, quiz and test attempts, project results, notes, bookmarks, pins and certificates.</p>
      <Status state={a.state} />
      <button className="btn btn-ghost" onClick={download} disabled={a.busy}>{a.busy ? <Loader2 size={16} className="spin" /> : <Download size={16} />} Download my data</button>
    </section>
  )
}

function DeleteAccount() {
  const { logout } = useAuth()
  const navigate = useNavigate()
  const [f, setF] = useState({ password: '', confirm: '' })
  const a = useAction()
  const submit = (e) => {
    e.preventDefault()
    a.run(async () => { await api.deleteAccount(f.password); logout(); navigate('/login', { replace: true }) })
  }
  return (
    <section className="card account-card danger-zone">
      <h2><ShieldAlert size={18} /> Delete account</h2>
      <p className="muted">This permanently deletes your account and all your progress, notes and certificates (their share links stop working). It can't be undone — download your data first if you want a copy.</p>
      <form className="form" onSubmit={submit}>
        <label><span>Password</span><input type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></label>
        <label><span>Type <code>DELETE</code> to confirm</span><input value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} required /></label>
        <Status state={a.state} />
        <button className="btn btn-danger" disabled={a.busy || f.confirm !== 'DELETE' || !f.password}>{a.busy ? <Loader2 size={16} className="spin" /> : <Trash2 size={16} />} Delete my account forever</button>
      </form>
    </section>
  )
}

export default function AccountPage() {
  return (
    <Page>
      <p className="eyebrow">Account</p>
      <h1 className="page-title">Your account</h1>
      <div className="account-grid">
        <Profile />
        <Password />
        <Certificates />
        <ExportData />
        <DeleteAccount />
      </div>
    </Page>
  )
}
