/* ======================================================================== Explore (interactive maths)
   ```explore
   gradient-descent        ← one of: gradient-descent · softmax · normal · threshold · birthday
   ```
   Small slider-driven visuals for ideas that click when you can move them yourself. Pure SVG + React, no
   dependencies; everything is computed in the browser.
*/
import { useMemo, useState } from 'react'
import { SlidersHorizontal } from 'lucide-react'

// ---------------------------------------------------------------- maths helpers
function erf(x) {                       // Abramowitz & Stegun 7.1.26 (max error ≈ 1.5e-7)
  const s = Math.sign(x); x = Math.abs(x)
  const t = 1 / (1 + 0.3275911 * x)
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x)
  return s * y
}
const phi = (z) => 0.5 * (1 + erf(z / Math.SQRT2))                         // standard normal CDF
const normalPdf = (x, mu, sd) => Math.exp(-((x - mu) ** 2) / (2 * sd * sd)) / (sd * Math.sqrt(2 * Math.PI))
const fmt = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)).toLocaleString() : '—')
const pct = (v, d = 1) => `${fmt(100 * v, d)}%`

// ---------------------------------------------------------------- shared UI
function Slider({ label, value, min, max, step, onChange, display }) {
  return (
    <label className="explore-slider">
      <span className="explore-slider-head"><span>{label}</span><strong>{display ?? value}</strong></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} />
    </label>
  )
}

const W = 640, H = 266, P = { l: 44, r: 14, t: 14, b: 40 }
function makeScales(x0, x1, y0, y1) {
  const sx = (x) => P.l + ((x - x0) / (x1 - x0)) * (W - P.l - P.r)
  const sy = (y) => H - P.b - ((Math.min(Math.max(y, y0), y1) - y0) / (y1 - y0)) * (H - P.t - P.b)
  return { sx, sy }
}
function Axes({ sx, sy, xTicks, yTicks, xLabel, yLabel }) {
  return (
    <g>
      {yTicks.map((v) => (
        <g key={`y${v}`}>
          <line x1={P.l} x2={W - P.r} y1={sy(v)} y2={sy(v)} className="chart-grid" />
          <text x={P.l - 6} y={sy(v) + 4} textAnchor="end" className="chart-tick">{v}</text>
        </g>
      ))}
      {xTicks.map((v) => <text key={`x${v}`} x={sx(v)} y={H - P.b + 16} textAnchor="middle" className="chart-tick">{v >= 10000 ? v.toLocaleString() : v}</text>)}
      {xLabel && <text x={(P.l + W - P.r) / 2} y={H - 2} textAnchor="middle" className="chart-label">{xLabel}</text>}
      {yLabel && <text x={12} y={(P.t + H - P.b) / 2} textAnchor="middle" className="chart-label" transform={`rotate(-90 12 ${(P.t + H - P.b) / 2})`}>{yLabel}</text>}
    </g>
  )
}
const path = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')

function Frame({ title, hint, children, controls, readout }) {
  return (
    <figure className="explore">
      <div className="explore-head"><span className="explore-badge"><SlidersHorizontal size={13} /> Explore</span><strong>{title}</strong></div>
      {hint && <p className="muted small explore-hint">{hint}</p>}
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title}>{children}</svg>
      <div className="explore-controls">{controls}</div>
      {readout && <div className="explore-readout">{readout}</div>}
    </figure>
  )
}

