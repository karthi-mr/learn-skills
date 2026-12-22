// Unlocking a course: pay with Razorpay (UPI, cards, netbanking, wallets), spend XP, or use a coupon.
// Module 1 of every course is a free preview; this dialog opens from the course page, a locked module or a locked lesson.
import { useEffect, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router'
import { ArrowRight, BadgePercent, CheckCircle2, CreditCard, Crown, Gift, IndianRupee, Lock, Sparkles, Ticket } from 'lucide-react'
import { api } from '../api'
import Modal from './Modal'

/** ₹449 / ₹224.50 — Indian digit grouping (₹1,00,000). */
export const rupees = (paise) => {
  const r = (paise || 0) / 100
  return `₹${r.toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 })}`
}
export const xpText = (n) => `${(n || 0).toLocaleString('en-IN')} XP`

// ---- offers: featured coupons + the learner's nearest XP unlock, fetched once and shared by every card
let offersState = null
let offersLoading = null
const listeners = new Set()
function loadOffers() {
  offersLoading ||= api.myOffers()
    .then((o) => { offersState = o })
    .catch(() => { offersState = { offers: [], next_xp_unlock: null, xp_balance: 0, xp_affordable: 0 } })
    .finally(() => { offersLoading = null; listeners.forEach((l) => l()) })
  return offersLoading
}
if (typeof window !== 'undefined') {
  window.addEventListener('skillforge:progress', () => { if (offersState) loadOffers() })
  window.addEventListener('skillforge:logout', () => { offersState = null })
}
/** { offers, next_xp_unlock, xp_balance, xp_affordable } or null while loading. */
export function useOffers() {
  const state = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => offersState)
  useEffect(() => { if (!offersState && !offersLoading) loadOffers() }, [])
  return state
}

/** The featured coupon that takes the most off this course's price, or null. */
export function bestOffer(offers, slug, pricePaise) {
  let best = null
  for (const o of offers?.offers || []) {
    if (o.topic_slug && o.topic_slug !== slug) continue
    const off = Math.min(pricePaise, o.percent_off ? Math.floor((pricePaise * o.percent_off + 5000) / 10000) * 100 : (o.amount_off_paise || 0))
    if (off > 0 && (!best || off > best.off)) best = { ...o, off, final: pricePaise - off, short: o.percent_off ? `${o.percent_off}% off` : `${rupees(off)} off` }
  }
  return best
}

let razorpayScript = null
export function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve()
  razorpayScript ||= new Promise((resolve, reject) => {
    const s = Object.assign(document.createElement('script'), { src: 'https://checkout.razorpay.com/v1/checkout.js', async: true })
    s.onload = () => resolve()
    s.onerror = () => { razorpayScript = null; reject(new Error("Couldn't load the payment window. Check your connection and try again.")) }
    document.body.appendChild(s)
  })
  return razorpayScript
}

/** Open Razorpay Checkout for an order; resolves with what our server says after checking the payment. */
export function payWithRazorpay(order) {
  return new Promise((resolve, reject) => {
    const rzp = new window.Razorpay({
      key: order.key, order_id: order.order_id, amount: order.amount, currency: order.currency,
      name: order.name, description: order.description, prefill: order.prefill,
      theme: { color: '#6366f1' },
      handler: (resp) => api.verifyPayment(resp).then(resolve, reject),
      modal: { ondismiss: () => reject(Object.assign(new Error('Payment cancelled — nothing was charged.'), { cancelled: true })) },
    })
    rzp.on('payment.failed', (r) => reject(new Error(r?.error?.description || 'The payment failed. Nothing was charged — try again or use another method.')))
    rzp.open()
  })
}

