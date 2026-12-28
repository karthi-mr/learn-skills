import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Award, Check, Copy, Crown, Download, Fingerprint, Gift, Mail, Receipt, FileText, KeyRound, Laptop, Loader2, LogOut, ShieldAlert, ShieldCheck, Trash2, Upload, UserRound } from 'lucide-react'
import { confirmDialog } from '../components/Dialog'
import { api } from '../api'
import { useAuth } from '../auth'
import { SectionTabs } from '../components/PageTabs'
import PublicProfileCard from '../components/PublicProfileCard'
import { Page } from '../components/ui'
import { PATHS, chosenPath } from '../lib/paths'
import { openCertificate } from '../components/CertificateModal'
import { rupees, xpText } from '../components/UnlockDialog'
import { cancelled, createPasskey, passkeysNeedName, passkeysSupported } from '../passkeys'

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

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

function Emails() {
  const { user, setUser } = useAuth()
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const toggle = async (on) => {
    setBusy(true); setError('')
    setUser((u) => ({ ...u, weekly_email: on }))           // the switch moves at once; the server's answer follows
    try { setUser(await api.setWeeklyEmail(on)) } catch (e) { setUser((u) => ({ ...u, weekly_email: !on })); setError(e.message) } finally { setBusy(false) }
  }
  const show = async () => {
    if (preview) { setPreview(null); return }
    try { setPreview(await api.weeklyEmailPreview()) } catch (e) { setError(e.message) }
  }
  return (
    <section className="card account-card" id="emails">
      <h2><Mail size={18} /> Emails</h2>
      <label className="switch-row">
        <input type="checkbox" checked={!!user.weekly_email} disabled={busy} onChange={(e) => toggle(e.target.checked)} />
        <span><strong>Weekly progress email</strong><span className="muted small"> — lessons finished, time studied, your streak and the next lesson to open. Sent once a week while you're studying.</span></span>
      </label>
      {!user.email_verified && <p className="muted small">Verify your email address to get it.</p>}
      {error && <p className="error">{error}</p>}
      <button type="button" className="link-btn" onClick={show}>{preview ? 'Hide the example' : "See this week's email"}</button>
      {preview && (
        <div className="email-preview">
          <p className="muted small">Goes out on {WEEKDAYS[preview.weekday] || 'Mondays'}s{!preview.smtp ? ' — but this server has no email set up yet, so nothing is sent' : ''}.</p>
          <p className="email-preview-subject"><strong>{preview.subject}</strong></p>
          <pre>{preview.body.replace(/token=[\w.-]+/, 'token=…')}</pre>
        </div>
      )}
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

/** "Chrome on macOS" from a User-Agent string (an API client or script shows as such). */
export function deviceName(ua) {
  if (!ua) return 'Unknown device'
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : null
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X|Macintosh/.test(ua) ? 'macOS'
    : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : null
  if (browser) return os ? `${browser} on ${os}` : browser
  return ua.split(/[ /]/)[0].slice(0, 40) || 'API client'
}

const when = (iso) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function Devices() {
  const [list, setList] = useState(null)
  const a = useAction()
  const { logout } = useAuth()
  const navigate = useNavigate()
  const load = () => api.sessions().then(setList).catch((e) => a.setState({ ok: false, text: e.message }))
  useEffect(() => { load() }, [])                 // eslint-disable-line react-hooks/exhaustive-deps
  const signOut = (s) => a.run(async () => {
    await api.signOutSession(s.id)
    if (s.current) { logout(); navigate('/login', { replace: true }); return }
    await load()
  })
  const others = (list || []).filter((s) => !s.current).length
  return (
    <section className="card account-card" id="devices">
      <h2><Laptop size={18} /> Signed-in devices</h2>
      <p className="muted small">Every browser or app signed in to your account. Sign out any you don't recognise — and change your password if you didn't sign in there.</p>
      {list === null ? <p className="muted"><Loader2 size={14} className="spin" /> Loading…</p> : (
        <ul className="device-list">
          {list.map((s) => (
            <li key={s.id} className="device-row">
              <span className="grow">
                <strong>{deviceName(s.user_agent)}</strong>{s.current && <span className="tagline"> this device</span>}
                {s.two_factor && <span className="tagline" title="Signed in with a two-step code"> 2-step</span>}
                <span className="muted small">{s.ip ? `${s.ip} · ` : ''}signed in {when(s.created_at)} · last active {when(s.last_seen_at)}</span>
              </span>
              <button type="button" className="btn btn-ghost btn-sm" disabled={a.busy} onClick={() => signOut(s)}
                aria-label={`Sign out ${deviceName(s.user_agent)}${s.current ? ' (this device)' : ''}`}><LogOut size={14} /> Sign out</button>
            </li>
          ))}
        </ul>
      )}
      <Status state={a.state} />
      <button type="button" className="btn btn-ghost" disabled={a.busy || !others}
        onClick={() => a.run(async () => { const r = await api.signOutOthers(); await load(); return r }, 'Every other device is signed out.')}>
        <LogOut size={16} /> Sign out everywhere else
      </button>
    </section>
  )
}

function RecoveryCodes({ codes, onDone }) {
  const [copied, setCopied] = useState(false)
  const text = `SkillForge recovery codes (each works once)\n\n${codes.join('\n')}\n`
  const copy = async () => { try { await navigator.clipboard.writeText(text); setCopied(true) } catch { setCopied(false) } }
  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    a.download = 'skillforge-recovery-codes.txt'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  return (
    <div className="recovery-box" role="region" aria-label="Recovery codes">
      <p className="small"><strong>Save these recovery codes now</strong> — they're shown only once. If you lose your phone, each one signs
        you in once instead of a code from the app.</p>
      <ol className="recovery-codes">{codes.map((c) => <li key={c}><code>{c}</code></li>)}</ol>
      <div className="row gap-sm wrap">
        <button type="button" className="btn btn-ghost btn-sm" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={download}><Download size={14} /> Download as text</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={onDone}>I've saved them</button>
      </div>
    </div>
  )
}

function TwoFactor() {
  const { user, setUser, acceptToken } = useAuth()
  const [setup, setSetup] = useState(null)        // { secret, uri, qr }
  const [codes, setCodes] = useState(null)        // recovery codes to show once
  const [renew, setRenew] = useState(false)
  const [f, setF] = useState({ password: '', code: '' })
  const a = useAction()
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const start = (e) => {
    e.preventDefault()
    a.run(async () => {
      const s = await api.twoFactorSetup(f.password)
      const QRCode = (await import('qrcode')).default
      setSetup({ ...s, qr: await QRCode.toDataURL(s.uri, { margin: 1, width: 180 }) })
      setF({ password: '', code: '' })
    })
  }
  const enable = (e) => {
    e.preventDefault()
    a.run(async () => {
      const res = await api.twoFactorEnable(f.code)
      acceptToken(res); setSetup(null); setCodes(res.recovery_codes); setF({ password: '', code: '' })
    }, 'Two-step sign-in is on. Other devices have been signed out.')
  }
  const disable = (e) => {
    e.preventDefault()
    a.run(async () => { setUser(await api.twoFactorDisable(f.password, f.code)); setF({ password: '', code: '' }) }, 'Two-step sign-in is off.')
  }
  const newCodes = (e) => {
    e.preventDefault()
    a.run(async () => {
      const res = await api.twoFactorNewCodes(f.password, f.code)
      setUser(res.user); setCodes(res.recovery_codes); setRenew(false); setF({ password: '', code: '' })
    }, 'New recovery codes made — the old ones no longer work.')
  }
  const appCode = (
    <label><span>6-digit code from the app</span><input value={f.code} onChange={set('code')} inputMode="numeric" autoComplete="one-time-code"
      placeholder="123456" pattern="[0-9 ]{6,7}" maxLength={7} required /></label>
  )
  const anyCode = (
    <label><span>Code from the app, or a recovery code</span><input value={f.code} onChange={set('code')} autoComplete="one-time-code"
      placeholder="123456 or abcde-fghjk" maxLength={12} required /></label>
  )
  const left = user.recovery_codes_left
  return (
    <section className="card account-card" id="two-step">
      <h2><ShieldCheck size={18} /> Two-step sign-in</h2>
      {codes ? <RecoveryCodes codes={codes} onDone={() => { setCodes(null); a.setState(null) }} /> : user.two_factor ? (<>
        <p className="muted small"><strong>On.</strong> Signing in needs your password and a code from your authenticator app.</p>
        <p className={`small ${left != null && left <= 2 ? 'form-error' : 'muted'}`}>
          {left == null ? '' : left === 0 ? 'You have no recovery codes left — make new ones.' : `${left} recovery code${left === 1 ? '' : 's'} left.`}{' '}
          {!renew && <button type="button" className="link-btn" onClick={() => { setRenew(true); a.setState(null) }}>Make new recovery codes</button>}
        </p>
        {renew ? (
          <form className="form" onSubmit={newCodes}>
            <label><span>Password</span><input type="password" autoComplete="current-password" value={f.password} onChange={set('password')} required /></label>
            {appCode}
            <Status state={a.state} />
            <div className="row gap-sm">
              <button className="btn btn-primary" disabled={a.busy}>{a.busy && <Loader2 size={16} className="spin" />} Make new codes</button>
              <button type="button" className="btn btn-ghost" onClick={() => setRenew(false)}>Cancel</button>
            </div>
          </form>
        ) : (
          <form className="form" onSubmit={disable}>
            <label><span>Password</span><input type="password" autoComplete="current-password" value={f.password} onChange={set('password')} required /></label>
            {anyCode}
            <Status state={a.state} />
            <button className="btn btn-ghost" disabled={a.busy}>{a.busy && <Loader2 size={16} className="spin" />} Turn off</button>
          </form>
        )}
      </>) : setup ? (<>
        <p className="muted small">Scan this with an authenticator app (Google Authenticator, 1Password, Authy…), or type the key, then enter the code it shows.</p>
        <div className="totp-setup">
          <img src={setup.qr} alt="QR code for your authenticator app" width={180} height={180} />
          <code className="totp-key" aria-label="Setup key">{setup.secret.match(/.{1,4}/g).join(' ')}</code>
        </div>
        <form className="form" onSubmit={enable}>
          {appCode}
          <Status state={a.state} />
          <button className="btn btn-primary" disabled={a.busy}>{a.busy && <Loader2 size={16} className="spin" />} Turn on</button>
        </form>
      </>) : (<>
        <p className="muted small">Off. Turn it on so a stolen password isn't enough: signing in will also need a code from an app on your phone.</p>
        <form className="form" onSubmit={start}>
          <label><span>Password</span><input type="password" autoComplete="current-password" value={f.password} onChange={set('password')} required /></label>
          <Status state={a.state} />
          <button className="btn btn-primary" disabled={a.busy}>{a.busy && <Loader2 size={16} className="spin" />} Set up two-step sign-in</button>
        </form>
      </>)}
      {codes && <Status state={a.state} />}
    </section>
  )
}

function Passkeys() {
  const [keys, setKeys] = useState(null)
  const [adding, setAdding] = useState(false)
  const [f, setF] = useState({ password: '', name: '' })
  const a = useAction()
  const supported = passkeysSupported()
  useEffect(() => { api.passkeys().then(setKeys).catch(() => setKeys([])) }, [])
  const add = (e) => {
    e.preventDefault()
    a.run(async () => {
      const options = await api.passkeyRegisterOptions(f.password)
      let credential
      try { credential = await createPasskey(options) } catch (err) {
        if (cancelled(err)) throw new Error('No passkey was made (the dialog was closed).')
        throw err
      }
      const p = await api.passkeyRegister(credential, f.name)
      setKeys((k) => [...(k || []), p]); setAdding(false); setF({ password: '', name: '' })
    }, 'Passkey added — you can sign in with it now.')
  }
  const remove = async (p) => {
    const ok = await confirmDialog({ title: `Remove “${p.name}”?`, message: 'You won\'t be able to sign in with this passkey any more. '
      + 'Also delete it from your device or password manager.', confirmLabel: 'Remove', danger: true })
    if (!ok) return
    a.run(async () => { await api.removePasskey(p.id); setKeys((k) => k.filter((x) => x.id !== p.id)) }, 'Passkey removed.')
  }
  const when = (d) => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
  return (
    <section className="card account-card" id="passkeys">
      <h2><Fingerprint size={18} /> Passkeys</h2>
      <p className="muted small">Sign in with your fingerprint, face or device PIN instead of a password and code. The passkey stays on your
        device (or password manager); SkillForge keeps only its public half.</p>
      {!supported && <p className="form-error small">{passkeysNeedName()
        ? `Passkeys need the site's name, not an IP address — open ${window.location.href.replace(/\/\/[^/:]+/, '//localhost')} instead.`
        : "This browser doesn't support passkeys."}</p>}
      {keys === null ? <Loader2 size={18} className="spin" /> : keys.length > 0 && (
        <ul className="passkey-list">
          {keys.map((p) => (
            <li key={p.id}>
              <KeyRound size={16} aria-hidden />
              <span className="grow"><strong>{p.name}</strong><span className="muted small"> · added {when(p.created_at)}
                {p.last_used_at ? ` · last used ${when(p.last_used_at)}` : ' · not used yet'}</span></span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(p)} aria-label={`Remove ${p.name}`}><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <form className="form" onSubmit={add}>
          <label><span>Password</span><input type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></label>
          <label><span>Name (optional)</span><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={100} placeholder="e.g. MacBook Touch ID" /></label>
          <Status state={a.state} />
          <div className="row gap-sm">
            <button className="btn btn-primary" disabled={a.busy}>{a.busy && <Loader2 size={16} className="spin" />} Create passkey</button>
            <button type="button" className="btn btn-ghost" onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </form>
      ) : (<>
        <Status state={a.state} />
        <button type="button" className="btn btn-primary" disabled={!supported} onClick={() => { setAdding(true); a.setState(null) }}>Add a passkey</button>
      </>)}
    </section>
  )
}

function Certificates() {
  const [certs, setCerts] = useState(null)
  const [pathCerts, setPathCerts] = useState([])
  useEffect(() => {
    api.certificates().then(setCerts).catch(() => setCerts([]))
    api.paths().then((rows) => setPathCerts(rows.filter((r) => r.certificate))).catch(() => {})
  }, [])
  return (
    <section className="card account-card" id="certificates">
      <h2><Award size={18} /> Certificates</h2>
      {!certs ? <Loader2 size={18} className="spin" /> : certs.length === 0 ? (
        <p className="muted">
          Complete every module of a track and pass its final exam to earn a certificate.{' '}
          <button type="button" className="link-btn" onClick={() => openCertificate({ sample: sampleTopic() })}>See what a certificate looks like →</button>
        </p>
      ) : (
        <ul className="cert-list">
          {certs.map((c) => (
            <li key={c.code}>
              <button type="button" className="link-btn" onClick={() => openCertificate({ code: c.code })}><strong>{c.topic.title}</strong></button>
              <span className="muted small">exam {c.exam_score}/{c.exam_total} · {new Date(c.issued_at).toLocaleDateString()}</span>
            </li>
          ))}
          {pathCerts.map((p) => (
            <li key={p.certificate}>
              <Link className="link-btn" to={`/path-certificate/${p.certificate}`}><strong>{p.title}</strong></Link>
              <span className="muted small">learning path · {p.total} courses</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// The sample certificate to show: the first topic of the learner's chosen learning path, else Python.
const sampleTopic = () => PATHS.find((p) => p.id === chosenPath())?.topics[0] ?? 'python'

const saveFile = (text, name, type) => {
  const url = URL.createObjectURL(new Blob([text], { type }))
  Object.assign(document.createElement('a'), { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
const today = () => new Date().toISOString().slice(0, 10)

/** The real topic / module / lesson titles for the modules that have notes (slugs → titles); missing ones fall back. */
async function noteTitles(notes) {
  const titles = {}
  const modules = [...new Set(notes.map((n) => `${n.topic_slug}/${n.module_slug}`))]
  await Promise.all(modules.map(async (key) => {
    const [t, m] = key.split('/')
    try {
      const mod = await api.module(t, m)
      titles[t] = mod.topic?.title || titles[t]
      titles[key] = mod.title
      for (const sec of mod.sections || []) titles[`${key}/${sec.slug}`] = sec.title
    } catch { /* a topic this install doesn't have: keep the slug */ }
  }))
  return titles
}

/** Lesson notes and bookmarks as one readable Markdown file, grouped by topic and module. */
export function notesMarkdown(data, titles = {}) {
  const notes = (data.lesson_notes || []).filter((n) => (n.note || '').trim() || n.bookmarked)
  if (!notes.length) return null
  const pretty = (slug) => slug.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
  const title = (slug, key = slug) => titles[key] || pretty(slug)
  const lines = [`# My SkillForge notes`, '', `${data.profile?.name || ''} · exported ${today()}`, '']
  let topic = null
  let module = null
  const sorted = [...notes].sort((a, b) => `${a.topic_slug}/${a.module_slug}/${a.section_slug}`.localeCompare(`${b.topic_slug}/${b.module_slug}/${b.section_slug}`))
  for (const n of sorted) {
    if (n.topic_slug !== topic) { topic = n.topic_slug; module = null; lines.push(`## ${title(topic)}`, '') }
    if (n.module_slug !== module) { module = n.module_slug; lines.push(`### ${title(module, `${topic}/${module}`)}`, '') }
    lines.push(`#### ${title(n.section_slug, `${topic}/${module}/${n.section_slug}`)}${n.bookmarked ? ' ★' : ''}`, '', `Lesson: /learn/${n.topic_slug}/${n.module_slug}/${n.section_slug}`, '')
    if ((n.note || '').trim()) lines.push(n.note.trim(), '')
  }
  return lines.join('\n')
}

function Purchases() {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => { api.myPurchases().then(setRows).catch((e) => setError(e.message)) }, [])
  const date = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
  return (
    <section className="card account-card" id="purchases">
      <h2><Receipt size={18} /> Purchases</h2>
      <p className="muted small">Courses you've unlocked and how. Prices include GST. Need help with a payment? Contact us with the receipt number.</p>
      {error && <div className="form-error">{error}</div>}
      {rows && !rows.length && <p className="muted">Nothing yet. Courses you unlock with a payment, XP or a coupon show up here.</p>}
      {rows?.length > 0 && (
        <ul className="purchase-list">
          {rows.map((r, i) => (
            <li key={`${r.slug}-${i}`}>
              <div className="grow">
                <strong>{r.kind === 'pass' && <Crown size={14} className="pass-ico" />} {r.title}</strong>
                <div className="muted small">{r.method_label} · {date(r.at)}{r.ends_at && <> · {new Date(r.ends_at) > new Date() ? 'until' : 'ended'} {date(r.ends_at)}</>}{r.receipt && <> · receipt {r.receipt}</>}</div>
              </div>
              <div className="purchase-amount">
                {r.method === 'paid' || (r.kind === 'pass' && r.amount_paise > 0) ? <>{rupees(r.amount_paise)}{r.discount_paise > 0 && <div className="muted small">saved {rupees(r.discount_paise)}</div>}</>
                  : r.method === 'xp' ? xpText(r.xp_spent) : <span className="muted">₹0</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function ExportData() {
  const a = useAction()
  const file = useRef(null)
  const download = () => a.run(async () => {
    saveFile(JSON.stringify(await api.exportData(), null, 2), `skillforge-export-${today()}.json`, 'application/json')
  }, 'Your export has been downloaded.')
  const downloadNotes = () => a.run(async () => {
    const data = await api.exportData()
    const md = notesMarkdown(data, await noteTitles(data.lesson_notes || []))
    if (!md) throw new Error("You haven't written any notes or bookmarked any lessons yet.")
    saveFile(md, `skillforge-notes-${today()}.md`, 'text/markdown')
  }, 'Your notes have been downloaded.')
  const importFile = async (f) => {
    if (!f) return
    let data
    try { data = JSON.parse(await f.text()) } catch { a.setState({ ok: false, text: "That file isn't a SkillForge data file (it isn't JSON)." }); return }
    if (!await confirmDialog({
      title: 'Import this data into your account?',
      message: `${f.name} is merged into your account: lessons, quiz and project history, notes, flashcards, plans and saved notebooks. Nothing you have is deleted; for notes and flashcards the newer copy wins. Certificates and share links aren't imported.`,
      confirmLabel: 'Import',
    })) return
    a.run(async () => {
      const r = await api.importData(data)
      const t = Object.values(r.tables)
      const added = t.reduce((n, x) => n + x.added, 0)
      const updated = t.reduce((n, x) => n + x.updated, 0)
      a.setState({ ok: true, text: `Imported: ${added} item${added === 1 ? '' : 's'} added, ${updated} updated${added + updated === 0 ? ' — everything was already here' : ''}.` })
      window.dispatchEvent(new Event('skillforge:progress'))
    })
  }
  return (
    <section className="card account-card">
      <h2><Download size={18} /> Your data</h2>
      <p className="muted">One JSON file with everything SkillForge stores about you: profile, quiz and test attempts, project results, notes, bookmarks, flashcards, plans, saved notebooks and certificates. Import it on another SkillForge to carry on there.</p>
      <Status state={a.state} />
      <div className="row gap-sm wrap">
        <button className="btn btn-ghost" onClick={download} disabled={a.busy}>{a.busy ? <Loader2 size={16} className="spin" /> : <Download size={16} />} Download my data</button>
        <button className="btn btn-ghost" onClick={downloadNotes} disabled={a.busy}><FileText size={16} /> Notes as Markdown</button>
        <button className="btn btn-ghost" onClick={() => file.current?.click()} disabled={a.busy}><Upload size={16} /> Import a data file</button>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => { importFile(e.target.files?.[0]); e.target.value = '' }} />
      </div>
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

function InviteFriends() {
  const [ref, setRef] = useState(null)
  const [copied, setCopied] = useState(false)
  useEffect(() => { api.myReferrals().then(setRef).catch(() => setRef({ code: null })) }, [])
  if (!ref?.code) return null
  const link = `${window.location.origin}/login?ref=${encodeURIComponent(ref.code)}`
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* the link stays selectable */ }
  }
  return (
    <section className="card account-card invite-card" id="invite">
      <h2><Gift size={18} /> Invite friends</h2>
      <p className="muted small">
        Friends who sign up with your link get <strong>{ref.percent_off}% off</strong> their first course or pass.
        When they buy, you get <strong>{ref.xp_each.toLocaleString('en-IN')} XP</strong> to spend on unlocks (your level stays the same).
      </p>
      <div className="invite-code">
        <span className="invite-label small muted">Your code</span>
        <code data-testid="referral-code">{ref.code}</code>
      </div>
      <div className="invite-link">
        <input readOnly value={link} aria-label="Your invite link" onFocus={(e) => e.target.select()} />
        <button type="button" className="btn btn-primary btn-sm" onClick={copy}>{copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy link</>}</button>
      </div>
      <dl className="invite-stats">
        <div><dt>Signed up</dt><dd>{ref.joined}</dd></div>
        <div><dt>Bought</dt><dd>{ref.bought}</dd></div>
        <div><dt>XP earned</dt><dd>{ref.xp_earned.toLocaleString('en-IN')}</dd></div>
      </dl>
      {ref.my_discount > 0 && <p className="small ok-text">You joined with a friend&apos;s invite: {ref.my_discount}% off your first purchase.</p>}
    </section>
  )
}

// The tabs, and the sections each one holds. Links from the menu, emails and nudges use a section's id
// (/account#two-step): that opens the tab it's on and scrolls to it.
const TABS = [
  { id: 'profile', title: 'Profile', icon: UserRound, holds: ['invite', 'public-profile'], sections: [Profile, PublicProfileCard, InviteFriends, ExportData, DeleteAccount] },
  { id: 'security', title: 'Security', icon: ShieldCheck, holds: ['two-step', 'passkeys', 'devices'], sections: [Password, TwoFactor, Passkeys, Devices] },
  { id: 'emails', title: 'Emails', icon: Mail, holds: [], sections: [Emails] },
  { id: 'certificates', title: 'Certificates & purchases', icon: Award, holds: ['purchases'], sections: [Certificates, Purchases] },
]

export default function AccountPage() {
  const { hash } = useLocation()
  const navigate = useNavigate()
  const target = hash.slice(1)
  const tab = TABS.find((t) => t.id === target || t.holds.includes(target)) || TABS[0]
  useEffect(() => {
    if (!target || target === tab.id) return undefined
    const t = setTimeout(() => document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350)
    return () => clearTimeout(t)
  }, [target, tab.id])
  return (
    <Page>
      <p className="eyebrow">Account</p>
      <h1 className="page-title">Your account</h1>
      <SectionTabs label="Account settings" tabs={TABS} active={tab.id} onChange={(id) => navigate(`#${id}`, { replace: true })} />
      <div className="account-grid" role="tabpanel" id="tab-panel" aria-labelledby={`tab-${tab.id}`}>
        {tab.sections.map((Section, i) => <Section key={`${tab.id}-${i}`} />)}
      </div>
    </Page>
  )
}