// ---------------------------------------------------------------- 1. gradient descent on (x − 3)²
function GradientDescent() {
  const [lr, setLr] = useState(0.1)
  const [start, setStart] = useState(-1)
  const [steps, setSteps] = useState(8)
  const xs = useMemo(() => {
    const out = [start]
    for (let i = 0; i < steps; i++) out.push(out[i] - lr * 2 * (out[i] - 3))
    return out
  }, [lr, start, steps])
  const { sx, sy } = makeScales(-3, 9, 0, 40)
  const curve = Array.from({ length: 121 }, (_, i) => { const x = -3 + i * 0.1; return [sx(x), sy((x - 3) ** 2)] })
  const last = xs[xs.length - 1]
  const dist = xs.map((x) => Math.abs(x - 3))
  let status
  if (!Number.isFinite(last) || dist[dist.length - 1] > dist[0] + 1e-9) status = ['bad', 'Diverging — each step overshoots further. Lower the learning rate.']
  else if (dist[dist.length - 1] < 0.01) status = ['good', 'Converged to the minimum at x = 3.']
  else if (xs.length > 2 && (xs[1] - 3) * (xs[0] - 3) < 0) status = ['warn', 'Oscillating — jumping across the valley, but closing in.']
  else status = ['warn', 'Converging, but slowly — try more steps or a larger learning rate.']
  return (
    <Frame
      title="Gradient descent on L(x) = (x − 3)²"
      hint="Each step moves x by −η × slope, where the slope is 2(x − 3). Find a learning rate that's fast but stable."
      controls={<>
        <Slider label="Learning rate η" value={lr} min={0.01} max={1.1} step={0.01} onChange={setLr} />
        <Slider label="Starting x" value={start} min={-2} max={8} step={0.5} onChange={setStart} />
        <Slider label="Steps" value={steps} min={0} max={30} step={1} onChange={setSteps} />
      </>}
      readout={<>
        <span>After {steps} step{steps === 1 ? '' : 's'}: <strong>x = {fmt(last, 3)}</strong>, loss = <strong>{fmt((last - 3) ** 2, 4)}</strong></span>
        <span className={`explore-status ${status[0]}`}>{status[1]}</span>
      </>}
    >
      <Axes sx={sx} sy={sy} xTicks={[-3, 0, 3, 6, 9]} yTicks={[0, 10, 20, 30, 40]} xLabel="x" yLabel="loss" />
      <path d={path(curve)} className="explore-curve" />
      <path d={path(xs.filter((x) => x >= -3 && x <= 9).map((x) => [sx(x), sy((x - 3) ** 2)]))} className="explore-trail" />
      {xs.map((x, i) => (x >= -3 && x <= 9 ? (
        <circle key={i} cx={sx(x)} cy={sy((x - 3) ** 2)} r={i === xs.length - 1 ? 6 : 3.5} className={i === xs.length - 1 ? 'explore-dot now' : 'explore-dot'} />
      ) : null))}
      <line x1={sx(3)} x2={sx(3)} y1={sy(0)} y2={sy(40)} className="explore-guide" />
    </Frame>
  )
}

// ---------------------------------------------------------------- 2. softmax with temperature
const TOKENS = ['cat', 'dog', 'fox', 'owl']
function Softmax() {
  const [logits, setLogits] = useState([2, 1, 0.1, -1])
  const [temp, setTemp] = useState(1)
  const probs = useMemo(() => {
    const z = logits.map((l) => l / temp)
    const m = Math.max(...z)
    const e = z.map((v) => Math.exp(v - m))
    const s = e.reduce((a, b) => a + b, 0)
    return e.map((v) => v / s)
  }, [logits, temp])
  const entropy = -probs.reduce((a, p) => a + (p > 0 ? p * Math.log2(p) : 0), 0)
  const bw = (W - P.l - P.r) / TOKENS.length
  const { sy } = makeScales(0, 1, 0, 1)
  return (
    <Frame
      title="Softmax and temperature"
      hint="Logits are raw scores; softmax turns them into probabilities. Temperature divides the logits before softmax."
      controls={<>
        {TOKENS.map((t, i) => (
          <Slider key={t} label={`Logit for "${t}"`} value={logits[i]} min={-3} max={3} step={0.1}
            onChange={(v) => setLogits((ls) => ls.map((x, j) => (j === i ? v : x)))} />
        ))}
        <Slider label="Temperature T" value={temp} min={0.1} max={5} step={0.1} onChange={setTemp} />
      </>}
      readout={<>
        <span>Entropy: <strong>{fmt(entropy, 2)} bits</strong> (max {fmt(Math.log2(TOKENS.length), 2)} when all equal)</span>
        <span className="muted">Low T → nearly always the top token · high T → closer to uniform</span>
      </>}
    >
      {[0, 0.25, 0.5, 0.75, 1].map((v) => (
        <g key={v}><line x1={P.l} x2={W - P.r} y1={sy(v)} y2={sy(v)} className="chart-grid" />
          <text x={P.l - 6} y={sy(v) + 4} textAnchor="end" className="chart-tick">{v * 100}%</text></g>
      ))}
      {probs.map((p, i) => {
        const x = P.l + i * bw + bw * 0.18
        return (
          <g key={i}>
            <rect x={x} y={sy(p)} width={bw * 0.64} height={sy(0) - sy(p)} rx="6" className="explore-bar" />
            <text x={x + bw * 0.32} y={sy(p) - 6} textAnchor="middle" className="chart-label">{pct(p)}</text>
            <text x={x + bw * 0.32} y={H - P.b + 16} textAnchor="middle" className="chart-tick">{TOKENS[i]}</text>
          </g>
        )
      })}
    </Frame>
  )
}

