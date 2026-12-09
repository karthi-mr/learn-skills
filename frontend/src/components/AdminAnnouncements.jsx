// Admin → Announcements: post a banner for everyone signed in, end it early, or delete it. backend/app/routers/announcements.py
import { useEffect, useState } from 'react'
import { Loader2, Megaphone, Trash2 } from 'lucide-react'
import { api } from '../api'
import { confirmDialog } from './Dialog'
import { ErrorState, Loader } from './ui'

const when = (s) => (s ? new Date(s).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—')
const EMPTY = { message: '', tone: 'info', link_url: '', link_label: '', starts_at: '', ends_at: '' }
// <input type="datetime-local"> gives local time without a zone: send it as an ISO time
const iso = (local) => (local ? new Date(local).toISOString() : null)

export default function AdminAnnouncements() {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [f, setF] = useState(EMPTY)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const load = () => api.adminAnnouncements().then(setRows).catch((e) => setError(e.message))
  useEffect(() => { load() }, [])
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const post = async (e) => {
    e.preventDefault()
    setBusy(true); setMsg(null)
    try {
      await api.adminPostAnnouncement({ message: f.message, tone: f.tone, link_url: f.link_url || null, link_label: f.link_label || null,
        starts_at: iso(f.starts_at), ends_at: iso(f.ends_at) })
      setF(EMPTY); setMsg({ ok: true, text: 'Posted — everyone signed in sees it within 10 minutes (on their next page load at once).' })
      load()
    } catch (err) { setMsg({ ok: false, text: err.message }) } finally { setBusy(false) }
  }
  const end = async (a) => { await api.adminEndAnnouncement(a.id); load() }
  const remove = async (a) => {
    if (!(await confirmDialog({ title: 'Delete this announcement?', message: a.message, confirmLabel: 'Delete', danger: true }))) return
    await api.adminDeleteAnnouncement(a.id); load()
  }
  if (error) return <ErrorState error={{ message: error }} />
  return (
    <>
      <section className="card insights-card">
        <h2 className="section-title"><Megaphone size={18} /> New announcement</h2>
        <form className="form announce-form" onSubmit={post}>
          <label className="wide"><span>Message</span><input value={f.message} onChange={set('message')} maxLength={300} required
            placeholder="SkillForge will be down for maintenance tonight 22:00–22:30." /></label>
          <label><span>Kind</span><select value={f.tone} onChange={set('tone')}>
            <option value="info">News</option><option value="warning">Warning</option><option value="success">Good news</option>
          </select></label>
          <label><span>Link (optional)</span><input value={f.link_url} onChange={set('link_url')} maxLength={300} placeholder="/learn/react or https://…" /></label>
          <label><span>Link text</span><input value={f.link_label} onChange={set('link_label')} maxLength={60} placeholder="Read more" disabled={!f.link_url} /></label>
          <label><span>Starts</span><input type="datetime-local" value={f.starts_at} onChange={set('starts_at')} /></label>
          <label><span>Ends (optional)</span><input type="datetime-local" value={f.ends_at} onChange={set('ends_at')} /></label>
          {msg && <div className={`wide ${msg.ok ? 'form-ok' : 'form-error'}`}>{msg.text}</div>}
          <div className="wide"><button className="btn btn-primary" disabled={busy}>{busy && <Loader2 size={16} className="spin" />} Post announcement</button></div>
        </form>
        <p className="muted small">Times are in your time zone. Without an end it shows until you end it. At most three show at once (newest first).</p>
      </section>
      <section className="card insights-card">
        <h2 className="section-title">Announcements</h2>
        {!rows ? <Loader variant="block" /> : rows.length === 0 ? <p className="muted">None yet.</p> : (
          <div className="admin-table-wrap">
            <table className="insights-table">
              <thead><tr><th>Message</th><th>Kind</th><th>Shows</th><th>By</th><th /></tr></thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id}>
                    <td>{a.message}{a.link_url && <div className="muted small">→ {a.link_url}</div>}</td>
                    <td>{a.tone}</td>
                    <td>{a.live ? <strong>Showing now</strong> : new Date(a.starts_at) > new Date() ? 'Scheduled' : 'Ended'}
                      <div className="muted small">{when(a.starts_at)} → {a.ends_at ? when(a.ends_at) : 'until ended'}</div></td>
                    <td className="small">{a.created_by}</td>
                    <td className="row gap-sm">
                      {a.live && <button type="button" className="btn btn-ghost btn-sm" onClick={() => end(a)}>End now</button>}
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(a)} aria-label={`Delete “${a.message}”`}><Trash2 size={14} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}
