// Admin → Sales: revenue for the last 30/90/365 days against the period before, a bar per day, what sells,
// how many learners pay, coupons, referrals and all-access passes — plus the pass prices. Data: backend/app/sales.py.
import { useEffect, useState } from 'react'
import { BadgePercent, Crown, Gift, IndianRupee, Receipt, ShoppingCart, TrendingDown, TrendingUp, Users } from 'lucide-react'
import { api } from '../api'
import { Loader } from './ui'
import { rupees } from './UnlockDialog'

const PERIODS = [[30, '30 days'], [90, '90 days'], [365, '12 months']]
const day = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })

function Tile({ icon: I, label, value, sub, tone = 'violet' }) {
  return (
    <div className={`tile card tone-${tone}`}>
      <div className="tile-icon"><I size={20} /></div>
      <div className="tile-value">{value}</div>
      <div className="tile-label">{label}</div>
      {sub && <div className="tile-sub muted small">{sub}</div>}
    </div>
  )
}

function RevenueBars({ series }) {
  // weekly buckets for long periods, so 365 bars don't turn into hairlines
  const size = series.length > 120 ? 7 : 1
  const bars = []
  for (let i = 0; i < series.length; i += size) {
    const chunk = series.slice(i, i + size)
    bars.push({ from: chunk[0].date, to: chunk[chunk.length - 1].date, paise: chunk.reduce((a, d) => a + d.paise, 0), orders: chunk.reduce((a, d) => a + d.orders, 0) })
  }
  const max = Math.max(1, ...bars.map((b) => b.paise))
  const W = 900; const H = 180; const gap = bars.length > 60 ? 1 : 2
  const bw = (W - gap * (bars.length - 1)) / bars.length
  return (
    <figure className="sales-chart">
      <svg viewBox={`0 0 ${W} ${H + 22}`} role="img" aria-label="Revenue per day">
        {[0.25, 0.5, 0.75, 1].map((f) => <line key={f} x1="0" x2={W} y1={H - H * f} y2={H - H * f} className="sales-grid" />)}
        {bars.map((b, i) => {
          const h = b.paise ? Math.max(3, (H - 4) * (b.paise / max)) : 0
          return (
            <rect key={b.from} x={i * (bw + gap)} y={H - h} width={bw} height={h} rx={Math.min(3, bw / 2)} className="sales-bar">
              <title>{size > 1 ? `${day(b.from)} – ${day(b.to)}` : day(b.from)}: {rupees(b.paise)} · {b.orders} order{b.orders === 1 ? '' : 's'}</title>
            </rect>
          )
        })}
        <text x="0" y={H + 16} className="sales-axis">{day(bars[0].from)}</text>
        <text x={W} y={H + 16} textAnchor="end" className="sales-axis">{day(bars[bars.length - 1].to)}</text>
        <text x="4" y="12" className="sales-axis">{rupees(max)}</text>
      </svg>
    </figure>
  )
}

function PassPrices() {
  const [plans, setPlans] = useState(null)
  const [edit, setEdit] = useState({})
  const [msg, setMsg] = useState('')
  useEffect(() => { api.adminPassPlans().then((p) => { setPlans(p); setEdit(Object.fromEntries(p.map((x) => [x.slug, { price: x.price_paise / 100, active: x.active }]))) }).catch((e) => setMsg(e.message)) }, [])
  if (!plans) return msg ? <div className="form-error">{msg}</div> : null
  const save = async (slug) => {
    setMsg('')
    try {
      const r = await api.adminSetPassPlan(slug, { price_rupees: Number(edit[slug].price), active: edit[slug].active })
      setPlans((ps) => ps.map((p) => (p.slug === slug ? r : p)))
      setMsg(`Saved the ${r.title.toLowerCase()} pass.`)
    } catch (e) { setMsg(e.message) }
  }
  return (
    <section className="card insights-card">
      <h2><Crown size={18} /> All-access pass prices</h2>
      <p className="muted small cb-lead">One payment opens every course for the pass length. Passes never renew on their own; buying again adds the days after the current pass.</p>
      <div className="pass-admin">
        {plans.map((p) => (
          <div key={p.slug} className="pass-admin-row">
            <strong className="grow">{p.title} <span className="muted small">· {p.days} days</span></strong>
            <label className="small">₹ <input type="number" min={1} max={1000000} value={edit[p.slug]?.price ?? ''} aria-label={`${p.title} price in rupees`}
              onChange={(e) => setEdit((x) => ({ ...x, [p.slug]: { ...x[p.slug], price: e.target.value } }))} /></label>
            <label className="small row center-v gap-xs"><input type="checkbox" checked={!!edit[p.slug]?.active}
              onChange={(e) => setEdit((x) => ({ ...x, [p.slug]: { ...x[p.slug], active: e.target.checked } }))} /> On sale</label>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => save(p.slug)}
              disabled={Number(edit[p.slug]?.price) * 100 === p.price_paise && edit[p.slug]?.active === p.active}>Save</button>
          </div>
        ))}
      </div>
      {msg && <p className="small muted">{msg}</p>}
    </section>
  )
}