// ---------------------------------------------------------------- 3. the normal distribution
function Normal() {
  const [mu, setMu] = useState(0)
  const [sd, setSd] = useState(1)
  const [x, setX] = useState(1)
  const { sx, sy } = makeScales(-8, 8, 0, 1.4)
  const pts = (a, b) => Array.from({ length: 161 }, (_, i) => { const v = a + ((b - a) * i) / 160; return [v, normalPdf(v, mu, sd)] })
  const area = (a, b) => {
    const p = pts(Math.max(a, -8), Math.min(b, 8)).map(([v, y]) => [sx(v), sy(y)])
    return `${path(p)} L${sx(Math.min(b, 8)).toFixed(1)},${sy(0)} L${sx(Math.max(a, -8)).toFixed(1)},${sy(0)} Z`
  }
  const z = (x - mu) / sd
  return (
    <Frame
      title="The normal distribution"
      hint="Shaded bands: within 1σ (≈ 68%) and 2σ (≈ 95%) of the mean. Move x to see its z-score and how much probability lies below it."
      controls={<>
        <Slider label="Mean μ" value={mu} min={-3} max={3} step={0.1} onChange={setMu} />
        <Slider label="Standard deviation σ" value={sd} min={0.3} max={3} step={0.1} onChange={setSd} />
        <Slider label="A value x" value={x} min={-8} max={8} step={0.1} onChange={setX} />
      </>}
      readout={<>
        <span>z = (x − μ) / σ = <strong>{fmt(z, 2)}</strong></span>
        <span>P(X ≤ x) = <strong>{pct(phi(z))}</strong> · P(X &gt; x) = <strong>{pct(1 - phi(z))}</strong></span>
      </>}
    >
      <Axes sx={sx} sy={sy} xTicks={[-8, -6, -4, -2, 0, 2, 4, 6, 8]} yTicks={[0, 0.4, 0.8, 1.2]} xLabel="value" yLabel="density" />
      <path d={area(mu - 2 * sd, mu + 2 * sd)} className="explore-area light" />
      <path d={area(mu - sd, mu + sd)} className="explore-area" />
      <path d={path(pts(-8, 8).map(([v, y]) => [sx(v), sy(y)]))} className="explore-curve" />
      <line x1={sx(x)} x2={sx(x)} y1={sy(0)} y2={sy(1.4)} className="explore-marker" />
    </Frame>
  )
}

// ---------------------------------------------------------------- 4. classification threshold
const NEG = [0.35, 0.13], POS = [0.65, 0.13]
function Threshold() {
  const [t, setT] = useState(0.5)
  const [prev, setPrev] = useState(10)
  const n = 10000
  const pos = (n * prev) / 100, neg = n - pos
  const tp = pos * (1 - phi((t - POS[0]) / POS[1])), fn = pos - tp
  const fp = neg * (1 - phi((t - NEG[0]) / NEG[1])), tn = neg - fp
  const precision = tp + fp > 0 ? tp / (tp + fp) : NaN
  const recall = tp / pos
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : NaN
  const { sx, sy } = makeScales(0, 1, 0, 3.9)
  const curve = (m) => Array.from({ length: 101 }, (_, i) => { const v = i / 100; return [sx(v), sy(normalPdf(v, m[0], m[1]))] })
  const tail = (m) => {
    const p = Array.from({ length: 51 }, (_, i) => { const v = t + ((1 - t) * i) / 50; return [sx(v), sy(normalPdf(v, m[0], m[1]))] })
    return `${path(p)} L${sx(1)},${sy(0)} L${sx(t)},${sy(0)} Z`
  }
  const r = (v) => Math.round(v).toLocaleString()
  return (
    <Frame
      title="Moving a classifier's threshold"
      hint={`A model scores ${n.toLocaleString()} cases. Everything right of the threshold is flagged positive. Change how rare positives are, too.`}
      controls={<>
        <Slider label="Threshold" value={t} min={0} max={1} step={0.01} onChange={setT} />
        <Slider label="Share of real positives" value={prev} min={1} max={50} step={1} onChange={setPrev} display={`${prev}%`} />
      </>}
      readout={<>
        <span className="explore-matrix">
          <span>TP <strong>{r(tp)}</strong></span><span>FN <strong>{r(fn)}</strong></span>
          <span>FP <strong>{r(fp)}</strong></span><span>TN <strong>{r(tn)}</strong></span>
        </span>
        <span>Precision <strong>{pct(precision)}</strong> · Recall <strong>{pct(recall)}</strong> · F1 <strong>{fmt(f1, 2)}</strong> · Accuracy <strong>{pct((tp + tn) / n)}</strong></span>
      </>}
    >
      <Axes sx={sx} sy={sy} xTicks={[0, 0.2, 0.4, 0.6, 0.8, 1]} yTicks={[]} xLabel="model score" />
      <path d={tail(NEG)} className="explore-area bad" />
      <path d={tail(POS)} className="explore-area" />
      <path d={path(curve(NEG))} className="explore-curve neg" />
      <path d={path(curve(POS))} className="explore-curve" />
      <line x1={sx(t)} x2={sx(t)} y1={sy(0)} y2={sy(3.9)} className="explore-marker" />
      <text x={sx(NEG[0])} y={sy(3.45)} textAnchor="middle" className="chart-label">negatives</text>
      <text x={sx(POS[0])} y={sy(3.45)} textAnchor="middle" className="chart-label">positives</text>
    </Frame>
  )
}

