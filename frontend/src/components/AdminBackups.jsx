// Admin → Status → Restore a backup: the nightly backups (and the copies saved before each restore), newest first.
// Restoring replaces the whole database; the backup service saves the current one first and does it in one step, so a
// failure changes nothing. The site answers "being restored" meanwhile. backend/app/backup_restore.py.
import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, ArchiveRestore, CheckCircle2, Loader2, RotateCcw, XCircle } from 'lucide-react'
import { api } from '../api'
import { alertDialog } from './Dialog'

const when = (s) => (s ? new Date(s).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—')
const size = (b) => (b < 1024 ** 2 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 ** 2).toFixed(1)} MB`)
const SHOWN = 10

export default function AdminBackups({ onRestored }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [picked, setPicked] = useState(null)        // the backup whose confirmation is open
  const [typed, setTyped] = useState('')
  const [sending, setSending] = useState(false)
  const [live, setLive] = useState(null)            // while a restore runs: its state from /api/restore-status
  const [all, setAll] = useState(false)
  const timer = useRef(null)

  const load = useCallback(() => api.adminBackups().then((r) => { setData(r); setError('') }).catch((e) => setError(e.message)), [])
  useEffect(() => { load(); return () => clearTimeout(timer.current) }, [load])

  const follow = useCallback(() => {        // poll the open status endpoint: the rest of the API is closed meanwhile
    clearTimeout(timer.current)
    api.restoreStatus().then((r) => {
      setLive(r.state)
      if (r.state === 'waiting' || r.state === 'running') timer.current = setTimeout(follow, 2000)
      else {
        setLive(null)
        // say how it went before reloading: an older backup may not have this sign-in, and then the reload signs you out
        alertDialog({ title: r.state === 'done' ? 'Backup restored' : 'The restore didn’t work',
          message: r.state === 'done'
            ? 'The database is back to that backup. If you signed in after it was taken, you’ll be asked to sign in again. The database from before the restore is kept as a “before restore” backup.'
            : 'Nothing was changed. The details are in Admin → Status.' })
          .then(() => { load(); onRestored?.() })
      }
    }).catch(() => { timer.current = setTimeout(follow, 3000) })
  }, [load, onRestored])
  useEffect(() => { if (data && ['waiting', 'running'].includes(data.restore?.state) && !live) follow() }, [data, live, follow])

  const restore = async () => {
    setSending(true); setError('')
    try {
      await api.adminRestoreBackup(picked)
      setPicked(null); setTyped('')
      setLive('waiting')
      follow()
    } catch (e) { setError(e.message) } finally { setSending(false) }
  }

  if (!data) return error ? <p className="form-error">{error}</p> : null
  const r = data.restore || { state: 'none' }
  const running = live || (['waiting', 'running'].includes(r.state) ? r.state : null)
  const list = all ? data.backups : data.backups.slice(0, SHOWN)
  return (
    <section className="card insights-card backups-card">
      <h2 className="section-title"><ArchiveRestore size={18} /> Restore a backup</h2>
      <p className="muted small">
        Puts the whole database — accounts, progress, purchases, courses you built — back to how it was at that backup.
        The current database is saved first as a <em>before restore</em> backup, so you can go back. The site is closed for
        the minute it takes, and anyone signed in since that backup may need to sign in again.
      </p>

      {running && (
        <div className="restore-banner running" role="status">
          <Loader2 size={16} className="spin" /> {running === 'waiting' ? 'Waiting for the backup service…' : 'Restoring — the site is closed until it finishes.'}
        </div>
      )}
      {!running && r.state === 'done' && (
        <div className="restore-banner ok" role="status"><CheckCircle2 size={16} /> Restored <code>{r.backup}</code> ({when(r.at)}). The database before it is the newest <em>before restore</em> backup below.</div>
      )}
      {!running && r.state === 'failed' && (
        <div className="restore-banner bad" role="alert"><XCircle size={16} /> Restoring <code>{r.backup}</code> didn&apos;t work: {r.detail}</div>
      )}
      {!data.ready && <p className="restore-note small"><AlertTriangle size={14} /> {data.reason}</p>}
      {error && <p className="form-error">{error}</p>}

      {data.backups.length === 0 ? <p className="muted">No backups yet.</p> : (
        <div className="admin-table-wrap">
          <table className="insights-table backups-table">
            <thead><tr><th>Taken</th><th>Size</th><th>Kind</th><th /></tr></thead>
            <tbody>
              {list.map((b, i) => (
                <Fragment key={b.name}>
                  <tr className={picked === b.name ? 'picked' : ''}>
                    <td>{when(b.at)}{i === 0 && <span className="muted"> · newest</span>}<div className="muted small mono">{b.name}</div></td>
                    <td className="bk-cell">{size(b.bytes)}</td>
                    <td className="bk-cell">{b.kind === 'before-restore' ? <span className="tag">before restore</span> : <span className="muted">nightly</span>}</td>
                    <td className="right">
                      {picked !== b.name && (
                        <button type="button" className="btn btn-ghost btn-sm" disabled={!data.ready || Boolean(running)}
                          onClick={() => { setPicked(b.name); setTyped('') }}><RotateCcw size={14} /> Restore…</button>
                      )}
                    </td>
                  </tr>
                  {picked === b.name && (
                    <tr className="picked restore-confirm-row">
                      <td colSpan={4}>
                        <div className="restore-confirm">
                          <AlertTriangle size={15} />
                          <span className="small grow">Replace <strong>everything</strong> with this backup? Type <strong>RESTORE</strong> to confirm:</span>
                          <input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Type RESTORE to confirm" autoFocus
                            autoComplete="off" spellCheck={false} onKeyDown={(e) => { if (e.key === 'Enter' && typed === 'RESTORE') restore(); if (e.key === 'Escape') setPicked(null) }} />
                          <button type="button" className="btn btn-danger btn-sm" disabled={typed !== 'RESTORE' || sending} onClick={restore}>
                            {sending ? <Loader2 size={14} className="spin" /> : <RotateCcw size={14} />} Restore
                          </button>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPicked(null)}>Cancel</button>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
          {data.backups.length > SHOWN && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAll((a) => !a)}>{all ? 'Show fewer' : `Show all ${data.backups.length}`}</button>
          )}
        </div>
      )}
    </section>
  )
}
