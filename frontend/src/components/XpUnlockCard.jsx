// Dashboard: the course the learner's XP is closest to unlocking — "1,200 XP more to unlock React for free".
// Enrolled courses come first. With enough XP it offers the unlock right here.
import { useState } from 'react'
import { Link } from 'react-router'
import { ArrowRight, Sparkles, Unlock } from 'lucide-react'
import UnlockDialog, { rupees, useOffers, xpText } from './UnlockDialog'

export default function XpUnlockCard() {
  const offers = useOffers()
  const [open, setOpen] = useState(false)
  const next = offers?.next_xp_unlock
  if (!next || (!offers.xp_balance && !next.enrolled)) return null
  const pct = Math.min(100, Math.round((100 * offers.xp_balance) / next.xp_cost))
  const ready = next.xp_needed === 0
  const more = offers.xp_affordable - 1
  return (
    <section className={`card xp-unlock ${ready ? 'ready' : ''}`} aria-label="Unlock a course with XP">
      <div className="xp-unlock-icon">{ready ? <Unlock size={22} /> : <Sparkles size={22} />}</div>
      <div className="grow">
        <h2>
          {ready ? <>You have enough XP to unlock <Link to={`/learn/${next.slug}`}>{next.title}</Link> for free</>
            : <><strong>{xpText(next.xp_needed)}</strong> more to unlock <Link to={`/learn/${next.slug}`}>{next.title}</Link> for free</>}
        </h2>
        <div className="xp-unlock-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="XP towards this course">
          <span style={{ width: `${pct}%` }} />
        </div>
        <p className="muted small">
          {xpText(offers.xp_balance)} of {xpText(next.xp_cost)} · instead of paying {rupees(next.price_paise)}
          {ready && more > 0 && <> · or pick one of {more} other course{more === 1 ? '' : 's'} your XP covers</>}
          {!ready && ' · earn XP from quizzes, module tests, projects and final exams'}
        </p>
      </div>
      {ready
        ? <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}><Unlock size={16} /> Unlock with XP</button>
        : <Link className="btn btn-ghost" to={`/learn/${next.slug}`}>See the course <ArrowRight size={15} /></Link>}
      {open && <UnlockDialog topic={next.slug} onClose={() => setOpen(false)} />}
    </section>
  )
}
