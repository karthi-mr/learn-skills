// "Get a hint" under a failing project check: three hints, each more specific (a nudge → the idea → where to look),
// bought with XP and kept. With the Claude API on, they're written from the code in the editor; otherwise from the
// check itself. See backend app/project_hints.py.
import { useEffect, useState } from 'react'
import { Lightbulb, Loader2, Sparkles } from 'lucide-react'
import { api } from '../api'
import { savedProjectFiles } from '../lib/savedProject'
import Markdown from './Markdown'

const EVENT = 'skillforge:hints'

export default function HintShop({ topic, module, criterion, message }) {
  const [shop, setShop] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    const load = () => api.projectHints(topic, module).then((s) => { if (live) setShop(s) }).catch(() => { if (live) setShop(null) })
    load()
    window.addEventListener(EVENT, load)
    return () => { live = false; window.removeEventListener(EVENT, load) }
  }, [topic, module])

  if (!shop?.available) return null
  const have = shop.hints[criterion] || []
  const next = have.length + 1
  const cost = shop.costs[String(next)]
  const canAfford = cost != null && shop.balance >= cost

  const buy = async () => {
    setBusy(true); setError('')
    try {
      const files = shop.ai ? savedProjectFiles(topic, module) : {}
      setShop(await api.buyProjectHint(topic, module, { criterion_id: criterion, level: next, files, message: (message || '').slice(0, 20000) }))
      window.dispatchEvent(new Event(EVENT))
      window.dispatchEvent(new Event('skillforge:progress'))
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  return (
    <div className="hint-shop">
      {have.map((h) => (
        <div key={h.level} className="hint-bought">
          <div className="hint-bought-head">
            {h.source === 'ai' ? <Sparkles size={14} /> : <Lightbulb size={14} />} Hint {h.level} · {h.name}
            <span className="muted small">{h.source === 'ai' ? 'written for your code' : 'from the check'}</span>
          </div>
          <Markdown className="lesson-md">{h.text}</Markdown>
        </div>
      ))}
      {cost != null && (
        <div className="hint-buy">
          <button type="button" className="btn btn-ghost btn-sm" onClick={buy} disabled={busy || !canAfford}
            title={canAfford ? '' : `You have ${shop.balance} XP to spend`}>
            {busy ? <Loader2 size={14} className="spin" /> : <Lightbulb size={14} />}
            {' '}{have.length ? 'A more specific hint' : 'Get a hint'}: {shop.names[String(next)]} · {cost} XP
          </button>
          <span className="muted small">
            {canAfford ? `${shop.balance} XP to spend` : `${shop.balance} XP to spend — pass a quiz to earn more`}
            {shop.ai && next === 1 ? ' · Claude reads the code in your editor; it never gives the answer' : ''}
          </span>
        </div>
      )}
      {error && <div className="hint-error small">{error}</div>}
    </div>
  )
}
