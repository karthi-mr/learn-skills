// Dashboard card: today's spaced-repetition flashcards (due reviews first, then a few new cards from passed lessons).
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, Layers, RotateCcw } from 'lucide-react'
import { api } from '../api'
import Markdown from './Markdown'

const days = (n) => (n === 1 ? 'tomorrow' : `in ${n} days`)

function untilText(iso) {
  if (!iso) return null
  const d = Math.round((new Date(`${iso}T00:00:00`) - new Date(new Date().toDateString())) / 86400000)
  return d <= 1 ? 'tomorrow' : `in ${d} days`
}

export default function FlashcardReview() {
  const [data, setData] = useState(null)
  const [state, setState] = useState('loading')      // loading | ready | error
  const [i, setI] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState({ good: 0, again: 0 })

  const load = () => {
    setState('loading')
    api.flashcards().then((d) => { setData(d); setI(0); setFlipped(false); setDone({ good: 0, again: 0 }); setState('ready') })
      .catch(() => setState('error'))
  }
  useEffect(load, [])

  const rate = async (grade) => {
    if (busy) return
    setBusy(true)
    try {
      const r = await api.gradeFlashcard(data.cards[i].id, grade)
      const was = data.cards[i]
      setData((d) => {   // keep the header counts live during the session
        const c = { ...d.counts }
        if (was.new) c.unseen -= 1
        if (was.box >= 4 && r.box < 4) { c.learned -= 1; c.learning += 1 }
        else if (was.box < 4 && r.box >= 4) { c.learned += 1; if (!was.new) c.learning -= 1 }
        else if (was.new) { if (r.box >= 4) c.learned += 1; else c.learning += 1 }
        return { ...d, counts: c, next_due: !d.next_due || r.due < d.next_due ? r.due : d.next_due }
      })
      setDone((d) => ({ ...d, [grade === 'again' ? 'again' : 'good']: d[grade === 'again' ? 'again' : 'good'] + 1 }))
      setFlipped(false)
      setI((x) => x + 1)
    } finally { setBusy(false) }
  }

  const card = data?.cards?.[i]
  const total = data?.cards?.length || 0
  const intervals = data?.intervals || [1, 3, 7]
  const nextBox = card ? Math.min(intervals.length, card.box + 1) : 1
  const easyBox = card ? Math.min(intervals.length, card.box + 2) : 2

  return (
    <section className="card dash-card flash-review" style={card ? { '--g1': card.topic.gradient[0] } : undefined}>
      <div className="dash-card-head">
        <h2 className="section-title"><Layers size={18} /> Flashcards</h2>
        {state === 'ready' && data.counts.eligible > 0 && (
          <span className="muted small">{data.counts.learned} learned · {data.counts.learning} in progress · {data.counts.unseen} new</span>
        )}
      </div>
      {state === 'loading' && <p className="muted">Shuffling today's cards…</p>}
      {state === 'error' && <p className="muted">Couldn't load your flashcards. Try again later.</p>}
      {state === 'ready' && data.counts.eligible === 0 && (
        <p className="muted">Pass a lesson quiz and that lesson's flashcards start coming back here on a spaced schedule
          (1 day → 3 → 7 → 16 → 35 → 90), so what you learn sticks.</p>
      )}
      {state === 'ready' && data.counts.eligible > 0 && !card && (
        <div className="flash-done">
          <strong>{total ? `Done for today — ${done.good} remembered, ${done.again} to see again tomorrow.` : 'All caught up!'}</strong>
          <span className="muted small">{data.next_due || done.good || done.again ? `Next cards are due ${untilText(data.next_due) || 'tomorrow'}.` : 'New cards arrive as you pass more lessons.'}</span>
          {total > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={load}><RotateCcw size={14} /> Check again</button>}
        </div>
      )}
      {state === 'ready' && card && (
        <>
          <div className="flash-progress">
            <span className="eyebrow">{card.topic.title} · {card.section.title}</span>
            <span className="muted small">{i + 1} / {total}{card.new ? ' · new card' : ''}</span>
          </div>
          <div className="flash-bar"><span style={{ width: `${(i / total) * 100}%` }} /></div>
          <AnimatePresence mode="wait">
            <motion.button key={`${card.id}-${flipped}`} type="button" className={`flash-review-card ${flipped ? 'back' : ''}`}
              onClick={() => setFlipped((f) => !f)} initial={{ opacity: 0, rotateX: -12 }} animate={{ opacity: 1, rotateX: 0 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }} aria-label={flipped ? 'Answer — click to see the question' : 'Question — click to reveal the answer'}>
              <Markdown>{flipped ? card.back : card.front}</Markdown>
              {!flipped && <span className="muted small flash-tap">Think of the answer, then click to reveal</span>}
            </motion.button>
          </AnimatePresence>
          {flipped ? (
            <div className="row gap-sm wrap flash-grades">
              <button type="button" className="btn btn-ghost btn-sm grade-again" disabled={busy} onClick={() => rate('again')}>Again <span className="muted small">tomorrow</span></button>
              <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => rate('good')}>Got it <span className="small">{days(intervals[nextBox - 1])}</span></button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => rate('easy')}>Easy <span className="muted small">{days(intervals[easyBox - 1])}</span></button>
            </div>
          ) : (
            <div className="row gap-sm wrap flash-grades">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setFlipped(true)}>Show answer</button>
              <Link className="btn btn-ghost btn-sm" to={`/learn/${card.topic.slug}/${card.module.slug}/${card.section.slug}`}>Open the lesson <ArrowRight size={14} /></Link>
            </div>
          )}
        </>
      )}
    </section>
  )
}
