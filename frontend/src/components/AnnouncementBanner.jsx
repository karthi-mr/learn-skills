// Announcements from the admins ("maintenance at 10 pm", "a new course is out"), shown under the top bar until they
// end. Dismissing one hides it in this browser. Checked when the app opens and every 10 minutes.
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { CheckCircle2, Megaphone, TriangleAlert, X } from 'lucide-react'
import { api } from '../api'

const KEY = 'skillforge.announcements.dismissed'
const ICONS = { info: Megaphone, warning: TriangleAlert, success: CheckCircle2 }
const readDismissed = () => { try { return new Set(JSON.parse(localStorage.getItem(KEY) || '[]')) } catch { return new Set() } }

export default function AnnouncementBanner({ user }) {
  const [items, setItems] = useState([])
  const [dismissed, setDismissed] = useState(readDismissed)
  useEffect(() => {
    if (!user) return undefined
    let alive = true
    const load = () => api.announcements().then((r) => alive && setItems(r)).catch(() => {})
    load()
    const t = setInterval(load, 10 * 60_000)
    return () => { alive = false; clearInterval(t) }
  }, [user])
  const shown = items.filter((a) => !dismissed.has(a.id))
  if (!user || shown.length === 0) return null
  const dismiss = (id) => {
    const next = new Set([...dismissed, id])
    setDismissed(next)
    // keep only ids that are still live, so the list doesn't grow forever
    try { localStorage.setItem(KEY, JSON.stringify([...next].filter((x) => items.some((a) => a.id === x)))) } catch { /* ignore */ }
  }
  return shown.map((a) => {
    const Icon = ICONS[a.tone] || Megaphone
    const external = a.link_url?.startsWith('https://')
    return (
      <div key={a.id} className={`verify-banner announcement tone-${a.tone}`} role="status">
        <Icon size={17} aria-hidden />
        <span className="grow">{a.message}</span>
        {a.link_url && (external
          ? <a className="btn btn-ghost btn-sm" href={a.link_url} target="_blank" rel="noopener noreferrer">{a.link_label || 'Read more'}</a>
          : <Link className="btn btn-ghost btn-sm" to={a.link_url}>{a.link_label || 'Read more'}</Link>)}
        <button type="button" className="icon-btn" onClick={() => dismiss(a.id)} title="Dismiss" aria-label="Dismiss this announcement"><X size={16} /></button>
      </div>
    )
  })
}
