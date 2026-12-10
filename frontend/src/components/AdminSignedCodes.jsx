// Admin → Overview: "Codes for other copies" — free-course codes signed with this copy's private key, which another
// copy of SkillForge (its own server and database) accepts. Each code is tied to that copy's install ID or to one
// learner's email. The code itself isn't kept: copy it when it's made.
import { useEffect, useState } from 'react'
import { Ban, Check, Copy, Fingerprint, Loader2, Plus } from 'lucide-react'
import { api } from '../api'
import { confirmDialog } from './Dialog'

const inDays = (n) => { const d = new Date(Date.now() + n * 864e5); return d.toISOString().slice(0, 10) }
const EMPTY = { topic_slug: '', bound_kind: 'install', bound_to: '', last_day: inDays(14), note: '' }
const fmtDay = (s) => new Date(`${s}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

function CopyButton({ text, label }) {
  const [done, setDone] = useState(false)
  const copy = async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500) } catch { /* not allowed */ } }
  return <button type="button" className="btn btn-ghost btn-sm" onClick={copy}>{done ? <Check size={14} /> : <Copy size={14} />} {done ? 'Copied' : label}</button>
}

export default function SignedCodesCard() {
  const [info, setInfo] = useState(null)
  const [courses, setCourses] = useState([])
  const [f, setF] = useState(EMPTY)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [made, setMade] = useState(null)
  useEffect(() => {
    api.adminSignedCodes().then(setInfo).catch((e) => setMsg({ bad: true, text: e.message }))
    api.adminPricing().then((l) => setCourses(l.map((c) => ({ slug: c.slug, title: c.title })))).catch(() => {})
  }, [])
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const create = async (e) => {
    e.preventDefault()
    setBusy(true); setMsg(null); setMade(null)
    try {
      const r = await api.adminMakeSignedCode({ ...f, topic_slug: f.topic_slug || null, bound_to: f.bound_to.trim(), note: f.note.trim() })
      setMade(r)
      setInfo((i) => ({ ...i, codes: [r.record, ...(i?.codes || [])] }))
      setF({ ...EMPTY, last_day: f.last_day })
    } catch (err) { setMsg({ bad: true, text: err.message }) } finally { setBusy(false) }
  }

  const cancel = async (c) => {
    const ok = await confirmDialog({
      title: `Cancel ${c.name}?`,
      message: 'This copy refuses it straight away. Other copies refuse it once they update to the next version you '
        + 'publish (./scripts/publish.sh adds it to the image). A course it already opened stays open. This can\'t be undone.',
      confirmLabel: 'Cancel the code', cancelLabel: 'Keep it', danger: true,
    })
    if (!ok) return
    try {
      const r = await api.adminCancelSignedCode(c.id)
      setInfo((i) => ({ ...i, codes: i.codes.map((x) => (x.id === c.id ? r : x)) }))
    } catch (err) { setMsg({ bad: true, text: err.message }) }
  }

  return (
    <section className="card insights-card signed-codes">
      <h2 className="section-title"><Fingerprint size={18} /> Codes for other copies</h2>
      <p className="muted small">
        A free-course code that works on <strong>another copy of SkillForge</strong> (a separate server with its own database),
        with no connection between the two. It's signed with this copy's private key, so it can't be made up or changed.
        Tie it to the other copy's install ID (their Admin → Status or this card shows it) or to one learner's email.
      </p>
      {!info ? (msg ? null : <Loader2 size={18} className="spin" />) : (
        <>
          <div className="signed-install">
            <span className="muted small">This copy's install ID</span>
            <strong className="mono">{info.install_id}</strong>
            <CopyButton text={info.install_id} label="Copy" />
            <span className="muted small">{info.can_check ? 'Accepts signed codes.' : "Can't check signed codes yet (no public key in this image)."}</span>
          </div>
          {info.problem && <div className="form-error small">{info.problem}</div>}
          {!info.can_make && !info.problem && (
            <p className="muted small">
              This copy doesn't make codes. To make them here, run <code>scripts/coupon-keys.sh</code> once on this computer,
              rebuild, and publish the image so other copies get the public key (see the README).
            </p>
          )}
          {info.can_make && (
            <form className="admin-coupon-form" onSubmit={create}>
              <label className="acf-field"><span>Course</span>
                <select value={f.topic_slug} onChange={set('topic_slug')}><option value="">Any one course</option>{courses.map((c) => <option key={c.slug} value={c.slug}>{c.title}</option>)}</select>
              </label>
              <div className="acf-field"><span id="sc-for">For</span>
                <div className="acf-pair" role="group" aria-labelledby="sc-for">
                  <select value={f.bound_kind} onChange={set('bound_kind')} aria-label="Tie the code to"><option value="install">Install ID</option><option value="email">Email</option></select>
                  <input value={f.bound_to} onChange={set('bound_to')} required spellCheck={false} autoComplete="off"
                    aria-label={f.bound_kind === 'install' ? 'Their install ID' : "The learner's email"}
                    placeholder={f.bound_kind === 'install' ? 'K7Q2M-9XA3F' : 'friend@example.com'} />
                </div>
              </div>
              <label className="acf-field"><span>Last day</span>
                <input type="date" value={f.last_day} onChange={set('last_day')} min={inDays(0)} max={inDays(366)} required />
              </label>
              <label className="acf-field"><span>Note</span>
                <input value={f.note} onChange={set('note')} maxLength={200} placeholder="Only admins see it, e.g. For Ravi" />
              </label>
              <div className="acf-foot">
                <button className="btn btn-primary" disabled={busy || !f.bound_to.trim()}><Plus size={15} /> Make code</button>
                <span className="muted small">Unlocks one course for free, once. You can cancel it later, but other copies only refuse it once they update — keep the last day short.</span>
              </div>
            </form>
          )}
          {msg && <div className={msg.bad ? 'form-error' : 'form-ok'}>{msg.text}</div>}
          {made && (
            <div className="signed-made" role="status">
              <div className="signed-made-head">
                <strong>Code for {made.record.bound_kind === 'install' ? `install ${made.record.bound_to}` : made.record.bound_to}</strong>
                <CopyButton text={made.code} label="Copy code" />
              </div>
              <code className="signed-code">{made.code}</code>
              <p className="muted small">Copy it now — it isn't kept. They paste it into the coupon box when unlocking {made.record.topic_slug ? made.record.course : 'a course'}.</p>
            </div>
          )}
          {info.codes.length > 0 && (
            <div className="admin-table-wrap">
              <table className="insights-table">
                <thead><tr><th>Name there</th><th>Course</th><th>For</th><th>Last day</th><th>Made by</th><th aria-label="Status" /></tr></thead>
                <tbody>{info.codes.map((c) => (
                  <tr key={c.id}>
                    <td><strong className="mono">{c.name}</strong>{c.note && <div className="muted small">{c.note}</div>}</td>
                    <td>{c.course}</td>
                    <td>{c.bound_kind === 'install' ? <>install <span className="mono">{c.bound_to}</span></> : c.bound_to}</td>
                    <td className="admin-nowrap">{fmtDay(c.last_day)}</td>
                    <td className="muted small">{c.created_by}</td>
                    <td className="admin-nowrap">
                      {!c.cancelled_at
                        ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => cancel(c)}><Ban size={14} /> Cancel</button>
                        : (
                          <span className="small" title={`Cancelled by ${c.cancelled_by}`}>
                            <span className="signed-cancelled">Cancelled</span>
                            <div className="muted small">{c.in_image ? 'In this image: copies refuse it once updated' : 'Publish a new version to block it on other copies'}</div>
                          </span>
                        )}
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  )
}
