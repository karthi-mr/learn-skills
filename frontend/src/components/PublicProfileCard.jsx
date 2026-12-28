import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Check, Copy, Eye, Globe, Loader2 } from 'lucide-react'
import { api } from '../api'

const FIELDS = ['handle', 'bio', 'link', 'show_badges', 'show_projects', 'public']

/** Account → Profile: turn the public page on or off, choose its address and what it shows. */
export default function PublicProfileCard() {
  const [saved, setSaved] = useState(null)
  const [f, setF] = useState(null)
  const [busy, setBusy] = useState(false)
  const [state, setState] = useState(null)
  const [copied, setCopied] = useState(false)
  const take = (d) => { setSaved(d); setF(Object.fromEntries(FIELDS.map((k) => [k, d[k]]))) }
  useEffect(() => { api.myPublicProfile().then(take).catch((e) => setState({ ok: false, text: e.message })) }, [])
  const set = (k) => (e) => { setState(null); setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }) }
  const save = async (e) => {
    e.preventDefault()
    setBusy(true); setState(null)
    try {
      const d = await api.savePublicProfile({ ...f, tz_offset: -new Date().getTimezoneOffset() })
      take(d)
      setState({ ok: true, text: !d.public ? 'Saved. Your profile is off, so nobody else can see it.' : 'Saved. Anyone with the link can see your profile.' })
    } catch (err) { setState({ ok: false, text: err.message }) } finally { setBusy(false) }
  }
  const live = saved?.public && !saved.hidden
  const link = `${window.location.origin}/u/${saved?.handle}`
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1800) } catch { /* the link stays selectable */ }
  }
  const changed = saved && (!saved.saved || FIELDS.some((k) => f[k] !== saved[k]))
  return (
    <section className="card account-card" id="public-profile">
      <h2><Globe size={18} /> Public profile</h2>
      <p className="muted small">One page with your certificates, finished projects and badges, to share with employers. It never shows your email, XP, streak or code.</p>
      {!f ? !state && <Loader2 size={18} className="spin" /> : (
        <form className="form" onSubmit={save}>
          {saved.hidden && <p className="form-error">An admin has hidden this profile, so nobody can open it. <Link to="/contact">Contact us</Link> if you think that’s a mistake.</p>}
          <label className="switch-row">
            <input type="checkbox" checked={f.public} onChange={set('public')} disabled={!saved.public && (saved.hidden || saved.needs_email)} />
            <span><strong>Show my public profile</strong><span className="muted small"> — anyone with the link can open it, without signing in.</span></span>
          </label>
          {saved.needs_email && !saved.public && <p className="muted small">Confirm your email address to turn this on.</p>}
          <label><span>Address <em className="muted">— {window.location.host}/u/…</em></span>
            <input value={f.handle} onChange={set('handle')} maxLength={30} required autoCapitalize="none" spellCheck={false} autoComplete="off" /></label>
          {live && f.handle.trim().toLowerCase() !== saved.handle && <p className="muted small">Your old link will stop working, and someone else could take that address.</p>}
          <label><span>About you <em className="muted">— {f.bio.length}/200, optional</em></span>
            <textarea value={f.bio} onChange={set('bio')} maxLength={200} rows={2} placeholder="Backend developer in Chennai, looking for a first role" /></label>
          <label><span>Link <em className="muted">— optional, such as LinkedIn or GitHub</em></span>
            <input value={f.link} onChange={set('link')} maxLength={200} inputMode="url" autoCapitalize="none" spellCheck={false} placeholder="https://www.linkedin.com/in/your-name" /></label>
          <label className="switch-row"><input type="checkbox" checked={f.show_projects} onChange={set('show_projects')} /><span>Show finished projects and their scores</span></label>
          <label className="switch-row"><input type="checkbox" checked={f.show_badges} onChange={set('show_badges')} /><span>Show badges</span></label>
          {state && <div className={state.ok ? 'form-ok' : 'form-error'} role="status">{state.text}</div>}
          <div className="pp-actions">
            <button className="btn btn-primary" disabled={busy || !changed}>{busy && <Loader2 size={16} className="spin" />} Save profile</button>
            {saved.saved && !changed && <Link to="/profile/preview" className="btn btn-ghost"><Eye size={15} /> Preview</Link>}
          </div>
          {live && (
            <div className="invite-link">
              <input readOnly value={link} aria-label="Your profile link" onFocus={(e) => e.target.select()} />
              <button type="button" className="btn btn-ghost btn-sm" onClick={copy}>{copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy link</>}</button>
            </div>
          )}
        </form>
      )}
      {!f && state && <div className="form-error">{state.text}</div>}
    </section>
  )
}