// ---------------------------------------------------------------- 5. birthday paradox / hash collisions
const SPACES = [
  { label: '365 birthdays', n: 365 },
  { label: '10,000 ticket codes', n: 10000 },
  { label: '16-bit hashes (65,536)', n: 65536 },
  { label: '32-bit IDs (≈ 4.3 billion)', n: 2 ** 32 },
]
function pCollision(k, n) {
  if (n > 1e6) return 1 - Math.exp(-(k * (k - 1)) / (2 * n))    // excellent approximation for huge N, and fast
  let logNone = 0
  for (let i = 0; i < k; i++) { if (i >= n) return 1; logNone += Math.log1p(-i / n) }
  return 1 - Math.exp(logNone)
}
function Birthday() {
  const [space, setSpace] = useState(0)
  const n = SPACES[space].n
  const maxK = Math.ceil(4 * Math.sqrt(n))
  const [frac, setFrac] = useState(0.3)
  const k = Math.max(2, Math.round(frac * maxK))
  const { sx, sy } = makeScales(0, maxK, 0, 1)
  const curve = useMemo(() => Array.from({ length: 81 }, (_, i) => { const kk = Math.round((maxK * i) / 80); return [kk, pCollision(kk, n)] }), [n, maxK])
  const half = useMemo(() => {            // smallest k with P(collision) ≥ 50% (binary search; the curve only rises)
    let lo = 2, hi = maxK
    while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (pCollision(mid, n) >= 0.5) hi = mid; else lo = mid + 1 }
    return lo
  }, [n, maxK])
  return (
    <Frame
      title="When do random values start colliding?"
      hint="The chance that at least two of k random picks from N equally likely values are the same."
      controls={<>
        <label className="explore-slider">
          <span className="explore-slider-head"><span>Possible values N</span></span>
          <select value={space} onChange={(e) => setSpace(Number(e.target.value))} aria-label="Possible values N">
            {SPACES.map((s, i) => <option key={s.label} value={i}>{s.label}</option>)}
          </select>
        </label>
        <Slider label="Items picked k" value={frac} min={0} max={1} step={0.005} onChange={setFrac} display={k.toLocaleString()} />
      </>}
      readout={<>
        <span>P(at least one collision) = <strong>{pct(pCollision(k, n))}</strong></span>
        <span className="muted">50% is reached at <strong>{half.toLocaleString()}</strong> items (about 1.18 × √N) — tiny compared with N = {n.toLocaleString()}</span>
      </>}
    >
      <Axes sx={sx} sy={sy} xTicks={[0, Math.round(maxK / 2), maxK]} yTicks={[0, 0.5, 1]} xLabel="items picked k" yLabel="P(collision)" />
      <path d={path(curve.map(([kk, p]) => [sx(kk), sy(p)]))} className="explore-curve" />
      <line x1={sx(k)} x2={sx(k)} y1={sy(0)} y2={sy(1)} className="explore-marker" />
      <circle cx={sx(k)} cy={sy(pCollision(k, n))} r="6" className="explore-dot now" />
    </Frame>
  )
}

const WIDGETS = { 'gradient-descent': GradientDescent, softmax: Softmax, normal: Normal, threshold: Threshold, birthday: Birthday }

export default function Explore({ source }) {
  const name = source.split('\n').map((l) => l.trim()).find(Boolean) || ''
  const Widget = WIDGETS[name]
  if (!Widget) throw new Error(`Unknown explore widget "${name}"`)
  return <Widget />
}
