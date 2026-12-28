// Admin: course prices (₹ and XP), coupons, payments received, and opening or closing a course for one learner.
import { useEffect, useState } from 'react'
import { BadgePercent, CheckCircle2, Crown, Globe, IndianRupee, KeyRound, Loader2, Lock, Plus, Receipt, RotateCcw, Trash2 } from 'lucide-react'
import { api } from '../api'
import { confirmDialog } from './Dialog'
import Modal from './Modal'
import { rupees, xpText } from './UnlockDialog'

const fmtDate = (s) => (s ? new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
const METHODS = { paid: 'Paid', xp: 'XP', coupon: 'Coupon', admin: 'Given', legacy: 'Before prices', free: 'Free' }

/** The "Paid courses" switch: off (the default), every course is free; on, enrolling asks for the course's price. */
export function PaidSwitch() {
  const [s, setS] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  useEffect(() => { api.adminPaidCourses().then(setS).catch((e) => setError(e.message)) }, [])
  const flip = async () => {
    const on = !s.paid
    const kept = s.joined_free
    if (!(await confirmDialog(on ? {
      title: 'Turn on paid courses?',
      message: `Learners will be asked for the course price when they enroll.${kept ? ` ${kept} enrollment${kept === 1 ? '' : 's'} made while courses were free will stay free.` : ''}${s.payments_enabled ? '' : ' Online payment is not set up yet, so learners could only use XP or a coupon.'}`,
      confirmLabel: 'Turn on',
    } : {
      title: 'Make every course free?',
      message: 'Every module opens to every learner at once, and nothing can be bought. Your prices are kept for when you turn this back on.',
      confirmLabel: 'Make free',
    }))) return
    setBusy(true); setError(''); setNote('')
    try {
      const r = await api.adminSetPaidCourses(on)
      setS(r)
      setNote(on ? `Paid courses are on.${r.kept ? ` ${r.kept} free enrollment${r.kept === 1 ? '' : 's'} kept.` : ''}` : 'Every course is free now.')
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return (
    <section className="card insights-card admin-paid">
      <div className="row center-v">
        <IndianRupee size={20} aria-hidden />
        <div className="grow">
          <h2 id="paid-courses">Paid courses</h2>
          <p className="muted small">{!s ? 'Loading…' : s.paid ? 'On: enrolling asks for the course price below. Module 1 can be tried free.' : 'Off: every course is free for everyone. The prices below are saved but not charged.'}</p>
        </div>
        <button type="button" role="switch" aria-checked={!!s?.paid} aria-labelledby="paid-courses" className="switch" onClick={flip} disabled={!s || busy}><span className="switch-knob" /></button>
      </div>
      {s?.paid && !s.payments_enabled && <p className="small verify-bad">Online payment is off — set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env (see .env.example). Learners can only unlock with XP or coupons.</p>}
      {note && <p className="small ok-text" role="status">{note}</p>}
      {error && <div className="form-error">{error}</div>}
    </section>
  )
}

export function RevenueSummary({ o }) {
  const methods = Object.entries(o.unlocks_by_method || {})
  return (
    <section className="card insights-card admin-revenue">
      <div className="admin-revenue-row">
        <div><div className="muted small">Revenue (all time)</div><strong className="admin-big">{rupees(o.revenue_paise)}</strong></div>
        <div><div className="muted small">Last 30 days</div><strong className="admin-big">{rupees(o.revenue_30d_paise)}</strong></div>
        <div><div className="muted small">Courses sold</div><strong className="admin-big">{o.sales}</strong> <span className="muted small">· {o.sales_7d} this week</span></div>
        <div className="grow">
          <div className="muted small">Unlocks by how</div>
          <div className="admin-methods">{methods.length ? methods.map(([m, n]) => <span key={m} className="tag">{METHODS[m] || m} · {n}</span>) : <span className="muted small">none yet</span>}</div>
        </div>
      </div>
      <p className="muted small">Amounts include GST; Razorpay's fee (about 2%) is taken before payouts reach your bank.</p>
    </section>
  )
}

function PriceRow({ p, onSaved }) {
  const [price, setPrice] = useState(String(p.price_paise / 100))
  const [xp, setXp] = useState(String(p.xp_cost))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => { setPrice(String(p.price_paise / 100)); setXp(String(p.xp_cost)) }, [p.price_paise, p.xp_cost])
  const dirty = Number(price) * 100 !== p.price_paise || Number(xp) !== p.xp_cost
  const valid = /^\d{1,6}$/.test(price) && /^\d{1,7}$/.test(xp)
  const save = async () => {
    setBusy(true); setErr('')
    try { onSaved({ ...p, ...(await api.adminSetPrice(p.slug, Number(price), Number(xp))) }) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const reset = async () => {
    setBusy(true); setErr('')
    try { onSaved({ ...p, ...(await api.adminResetPrice(p.slug)) }) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <tr>
      <td><strong>{p.title}</strong><div className="muted small">{p.tier} · {p.modules} modules{p.custom && <> · default {rupees(p.default_price_paise)} / {xpText(p.default_xp_cost)}</>}</div>{err && <div className="form-error small">{err}</div>}</td>
      <td><label className="admin-money"><span aria-hidden>₹</span><input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.trim())} aria-label={`${p.title} price in rupees`} /></label></td>
      <td><input className="admin-xp" inputMode="numeric" value={xp} onChange={(e) => setXp(e.target.value.trim())} aria-label={`${p.title} XP cost`} /></td>
      <td className="num">{p.sales}</td>
      <td className="num admin-nowrap">{rupees(p.revenue_paise)}</td>
      <td><div className="admin-row-actions">
        <button type="button" className="btn btn-primary btn-sm" disabled={!dirty || !valid || busy} onClick={save}>Save</button>
        {p.custom && <button type="button" className="icon-btn" onClick={reset} disabled={busy} title="Back to the default price" aria-label={`Reset ${p.title} to the default price`}><RotateCcw size={14} /></button>}
      </div></td>
    </tr>
  )
}

export function PricesCard() {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => { api.adminPricing().then(setRows).catch((e) => setError(e.message)) }, [])
  return (
    <section className="card insights-card">
      <h2 className="section-title"><IndianRupee size={18} /> Course prices</h2>
      <p className="muted small">In rupees, GST included. Module 1 is always a free preview. Price 0 makes a course free for everyone; XP 0 means it can't be unlocked with XP. Learners earn about 5,000–6,000 XP finishing a standard course.</p>
      {error && <div className="form-error">{error}</div>}
      {!rows ? <Loader2 size={18} className="spin" /> : (
        <div className="admin-table-wrap">
          <table className="insights-table admin-prices">
            <thead><tr><th>Course</th><th>Price</th><th>XP to unlock</th><th className="num">Sold</th><th className="num">Revenue</th><th /></tr></thead>
            <tbody>{rows.map((p) => <PriceRow key={p.slug} p={p} onSaved={(n) => setRows((l) => l.map((x) => (x.slug === n.slug ? n : x)))} />)}</tbody>
          </table>
        </div>
      )}
    </section>
  )
}

const EMPTY = { code: '', kind: 'percent', value: '', topic_slug: '', max_uses: '', valid_until: '', note: '', featured: false }

export function CouponsCard() {
  const [rows, setRows] = useState(null)
  const [courses, setCourses] = useState([])
  const [f, setF] = useState(EMPTY)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const load = () => api.adminCoupons().then(setRows).catch((e) => setMsg({ bad: true, text: e.message }))
  useEffect(() => { load(); api.adminPricing().then((l) => setCourses(l.map((c) => ({ slug: c.slug, title: c.title })))).catch(() => {}) }, [])
  const set = (k) => (e) => setF({ ...f, [k]: k === 'code' ? e.target.value.toUpperCase() : e.target.value })

  const create = async (e) => {
    e.preventDefault()
    setBusy(true); setMsg(null)
    try {
      const body = {
        code: f.code.trim(), topic_slug: f.topic_slug || null, note: f.note.trim(), featured: f.featured,
        max_uses: f.max_uses ? Number(f.max_uses) : null, valid_until: f.valid_until || null,
        ...(f.kind === 'percent' ? { percent_off: Number(f.value) } : { amount_off_rupees: Number(f.value) }),
      }
      const c = await api.adminCreateCoupon(body)
      setRows((l) => [c, ...(l || [])]); setF(EMPTY); setMsg({ text: `${c.code} is live: ${c.label}.` })
    } catch (err) { setMsg({ bad: true, text: err.message }) } finally { setBusy(false) }
  }
  const toggle = async (c) => {
    try { const n = await api.adminSetCouponActive(c.id, !c.active); setRows((l) => l.map((x) => (x.id === c.id ? n : x))) } catch (e) { setMsg({ bad: true, text: e.message }) }
  }
  const feature = async (c) => {
    try { const n = await api.adminSetCouponFeatured(c.id, !c.featured); setRows((l) => l.map((x) => (x.id === c.id ? n : x))) } catch (e) { setMsg({ bad: true, text: e.message }) }
  }
  const remove = async (c) => {
    if (!(await confirmDialog({ title: `Delete ${c.code}?`, message: 'It has never been used, so nothing else changes.', confirmLabel: 'Delete coupon', danger: true }))) return
    try { await api.adminDeleteCoupon(c.id); setRows((l) => l.filter((x) => x.id !== c.id)) } catch (e) { setMsg({ bad: true, text: e.message }) }
  }

  return (
    <section className="card insights-card">
      <h2 className="section-title"><BadgePercent size={18} /> Coupons</h2>
      <form className="admin-coupon-form" onSubmit={create}>
        <label className="acf-field"><span>Code</span>
          <input className="acf-code" value={f.code} onChange={set('code')} placeholder="WELCOME20" maxLength={20} required spellCheck={false} autoComplete="off" />
        </label>
        <div className="acf-field"><span id="acf-discount">Discount</span>
          <div className="acf-pair" role="group" aria-labelledby="acf-discount">
            <select value={f.kind} onChange={set('kind')} aria-label="Discount type"><option value="percent">% off</option><option value="flat">₹ off</option></select>
            <input value={f.value} onChange={set('value')} inputMode="numeric" placeholder={f.kind === 'percent' ? '20' : '100'} required aria-label={f.kind === 'percent' ? 'Percent off' : 'Rupees off'} />
          </div>
        </div>
        <label className="acf-field"><span>Course</span>
          <select value={f.topic_slug} onChange={set('topic_slug')}><option value="">Every course</option>{courses.map((c) => <option key={c.slug} value={c.slug}>{c.title}</option>)}</select>
        </label>
        <label className="acf-field"><span>Max uses</span>
          <input value={f.max_uses} onChange={set('max_uses')} inputMode="numeric" placeholder="No limit" />
        </label>
        <label className="acf-field"><span>Last day</span>
          <input type="date" value={f.valid_until} onChange={set('valid_until')} title="Optional — leave empty for no end date" />
        </label>
        <label className="acf-field"><span>Note</span>
          <input value={f.note} onChange={set('note')} maxLength={200} placeholder="Only admins see it, e.g. Diwali sale" />
        </label>
        <div className="acf-foot">
          <label className="acf-check"><input type="checkbox" checked={f.featured} onChange={(e) => setF({ ...f, featured: e.target.checked })} /> Show as an offer on course cards</label>
          <button className="btn btn-primary" disabled={busy || !f.code.trim() || !f.value}><Plus size={15} /> Create coupon</button>
          <span className="muted small">Max uses and last day are optional. Each learner can use a coupon once; a 100% coupon unlocks the course without a payment.</span>
        </div>
      </form>
      {msg && <div className={msg.bad ? 'form-error' : 'form-ok'}>{msg.text}</div>}
      {!rows ? <Loader2 size={18} className="spin" /> : rows.length ? (
        <div className="admin-table-wrap">
          <table className="insights-table">
            <thead><tr><th>Code</th><th>Discount</th><th className="num">Used</th><th>Last day</th><th>State</th><th>On cards</th><th /></tr></thead>
            <tbody>{rows.map((c) => (
              <tr key={c.id}>
                <td><strong className="mono">{c.code}</strong>{c.note && <div className="muted small">{c.note}</div>}</td>
                <td>{c.label}</td>
                <td className="num">{c.uses}{c.max_uses ? ` / ${c.max_uses}` : ''}</td>
                <td className="admin-nowrap">{c.valid_until ? fmtDate(new Date(new Date(c.valid_until).getTime() - 60_000)) : '—'}</td>
                <td><span className={`coupon-state cs-${c.state.replace(' ', '-')}`}>{c.state}</span></td>
                <td>
                  <button type="button" role="switch" aria-checked={!!c.featured} className={`switch ${c.featured ? 'on' : ''}`} onClick={() => feature(c)}
                    aria-label={`Show ${c.code} as an offer on course cards`} title={c.featured ? 'Shown to learners on course cards — click to hide' : 'Click to show it to learners on course cards'}>
                    <span className="switch-knob" />
                  </button>
                </td>
                <td><div className="admin-row-actions">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => toggle(c)}>{c.active ? 'Switch off' : 'Switch on'}</button>
                  {c.uses === 0 && <button type="button" className="icon-btn" onClick={() => remove(c)} aria-label={`Delete ${c.code}`} title="Delete"><Trash2 size={14} /></button>}
                </div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p className="muted">No coupons yet.</p>}
    </section>
  )
}

export function PaymentsCard() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => { api.adminPayments({ limit: 20 }).then(setData).catch((e) => setError(e.message)) }, [])
  return (
    <section className="card insights-card">
      <h2 className="section-title"><Receipt size={18} /> Latest payments {data && <span className="muted small">· {data.total} in all</span>}</h2>
      {error && <div className="form-error">{error}</div>}
      {!data ? <Loader2 size={18} className="spin" /> : data.payments.length ? (
        <div className="admin-table-wrap">
          <table className="insights-table">
            <thead><tr><th>Receipt</th><th>Learner</th><th>Course</th><th className="num">Paid</th><th>Coupon</th><th>Date</th></tr></thead>
            <tbody>{data.payments.map((p) => (
              <tr key={p.id}>
                <td className="admin-nowrap"><span className="mono">{p.receipt}</span><div className="muted small mono">{p.payment_id}</div></td>
                <td>{p.email}{p.user_id == null && <span className="muted small"> · account deleted</span>}</td>
                <td>{p.course}</td>
                <td className="num admin-nowrap">{rupees(p.amount_paise)}{p.discount_paise > 0 && <div className="muted small">of {rupees(p.list_price_paise)}</div>}</td>
                <td>{p.coupon || '—'}</td>
                <td className="admin-nowrap">{fmtDate(p.paid_at)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p className="muted">No payments yet.</p>}
    </section>
  )
}

/** One learner's courses: which are open and how, and give or take one away. */
export function LearnerAccess({ user, onClose }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [given, setGiven] = useState('')
  const load = () => api.adminUserAccess(user.id).then(setData).catch((e) => setError(e.message))
  useEffect(() => { load() }, [user.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const flip = async (c) => {
    if (c.unlocked && !(await confirmDialog({
      title: `Take ${c.title} away from ${user.name}?`,
      message: `Their progress is kept, and any XP they spent on it comes back.${c.method === 'paid' ? ' This doesn\'t refund the payment — do that in the Razorpay dashboard.' : ''}`,
      confirmLabel: 'Take it away', danger: true,
    }))) return
    setBusy(c.slug); setError('')
    try { await (c.unlocked ? api.adminRevokeAccess(user.id, c.slug) : api.adminGrantAccess(user.id, c.slug)); await load() } catch (e) { setError(e.message) } finally { setBusy('') }
  }
  const givePass = async (p) => {
    // passes run one after another, so a new one starts when the current one ends (pricing.grant_pass)
    const until = new Date((data.pass_ends_at ? new Date(data.pass_ends_at).getTime() : Date.now()) + p.days * 86_400_000)
    if (!(await confirmDialog({
      title: `Give ${user.name} the ${p.title.toLowerCase()} pass?`,
      message: `It's free for them and opens every course until ${fmtDate(until)}.${data.pass_ends_at ? ` The ${p.days} days are added after their current pass.` : ''}`,
      confirmLabel: 'Give pass',
    }))) return
    setBusy(`pass:${p.slug}`); setError(''); setGiven('')
    try {
      const r = await api.adminGivePass(user.id, p.slug)
      setGiven(`Done. Every course is open to ${user.name} until ${fmtDate(r.ends_at)}.`)
      await load()
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }
  const takePass = async (p) => {
    const later = data.passes.some((x) => x.id !== p.id && new Date(x.starts_at) >= new Date(p.ends_at))
    if (!(await confirmDialog({
      title: `Take back ${user.name}'s ${p.title.toLowerCase()} pass?`,
      message: `It ends right now. Their progress stays, and so do courses they unlocked one by one.${later ? ' Their next pass moves forward, so they keep all its days.' : ''}${p.paid ? ` This doesn't refund the ${rupees(p.amount_paise)} they paid — do that in the Razorpay dashboard.` : ''}`,
      confirmLabel: 'Take it back', danger: true,
    }))) return
    setBusy(`take:${p.id}`); setError(''); setGiven('')
    try {
      const r = await api.adminTakePass(user.id, p.id)
      setGiven(r.ends_at ? `Done. The pass is gone; another one keeps every course open until ${fmtDate(r.ends_at)}.` : `Done. ${user.name} has no pass now.`)
      await load()
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }
  const hideProfile = async () => {
    const hide = !data.profile.hidden
    if (hide && !(await confirmDialog({
      title: `Hide ${user.name}'s public profile?`,
      message: `/u/${data.profile.handle} stops opening at once, and they can't turn it back on themselves. Their courses and certificates aren't affected.`,
      confirmLabel: 'Hide profile', danger: true,
    }))) return
    setBusy('profile'); setError('')
    try { await api.adminHideProfile(user.id, hide); await load() } catch (e) { setError(e.message) } finally { setBusy('') }
  }
  return (
    <Modal title={`${user.name}'s courses`} icon={KeyRound} onClose={onClose} wide>
      <p className="muted small">{user.email} · give a course for free (e.g. a scholarship), or take one back after a refund.</p>
      {error && <div className="form-error">{error}</div>}
      {!data ? <Loader2 size={18} className="spin" /> : (<>
        <section className="admin-give-pass" aria-label="All-access pass">
          <Crown size={18} className="pass-ico" />
          <div className="grow">
            <strong>All-access pass</strong>
            <div className="muted small">{data.pass_ends_at ? `Every course is open until ${fmtDate(data.pass_ends_at)}` : 'No pass right now'}</div>
          </div>
          {data.pass_plans.map((p) => (
            <button key={p.slug} type="button" className="btn btn-ghost btn-sm" onClick={() => givePass(p)} disabled={!!busy}>
              {busy === `pass:${p.slug}` ? 'Giving…' : `Give ${p.days} days`}
            </button>
          ))}
        </section>
        {data.passes?.length > 0 && (
          <ul className="admin-access-list admin-passes" aria-label="Passes">
            {data.passes.map((p) => (
              <li key={p.id}>
                <Crown size={14} className="pass-ico" />
                <span className="grow">{p.title} pass<span className="muted small"> · {p.paid ? `paid ${rupees(p.amount_paise)}` : 'given for free'} · {new Date(p.starts_at) > new Date() ? `from ${fmtDate(p.starts_at)} ` : ''}until {fmtDate(p.ends_at)}</span></span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => takePass(p)} disabled={!!busy}>{busy === `take:${p.id}` ? 'Taking back…' : 'Take back'}</button>
              </li>
            ))}
          </ul>
        )}
        {data.profile && (
          <ul className="admin-access-list" aria-label="Public profile">
            <li>
              <Globe size={14} className="muted" />
              <span className="grow">{data.profile.public && !data.profile.hidden ? <a href={`/u/${data.profile.handle}`} target="_blank" rel="noreferrer">Public profile</a> : 'Public profile'}<span className="muted small"> · /u/{data.profile.handle} · {data.profile.hidden ? 'hidden by an admin' : data.profile.public ? 'on' : 'turned off'}</span></span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={hideProfile} disabled={!!busy}>{data.profile.hidden ? 'Allow again' : 'Hide'}</button>
            </li>
          </ul>
        )}
        {given && <p className="small ok-text" role="status">{given}</p>}
        <ul className="admin-access-list">
          {data.courses.map((c) => (
            <li key={c.slug}>
              {c.unlocked ? <CheckCircle2 size={15} className="ok" /> : <Lock size={14} className="muted" />}
              <span className="grow">{c.title}{c.unlocked && <span className="muted small"> · {c.free ? 'free course' : `${c.method_label}${c.at ? `, ${fmtDate(c.at)}` : ''}`}</span>}</span>
              {!c.free && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => flip(c)} disabled={busy === c.slug}>{c.unlocked ? 'Take away' : 'Give'}</button>
              )}
            </li>
          ))}
        </ul>
      </>)}
    </Modal>
  )
}