export default function UnlockDialog({ topic, onClose, onUnlocked, enrolling = false, onPreview }) {
  const [info, setInfo] = useState(null)
  const [error, setError] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState('')            // 'coupon' | 'pay' | 'xp'
  const [done, setDone] = useState(null)          // { how, receipt }

  const load = (coupon = '') => api.courseAccess(topic, coupon).then(setInfo)
  useEffect(() => { load().catch((e) => setError(e.message)) }, [topic]) // eslint-disable-line react-hooks/exhaustive-deps

  const finish = (how, receipt) => {
    setDone({ how, receipt })
    window.dispatchEvent(new Event('skillforge:progress'))
    onUnlocked?.()
  }

  const applyCoupon = async (e) => {
    e.preventDefault()
    if (!code.trim()) return
    setBusy('coupon'); setError('')
    try { await load(code.trim()) } catch (err) { setError(err.message) } finally { setBusy('') }
  }
  const clearCoupon = () => { setCode(''); load().catch(() => {}) }
  const coupon = info?.coupon?.valid ? info.coupon : null
  const offers = useOffers()
  const offer = info && !info.coupon ? bestOffer(offers, topic, info.price_paise) : null
  const applyOffer = async () => {
    setCode(offer.code); setBusy('coupon'); setError('')
    try { await load(offer.code) } catch (err) { setError(err.message) } finally { setBusy('') }
  }

  const pay = async () => {
    setBusy('pay'); setError('')
    try {
      const r = await api.checkout(topic, coupon?.code || '')
      if (r.unlocked) { finish('coupon'); return }
      await loadRazorpay()
      const v = await payWithRazorpay(r.order)
      finish('paid', v.receipt)
    } catch (err) {
      setError(err.message)
    } finally { setBusy('') }
  }

  const spendXp = async () => {
    setBusy('xp'); setError('')
    try { const r = await api.unlockWithXp(topic, coupon?.code || ''); finish(r.method === 'coupon' ? 'coupon' : 'xp') } catch (err) { setError(err.message) } finally { setBusy('') }
  }

  const verb = enrolling ? 'Enroll in' : 'Unlock'
  const title = `${verb} ${info ? info.title : 'this course'}`
  if (done) {
    return (
      <Modal title={title} icon={CheckCircle2} onClose={onClose}
        footer={<button type="button" className="btn btn-primary" onClick={onClose} data-autofocus>Start learning</button>}>
        <div className="unlock-done">
          <CheckCircle2 size={40} />
          <h3>{info?.title} is yours</h3>
          <p className="muted">
            {done.how === 'paid' ? <>Payment received — thank you! Your receipt <strong>{done.receipt}</strong> is under Account → Purchases.</>
              : done.how === 'xp' ? 'Unlocked with your XP. Every module, the final exam and the certificate are open now.'
                : 'Unlocked with your coupon. Every module, the final exam and the certificate are open now.'}
          </p>
        </div>
      </Modal>
    )
  }

  const xpCost = info ? (info.final_xp ?? info.xp_cost) : 0     // after a percentage coupon
  const xpShort = info ? Math.max(0, xpCost - info.xp_balance) : 0
  const xpPct = !info?.xp_cost ? 0 : xpCost === 0 ? 100 : Math.min(100, Math.round((info.xp_balance / xpCost) * 100))
  return (
    <Modal title={title} icon={Lock} onClose={onClose}>
      {!info ? (error ? <div className="form-error">{error}</div> : <p className="muted">Loading the price…</p>) : info.unlocked ? (
        <p className="muted">{info.method === 'pass' ? <>{info.title} is open with your <Link to="/pass" onClick={onClose}>all-access pass</Link>.</> : <>{info.title} is already open to you.</>}</p>
      ) : (
        <div className="unlock">
          <p className="muted small unlock-lead">{enrolling ? 'Pay once to enroll: every module, the projects, the final exam and the certificate — yours for good, no subscription.' : 'Module 1 is a free preview. Unlock to open every module, the projects, the final exam and the certificate — yours for good, no subscription.'}</p>
          {onPreview && (
            <p className="small unlock-preview">Not sure yet? <button type="button" className="link-btn small" onClick={onPreview}>Try module 1 free</button> and pay later.</p>
          )}

          <section className="unlock-option">
            <div className="unlock-option-head">
              <IndianRupee size={18} />
              <div className="grow">
                <strong>Buy the course</strong>
                <div className="muted small">One-time payment · prices include GST · UPI, cards, netbanking, wallets</div>
              </div>
              <div className="unlock-price">
                {(coupon || info.referral) && info.final_paise !== info.price_paise && <s className="muted">{rupees(info.price_paise)}</s>}
                <strong>{rupees(info.final_paise)}</strong>
              </div>
            </div>
            <form className="unlock-coupon" onSubmit={applyCoupon}>
              <Ticket size={15} aria-hidden />
              <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Coupon code" maxLength={300}
                aria-label="Coupon code" spellCheck={false} autoComplete="off" />
              {coupon
                ? <button type="button" className="btn btn-ghost btn-sm" onClick={clearCoupon}>Remove</button>
                : <button type="submit" className="btn btn-ghost btn-sm" disabled={!code.trim() || busy === 'coupon'}>Apply</button>}
            </form>
            {offer && (
              <div className="unlock-offer small">
                <BadgePercent size={14} /> <span className="grow">Offer: <strong className="mono">{offer.code}</strong> — {offer.label}, pay {rupees(offer.final)}</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={applyOffer} disabled={!!busy}>Apply</button>
              </div>
            )}
            {info.coupon && (
              <p className={`small unlock-coupon-msg ${info.coupon.valid ? 'ok' : 'bad'}`}>
                {info.coupon.valid ? <><BadgePercent size={13} /> {info.coupon.signed ? 'Signed code' : info.coupon.code}: {info.coupon.message} — you save {rupees(info.coupon.discount_paise)}{info.coupon.discount_xp > 0 && <> or {xpText(info.coupon.discount_xp)}</>}</> : info.coupon.message}
              </p>
            )}
            {info.referral && !info.coupon && (
              <p className="small unlock-coupon-msg ok"><Gift size={13} /> Friend&apos;s referral: {info.referral.percent_off}% off your first purchase — you save {rupees(info.referral.discount_paise)}</p>
            )}
            {info.final_paise === 0 ? (
              <button type="button" className="btn btn-primary unlock-btn" onClick={pay} disabled={!!busy}>
                <Ticket size={16} /> {busy === 'pay' ? 'Unlocking…' : 'Unlock free with this coupon'}
              </button>
            ) : info.payments_enabled ? (
              <button type="button" className="btn btn-primary unlock-btn" onClick={pay} disabled={!!busy}>
                <CreditCard size={16} /> {busy === 'pay' ? 'Opening payment…' : `Pay ${rupees(info.final_paise)}`}
              </button>
            ) : (
              <p className="muted small">Online payment isn't switched on yet — unlock with XP or a coupon for now.</p>
            )}
            {info.payments_enabled && info.final_paise > 0 && (
              <p className="muted small unlock-legal">By paying you agree to the <a href="/terms" target="_blank" rel="noopener">Terms</a>. See the{' '}
                <a href="/refund" target="_blank" rel="noopener">refund policy</a>.</p>
            )}
          </section>

          {info.xp_cost > 0 && !(coupon && info.final_paise === 0) && (     /* a 100% coupon: the button above already unlocks it */
            <section className="unlock-option">
              <div className="unlock-option-head">
                <Sparkles size={18} />
                <div className="grow">
                  <strong>Unlock with XP</strong>
                  <div className="muted small">Earn XP from quizzes, module tests, projects and final exams in any course</div>
                </div>
                <div className="unlock-price">
                  {xpCost !== info.xp_cost && <s className="muted">{xpText(info.xp_cost)}</s>}
                  <strong>{xpCost === 0 ? 'Free' : xpText(xpCost)}</strong>
                </div>
              </div>
              <div className="unlock-xp-bar" aria-hidden><span style={{ width: `${xpPct}%` }} /></div>
              <p className="muted small">
                You have <strong>{xpText(info.xp_balance)}</strong> to spend{xpShort > 0 ? <> — {xpText(xpShort)} to go. Your level stays the same when you spend XP.</> : '. Your level stays the same when you spend XP.'}
              </p>
              <button type="button" className="btn btn-ghost unlock-btn" onClick={spendXp} disabled={!!busy || xpShort > 0}>
                <Sparkles size={16} /> {busy === 'xp' ? 'Unlocking…' : xpCost === 0 ? 'Unlock free with this coupon' : `Spend ${xpText(xpCost)}`}
              </button>
            </section>
          )}
          {info.pass && (
            <Link to="/pass" className="unlock-pass" onClick={onClose}>
              <Crown size={18} />
              <span className="grow"><strong>Or open all {info.pass.courses} courses</strong>
                <span className="muted small"> with the all-access pass — {rupees(info.pass.price_paise)} for {info.pass.days} days, no auto-renewal</span></span>
              <ArrowRight size={16} />
            </Link>
          )}
          {error && <div className="form-error">{error}</div>}
        </div>
      )}
    </Modal>
  )
}

/** "₹449 · or 7,500 XP" chip / "Unlocked" for course cards and the course page. */
export function PriceChip({ access, compact = false, offer = null }) {
  if (!access) return null
  if (access.free) return <span className="price-chip free">Free</span>
  if (access.unlocked) return <span className="price-chip owned"><CheckCircle2 size={12} /> Unlocked</span>
  if (offer) {
    return (
      <span className="price-chip offer" title={`Use ${offer.code} at checkout: ${offer.label}`}>
        <s>{rupees(access.price_paise)}</s> {rupees(offer.final)} <span className="offer-tag"><BadgePercent size={11} /> {offer.short}</span>
      </span>
    )
  }
  return (
    <span className="price-chip" title={access.xp_cost ? `Module 1 free · unlock for ${rupees(access.price_paise)} or ${xpText(access.xp_cost)}` : undefined}>
      {rupees(access.price_paise)}{!compact && access.xp_cost > 0 && <span className="muted"> · or {xpText(access.xp_cost)}</span>}
    </span>
  )
}
