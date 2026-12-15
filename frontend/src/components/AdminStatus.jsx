// Admin → Status: is everything working? Database, code sandbox, backups, email, and the server's recent errors and
// alerts (kept in its memory since the last restart — the backend log has everything). backend/app/system_status.py.
import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, CircleHelp, Database, FileText, HardDrive, Mail, RefreshCw, Server, ShieldCheck, XCircle } from 'lucide-react'
import { api } from '../api'
import AdminBackups from './AdminBackups'
import { ErrorState, Loader } from './ui'

const when = (s) => (s ? new Date(s).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—')
const size = (b) => (b == null ? '—' : b < 1024 ** 2 ? `${Math.max(1, Math.round(b / 1024))} KB` : b < 1024 ** 3 ? `${(b / 1024 ** 2).toFixed(1)} MB` : `${(b / 1024 ** 3).toFixed(2)} GB`)
function uptime(sec) {
  const d = Math.floor(sec / 86400); const h = Math.floor((sec % 86400) / 3600); const m = Math.floor((sec % 3600) / 60)
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`
}

function Badge({ ok }) {
  if (ok === true) return <span className="status-badge ok"><CheckCircle2 size={14} /> OK</span>
  if (ok === false) return <span className="status-badge bad"><XCircle size={14} /> Needs attention</span>
  return <span className="status-badge unknown"><CircleHelp size={14} /> Unknown</span>
}

function Check({ icon: I, title, ok, children }) {
  return (
    <section className="card status-card">
      <div className="row between center-v"><h3 className="row center-v gap-sm"><I size={17} /> {title}</h3><Badge ok={ok} /></div>
      <div className="status-body small">{children}</div>
    </section>
  )
}

export default function AdminStatus() {
  const [s, setS] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => {
    setBusy(true)
    api.adminStatus().then((r) => { setS(r); setError('') }).catch((e) => setError(e.message)).finally(() => setBusy(false))
  }, [])
  useEffect(() => { load(); const t = setInterval(load, 60_000); return () => clearInterval(t) }, [load])
  if (error && !s) return <ErrorState error={{ message: error }} />
  if (!s) return <Loader />
  const db = s.database
  const b = s.backups
  return (
    <>
      <div className={`status-summary card ${s.ok ? 'ok' : 'bad'}`} role="status">
        {s.ok ? <CheckCircle2 size={22} /> : <AlertTriangle size={22} />}
        <div className="grow">
          <strong>{s.ok ? 'Everything is working.' : 'Something needs attention.'}</strong>
          <div className="muted small">v{s.server.version}{s.server.install_id && <> · install ID <span className="mono">{s.server.install_id}</span></>}{s.server.updates?.update_available && <> · <strong>{s.server.updates.latest} is out</strong></>}{s.server.updates && !s.server.updates.enabled && <> · update check off</>} · up {uptime(s.server.uptime_seconds)} (since {when(s.server.started_at)}) · Python {s.server.python}</div>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={load} disabled={busy}><RefreshCw size={14} className={busy ? 'spin' : ''} /> Refresh</button>
      </div>

      <div className="status-grid">
        <Check icon={Database} title="Database" ok={db.ok}>
          {db.ok ? (
            <dl>
              <dt>Answer time</dt><dd>{db.latency_ms} ms</dd>
              <dt>Schema</dt><dd>revision {db.revision ?? '—'}</dd>
              {db.size_bytes != null && <><dt>Size</dt><dd>{size(db.size_bytes)}</dd></>}
              <dt>Accounts</dt><dd>{db.users}</dd>
              <dt>Signed-in devices</dt><dd>{db.signed_in_devices}</dd>
            </dl>
          ) : <p className="form-error">{db.detail}</p>}
        </Check>

        <Check icon={ShieldCheck} title="Code sandbox" ok={s.sandbox.ok}>
          <p className={s.sandbox.ok === false ? 'form-error' : 'muted'}>{s.sandbox.ok === false ? 'Running learner code is switched off: ' : ''}{s.sandbox.detail}</p>
        </Check>

        <Check icon={HardDrive} title="Backups" ok={b.ok}>
          <p className={b.ok === false ? 'form-error' : 'muted'}>{b.detail}</p>
          {b.latest && (
            <dl>
              <dt>Newest</dt><dd>{when(b.latest_at)} · {size(b.latest_bytes)}</dd>
              <dt>Kept</dt><dd>{b.files} file{b.files === 1 ? '' : 's'} · {size(b.total_bytes)}</dd>
              {b.last_failed_at && <><dt>Last failure</dt><dd>{when(b.last_failed_at)}</dd></>}
            </dl>
          )}
        </Check>

        <Check icon={Mail} title="Email" ok={s.email.configured ? true : null}>
          {s.email.configured
            ? <p className="muted">Sending through {s.email.host}. Alerts go to {s.email.alert_recipients} address{s.email.alert_recipients === 1 ? '' : 'es'}.</p>
            : <p className="muted">Not set up (SMTP_HOST): reset links and alerts only go to the backend log.</p>}
        </Check>

        {s.legal && (
          <Check icon={FileText} title="Legal pages" ok={s.legal.configured ? true : null}>
            {s.legal.configured
              ? <p className="muted">Terms, Privacy, Refund and Contact pages show your details. <a href="/contact" target="_blank" rel="noopener">View</a></p>
              : <p className="muted">Missing {s.legal.missing.join(', ')} in .env — the public <a href="/terms" target="_blank" rel="noopener">Terms</a>, <a href="/privacy" target="_blank" rel="noopener">Privacy</a>, <a href="/refund" target="_blank" rel="noopener">Refund</a> and <a href="/contact" target="_blank" rel="noopener">Contact</a> pages show placeholders. Razorpay and India&apos;s privacy law expect them before you take payments.</p>}
          </Check>
        )}
      </div>

      <AdminBackups onRestored={load} />

      <section className="card insights-card">
        <h2 className="section-title"><Server size={18} /> Recent server errors <span className="muted small">· since the last restart</span></h2>
        {s.errors.length === 0 ? <p className="muted">None. 🎉</p> : (
          <div className="admin-table-wrap">
            <table className="insights-table">
              <thead><tr><th>When</th><th>Error id</th><th>Request</th><th>Error</th></tr></thead>
              <tbody>
                {s.errors.map((e) => (
                  <tr key={e.error_id}><td>{when(e.at)}</td><td><code>{e.error_id}</code></td><td><code>{e.method} {e.path}</code></td><td>{e.error}</td></tr>
                ))}
              </tbody>
            </table>
            <p className="muted small">Find the traceback: <code>docker compose logs backend | grep ERROR-ID</code></p>
          </div>
        )}
      </section>

      <section className="card insights-card">
        <h2 className="section-title"><AlertTriangle size={18} /> Recent alerts</h2>
        {s.alerts.length === 0 ? <p className="muted">None since the last restart.</p> : (
          <div className="admin-table-wrap">
            <table className="insights-table">
              <thead><tr><th>When</th><th>Kind</th><th>What</th><th>Emailed</th></tr></thead>
              <tbody>
                {s.alerts.map((a, i) => (
                  <tr key={`${a.at}-${i}`}><td>{when(a.at)}</td><td>{a.kind}</td><td>{a.subject}</td><td>{a.emailed ? 'yes' : 'no (held back or no SMTP)'}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}
