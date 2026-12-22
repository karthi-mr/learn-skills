// The all-access pass: every course for 30 or 365 days, paid once with Razorpay — no automatic renewal.
// Buying while a pass is active adds the days after it (backend/app/pricing.py grant_pass).
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { CalendarClock, Check, CreditCard, Crown, Gift, Infinity as InfinityIcon, Sparkles } from 'lucide-react'
import { api } from '../api'
import { Page } from '../components/ui'
import { loadRazorpay, payWithRazorpay, rupees } from '../components/UnlockDialog'

const fmt = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

export default function PassPage() {
  const [info, setInfo] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(null)

  const load = () => api.passInfo().then(setInfo).catch((e) => setError(e.message))
  useEffect(() => { load() }, [])

  const buy = async (plan) => {
    setBusy(plan.slug); setError(''); setDone(null)
    try {
      const r = await api.passCheckout(plan.slug)
      await loadRazorpay()
      const v = await payWithRazorpay(r.order)
      setDone(v)
      await load()
    } catch (e) { if (!e.cancelled) setError(e.message); else setError(e.message) } finally { setBusy('') }
  }

  if (!info) return <Page className="pass-wrap">{error ? <p className="form-error">{error}</p> : <div className="skeleton" style={{ height: 320 }} />}</Page>
  if (info.all_free) {
    return (
      <Page className="pass-wrap">
        <div className="card empty-state">
          <div className="empty-icon"><Gift size={34} /></div>
          <h2>Every course is free right now</h2>
          <p className="muted">You don&apos;t need a pass: enroll in any of the {info.courses} courses and start learning.</p>
          <Link className="btn btn-primary" to="/topics">See the courses</Link>
        </div>
      </Page>
    )
  }
  const cur = info.current
  const best = info.plans.length > 1 ? info.plans.reduce((a, b) => (b.per_month_paise < a.per_month_paise ? b : a)) : null
  return (
    <Page className="pass-wrap">
      <div className="pass-page">
        <header className="pass-hero">
          <span className="pass-kicker"><Crown size={14} /> All-access pass</span>
          <h1>Every course. <span className="grad">One price.</span></h1>
          <p className="muted">All {info.courses} SkillForge courses — lessons, projects, exams and certificates — for as long as your pass runs.
            You pay once; it never renews on its own.</p>
          {cur && (
            <div className="pass-current" role="status">
              <CalendarClock size={18} />
              <span>Your pass is active until <strong>{fmt(cur.ends_at)}</strong> · {cur.days_left} day{cur.days_left === 1 ? '' : 's'} left.
                Buying again adds the days after it.</span>
            </div>
          )}
          {info.referral_percent_off > 0 && (
            <div className="pass-ref"><Gift size={16} /> Your friend&apos;s invite takes {info.referral_percent_off}% off your first purchase — prices below include it.</div>
          )}
        </header>

        {done && <div className="pass-done" role="status"><Check size={18} /> Payment received — your pass is on. Receipt {done.receipt}.</div>}
        {error && <p className="form-error">{error}</p>}

        {info.plans.length === 0 ? (
          <p className="muted">The all-access pass isn&apos;t on sale right now. You can still <Link to="/topics">unlock courses one at a time</Link>.</p>
        ) : (
          <div className="pass-plans">
            {info.plans.map((p) => (
              <article key={p.slug} className={`card pass-plan${best?.slug === p.slug ? ' best' : ''}`}>
                {best?.slug === p.slug && <span className="pass-badge"><Sparkles size={12} /> Best value</span>}
                <h2>{p.title}</h2>
                <div className="pass-price">
                  {p.final_paise !== p.price_paise && <s className="muted">{rupees(p.price_paise)}</s>}
                  <strong>{rupees(p.final_paise)}</strong>
                  <span className="muted">/ {p.days} days</span>
                </div>
                <p className="muted small">≈ {rupees(p.per_month_paise)} a month</p>
                <ul className="pass-perks">
                  <li><InfinityIcon size={15} /> All {info.courses} courses, every module</li>
                  <li><Check size={15} /> Projects, module tests and final exams</li>
                  <li><Check size={15} /> Certificates you keep after the pass ends</li>
                  <li><Check size={15} /> No auto-renewal — buy again only if you want</li>
                </ul>
                {info.payments_enabled ? (
                  <button type="button" className={`btn ${best?.slug === p.slug ? 'btn-primary' : 'btn-ghost'} pass-buy`} disabled={!!busy} onClick={() => buy(p)}>
                    <CreditCard size={16} /> {busy === p.slug ? 'Opening payment…' : cur ? `Add ${p.days} days` : `Get ${p.title.toLowerCase()}`}
                  </button>
                ) : <p className="muted small">Online payment isn&apos;t switched on yet.</p>}
              </article>
            ))}
          </div>
        )}
        <p className="muted small pass-legal">Courses you already unlocked stay yours. When a pass ends, progress and certificates are kept; locked modules lock again.
          By paying you agree to the <a href="/terms">Terms</a> and the <a href="/refund">refund policy</a>.</p>
      </div>
    </Page>
  )
}
