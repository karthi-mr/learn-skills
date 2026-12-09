// "A new version of SkillForge is out": the server checks GitHub for the newest published version twice a day
// (backend app/updates.py). Shown until the copy is updated; "Later" hides it in this browser until the next version.
import { useEffect, useState } from 'react'
import { Check, Copy, Download, X } from 'lucide-react'
import { api } from '../api'

const KEY = 'skillforge.update.dismissed'
const COMMAND = 'docker compose pull && docker compose up -d'

export default function UpdateBanner({ user }) {
  const [info, setInfo] = useState(null)
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(KEY) } catch { return null } })
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!user) return undefined
    let alive = true
    const load = () => api.updates().then((r) => alive && setInfo(r)).catch(() => {})
    load()
    const t = setInterval(load, 6 * 3600_000)
    return () => { alive = false; clearInterval(t) }
  }, [user])
  if (!user || !info?.update_available || hidden === info.latest) return null
  const later = () => { setHidden(info.latest); try { localStorage.setItem(KEY, info.latest) } catch { /* ignore */ } }
  const copy = async () => { try { await navigator.clipboard.writeText(COMMAND); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* not allowed */ } }
  return (
    <div className="verify-banner announcement tone-info update-banner" role="status">
      <Download size={17} aria-hidden />
      <span className="grow">
        <strong>SkillForge {info.latest} is out</strong> (this copy runs {info.current}). Whoever runs it can update in its
        folder with <code>{COMMAND}</code> — accounts and progress are kept.
      </span>
      <button type="button" className="btn btn-ghost btn-sm" onClick={copy}>{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy command'}</button>
      <button type="button" className="icon-btn" onClick={later} title="Hide until the next version" aria-label="Hide the update notice"><X size={16} /></button>
    </div>
  )
}
