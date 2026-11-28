// Playground header: "Share" (a link to a copy of the current tab) and "My links" (manage what you've shared).
import { useEffect, useState } from 'react'
import { Check, Copy, Link2, Loader2, Share2, Trash2, X } from 'lucide-react'
import { api } from '../api'
import { confirmDialog } from '../components/Dialog'

const KIND_LABEL = { python: 'Python', javascript: 'JavaScript', typescript: 'TypeScript', react: 'React', bash: 'Bash', postgresql: 'PostgreSQL', spreadsheet: 'Spreadsheet', notebook: 'Python notebook', git: 'Git', web: 'HTML & CSS' }
const fullUrl = (url) => `${window.location.origin}${url}`

function CopyField({ url }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => { try { await navigator.clipboard.writeText(fullUrl(url)); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* blocked */ } }
  return (
    <div className="share-url">
      <input readOnly value={fullUrl(url)} onFocus={(e) => e.target.select()} aria-label="Shareable link" />
      <button type="button" className="btn btn-primary btn-sm" onClick={copy}>{copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy</>}</button>
    </div>
  )
}

export default function ShareControls({ kind, getPayload }) {
  const [open, setOpen] = useState(null)          // 'share' | 'mine'
  const [title, setTitle] = useState('')
  const [made, setMade] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [list, setList] = useState(null)

  useEffect(() => { setMade(null); setError(''); setTitle('') }, [kind])
  useEffect(() => { if (open === 'mine') api.myShares().then((r) => setList(r.shares)).catch((e) => setError(e.message)) }, [open])
  useEffect(() => {
    if (!open) return undefined
    const esc = (e) => { if (e.key === 'Escape' && !document.querySelector('.dlg-overlay')) setOpen(null) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [open])

  const create = async () => {
    const payload = getPayload?.()
    if (!payload) { setError('Nothing to share yet.'); return }
    setBusy(true); setError('')
    try { setMade(await api.createShare({ kind, title: title.trim() || `${KIND_LABEL[kind]} playground`, payload })) }
    catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const remove = async (id) => {
    if (!await confirmDialog({ title: 'Delete this link?', message: 'People who open it will see “link not found”. Copies they already opened are theirs to keep.', confirmLabel: 'Delete link', danger: true })) return
    try { await api.deleteShare(id); setList((l) => l.filter((x) => x.id !== id)) } catch (e) { setError(e.message) }
  }

  return (
    <div className="share-controls">
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(open === 'share' ? null : 'share')} aria-expanded={open === 'share'}><Share2 size={14} /> Share</button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(open === 'mine' ? null : 'mine')} aria-expanded={open === 'mine'}><Link2 size={14} /> My links</button>
      {open && (
        <div className="card share-pop" role="dialog" aria-label={open === 'share' ? 'Share this playground' : 'My shared links'}>
          <div className="share-pop-head">
            <strong>{open === 'share' ? `Share this ${KIND_LABEL[kind]} playground` : 'My shared links'}</strong>
            <button type="button" className="icon-btn" onClick={() => setOpen(null)} aria-label="Close"><X size={14} /></button>
          </div>
          {open === 'share' && (made ? (
            <>
              <p className="muted small">Anyone signed in to SkillForge with this link gets their own copy of <strong>{made.title}</strong> — they can't change yours. Later edits here aren't included; share again to send a newer version.</p>
              <CopyField url={made.url} />
              <button type="button" className="link-btn small" onClick={() => setMade(null)}>Make another link</button>
            </>
          ) : (
            <>
              <p className="muted small">Saves a copy of what's in this tab right now{kind === 'git' ? ' (the whole repository, history and all)' : ''} and gives you a link to send to a classmate or teacher.</p>
              <label className="share-title">Title <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder={`${KIND_LABEL[kind]} playground`} /></label>
              <button type="button" className="btn btn-primary btn-sm" onClick={create} disabled={busy}>{busy ? <Loader2 size={14} className="spin" /> : <Link2 size={14} />} Create link</button>
            </>
          ))}
          {open === 'mine' && (
            !list ? <p className="muted small"><Loader2 size={13} className="spin" /> Loading…</p>
              : list.length === 0 ? <p className="muted small">You haven't shared anything yet.</p>
                : (
                  <ul className="share-list">
                    {list.map((s) => (
                      <li key={s.id}>
                        <a href={s.url} className="grow"><strong>{s.title || 'Untitled'}</strong> <span className="muted small">{KIND_LABEL[s.kind]} · {new Date(s.created_at).toLocaleDateString()} · opened {s.views}×</span></a>
                        <button type="button" className="icon-btn" title="Copy link" aria-label={`Copy the link to ${s.title}`} onClick={() => navigator.clipboard?.writeText(fullUrl(s.url))}><Copy size={13} /></button>
                        <button type="button" className="icon-btn" title="Delete link" aria-label={`Delete the link to ${s.title}`} onClick={() => remove(s.id)}><Trash2 size={13} /></button>
                      </li>
                    ))}
                  </ul>
                )
          )}
          {error && <p className="form-error">{error}</p>}
        </div>
      )}
    </div>
  )
}