export default function AdminSales() {
  const [days, setDays] = useState(30)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    setData(null)
    api.adminSales(days).then((d) => alive && setData(d)).catch((e) => alive && setError(e.message))
    return () => { alive = false }
  }, [days])
  if (error) return <div className="form-error">{error}</div>
  const change = data?.change_pct
  return (
    <>
      <section className="card insights-card">
        <div className="row between center-v wrap admin-users-head">
          <h2><IndianRupee size={18} /> Sales</h2>
          <div className="seg" role="group" aria-label="Period">
            {PERIODS.map(([d, label]) => <button key={d} type="button" className={days === d ? 'on' : ''} aria-pressed={days === d} onClick={() => setDays(d)}>{label}</button>)}
          </div>
        </div>
        {!data ? <Loader variant="inline" /> : (
          <>
            <div className="tiles sales-tiles">
              <Tile icon={IndianRupee} label="Revenue" value={rupees(data.revenue_paise)} tone="violet"
                sub={change == null ? `₹0 the ${days} days before` : <span className={change >= 0 ? 'ok-text' : 'bad-text'}>{change >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />} {change >= 0 ? '+' : ''}{change}% vs the {days} days before</span>} />
              <Tile icon={ShoppingCart} label="Orders" value={data.orders} tone="teal" sub={`average ${rupees(data.average_paise)}`} />
              <Tile icon={Users} label="Learners who paid" value={`${data.payer_pct}%`} tone="amber" sub={`${data.payers} of ${data.learners} enrolled learners, all time`} />
              <Tile icon={Crown} label="Active passes" value={data.passes_active} tone="pink" sub={`all time revenue ${rupees(data.all_time_paise)}`} />
            </div>
            <RevenueBars series={data.series} />
          </>
        )}
      </section>

      {data && (
        <div className="sales-grid-2">
          <section className="card insights-card">
            <h2><Receipt size={18} /> What sells</h2>
            {data.products.length ? (
              <table className="insights-table">
                <thead><tr><th>Course or pass</th><th className="num">Orders</th><th className="num">Revenue</th><th className="num">Discounts</th></tr></thead>
                <tbody>{data.products.map((p) => (
                  <tr key={p.key}><td>{p.kind === 'pass' && <Crown size={13} className="pass-ico" />} {p.title}</td><td className="num">{p.orders}</td>
                    <td className="num">{rupees(p.paise)}</td><td className="num muted">{p.discount_paise ? rupees(p.discount_paise) : '—'}</td></tr>
                ))}</tbody>
              </table>
            ) : <p className="muted">No paid orders in this period yet.</p>}
          </section>

          <section className="card insights-card">
            <h2><Users size={18} /> Enrolled → paid</h2>
            <p className="muted small cb-lead">Of the learners enrolled in each course, how many paid for it (all time; pass holders aren't counted here).</p>
            {data.conversion.length ? (
              <table className="insights-table">
                <thead><tr><th>Course</th><th className="num">Enrolled</th><th className="num">Paid</th><th>Rate</th></tr></thead>
                <tbody>{data.conversion.slice(0, 12).map((c) => (
                  <tr key={c.slug}><td>{c.title}</td><td className="num">{c.enrolled}</td><td className="num">{c.paid}</td>
                    <td className="ins-pct"><div className={`ins-pct-bar ${c.pct >= 20 ? 'easy' : c.pct >= 5 ? 'ok' : 'bad'}`}><span style={{ width: `${Math.min(100, c.pct)}%` }} /></div><strong>{c.pct}%</strong></td></tr>
                ))}</tbody>
              </table>
            ) : <p className="muted">No enrollments yet.</p>}
          </section>

          <section className="card insights-card">
            <h2><BadgePercent size={18} /> Coupons used</h2>
            {data.coupons.length ? (
              <table className="insights-table">
                <thead><tr><th>Code</th><th className="num">Uses</th><th className="num">Given off</th><th className="num">Paid</th></tr></thead>
                <tbody>{data.coupons.map((c) => (
                  <tr key={c.code}><td><code>{c.code}</code></td><td className="num">{c.uses}</td><td className="num">{rupees(c.discount_paise)}</td><td className="num">{rupees(c.paise)}</td></tr>
                ))}</tbody>
              </table>
            ) : <p className="muted">No coupons used on paid orders in this period.</p>}
          </section>

          <section className="card insights-card">
            <h2><Gift size={18} /> Referrals</h2>
            <dl className="invite-stats sales-ref">
              <div><dt>Signed up with an invite</dt><dd>{data.referrals.signed_up}</dd></div>
              <div><dt>Went on to buy</dt><dd>{data.referrals.bought}</dd></div>
              <div><dt>XP given to inviters</dt><dd>{data.referrals.xp_given.toLocaleString('en-IN')}</dd></div>
              <div><dt>Invited orders ({days} days)</dt><dd>{data.referrals.orders} · {rupees(data.referrals.paise)}</dd></div>
            </dl>
          </section>
        </div>
      )}
      <PassPrices />
    </>
  )
}
