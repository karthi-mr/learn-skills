import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react'
import { useTheme } from '../../theme'

/* ======================================================================== Trace
   ```trace
   title: Two pointers — target 9
   array: 1 2 4 5 7 11
   L=0 R=5 | 1 + 11 = 12 > 9 → move R left
   L=0 R=4 window=0..4 found=2 | note
   ```
   Each frame line: pointer assignments (NAME=index), optional window=a..b (highlight range),
   found=i[,j] (green cells), set=i:value (change a cell), then "| explanation".
*/
function parseTrace(src) {
  let title = ''
  let base = []
  const frames = []
  for (const raw of src.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    if (line.startsWith('title:')) { title = line.slice(6).trim(); continue }
    if (line.startsWith('array:')) { base = line.slice(6).trim().split(/\s+/); continue }
    const [left, ...rest] = line.split('|')
    const note = rest.join('|').trim()
    const frame = { pointers: {}, window: null, found: [], sets: {}, note }
    for (const tok of left.trim().split(/\s+/).filter(Boolean)) {
      const [k, v] = tok.split('=')
      if (v === undefined) continue
      if (k === 'window') { const [a, b] = v.split('..').map(Number); frame.window = [a, b] }
      else if (k === 'found') frame.found = v.split(',').map(Number)
      else if (k === 'set') v.split(',').forEach((pair) => { const [i, val] = pair.split(':'); frame.sets[Number(i)] = val })
      else frame.pointers[k] = Number(v)
    }
    frames.push(frame)
  }
  // apply cell updates cumulatively so a frame shows the array "so far"
  let current = [...base]
  for (const f of frames) {
    Object.entries(f.sets).forEach(([i, v]) => { current[Number(i)] = v })
    f.array = [...current]
  }
  return { title, frames: frames.length ? frames : [{ pointers: {}, window: null, found: [], note: '', array: base }] }
}

const PTR_COLORS = ['#7c5cff', '#00c9a7', '#ff8a3d', '#ff4d8d', '#3d9bff']

export function Trace({ source }) {
  const { title, frames } = useMemo(() => parseTrace(source), [source])
  const [i, setI] = useState(0)
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    if (!playing) return
    if (i >= frames.length - 1) { setPlaying(false); return }
    const t = setTimeout(() => setI((x) => x + 1), 1100)
    return () => clearTimeout(t)
  }, [playing, i, frames.length])

  const f = frames[i]
  const names = [...new Set(frames.flatMap((fr) => Object.keys(fr.pointers)))]
  const color = (n) => PTR_COLORS[names.indexOf(n) % PTR_COLORS.length]

  return (
    <div className="trace">
      <div className="trace-head">
        <span className="trace-badge">▶ Trace</span>
        <strong>{title}</strong>
        <span className="muted small grow-right">step {i + 1} / {frames.length}</span>
      </div>
      <div className="trace-cells" style={{ gridTemplateColumns: `repeat(${f.array.length}, minmax(34px, 1fr))` }}>
        {f.array.map((v, idx) => {
          const inWin = f.window && idx >= f.window[0] && idx <= f.window[1]
          const found = f.found.includes(idx)
          const ptrs = Object.entries(f.pointers).filter(([, p]) => p === idx)
          return (
            <div key={idx} className="trace-col">
              <div className={`trace-cell ${inWin ? 'win' : ''} ${found ? 'found' : ''} ${ptrs.length ? 'ptr' : ''}`}
                style={ptrs.length ? { borderColor: color(ptrs[0][0]) } : undefined}>
                {v}
              </div>
              <div className="trace-idx">{idx}</div>
              <div className="trace-ptrs">
                {ptrs.map(([n]) => <span key={n} style={{ background: color(n) }}>{n}</span>)}
              </div>
            </div>
          )
        })}
      </div>
      <div className="trace-note">{f.note || ' '}</div>
      <div className="trace-controls">
        <button className="icon-btn" onClick={() => { setPlaying(false); setI(0) }} title="Restart"><RotateCcw size={15} /></button>
        <button className="icon-btn" disabled={i === 0} onClick={() => setI(i - 1)} title="Previous"><ChevronLeft size={16} /></button>
        <button className="btn btn-primary btn-sm" onClick={() => { if (i >= frames.length - 1) setI(0); setPlaying((p) => !p) }}>
          {playing ? <><Pause size={14} /> Pause</> : <><Play size={14} /> Play</>}
        </button>
        <button className="icon-btn" disabled={i === frames.length - 1} onClick={() => setI(i + 1)} title="Next"><ChevronRight size={16} /></button>
        <div className="trace-dots">{frames.map((_, k) => <i key={k} className={k <= i ? 'on' : ''} onClick={() => setI(k)} />)}</div>
      </div>
    </div>
  )
}

/* ======================================================================== Chart
   ```chart
   {"type": "line", "title": "...", "x": [...], "xLabel": "n", "yLabel": "operations", "yMax": 1000,
    "series": [{"name": "O(n)", "data": [...]}, ...]}
   ```
   type: "line" | "bar". For bar charts, x are category labels and each series is one bar group.
*/
const SERIES_COLORS = ['#7c5cff', '#00c9a7', '#ff8a3d', '#ff4d8d', '#3d9bff', '#ffc43d', '#b05cff']

export function Chart({ source }) {
  let spec
  try { spec = JSON.parse(source) } catch { return <pre className="pg-error">Invalid chart JSON</pre> }
  const W = 640, H = 300, P = { l: 56, r: 16, t: 16, b: 44 }
  const iw = W - P.l - P.r, ih = H - P.t - P.b
  const all = spec.series.flatMap((s) => s.data)
  const yMax = spec.yMax ?? Math.max(...all) * 1.05
  const y = (v) => P.t + ih - (Math.min(v, yMax) / yMax) * ih
  const ticks = 5
  const isBar = spec.type === 'bar'
  const n = spec.x.length
  const xPos = (k) => P.l + (isBar ? (iw / n) * (k + 0.5) : (n === 1 ? iw / 2 : (iw * k) / (n - 1)))
  return (
    <figure className="chart">
      {spec.title && <figcaption>{spec.title}</figcaption>}
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={spec.title}>
        {Array.from({ length: ticks + 1 }, (_, k) => {
          const v = (yMax / ticks) * k
          return (
            <g key={k}>
              <line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} className="chart-grid" />
              <text x={P.l - 8} y={y(v) + 4} textAnchor="end" className="chart-tick">{Number(v.toFixed(v < 10 ? 1 : 0)).toLocaleString()}</text>
            </g>
          )
        })}
        {spec.x.map((lbl, k) => (
          <text key={k} x={xPos(k)} y={H - P.b + 18} textAnchor="middle" className="chart-tick">{lbl}</text>
        ))}
        {spec.xLabel && <text x={P.l + iw / 2} y={H - 6} textAnchor="middle" className="chart-label">{spec.xLabel}</text>}
        {spec.yLabel && <text x={14} y={P.t + ih / 2} textAnchor="middle" className="chart-label" transform={`rotate(-90 14 ${P.t + ih / 2})`}>{spec.yLabel}</text>}
        {isBar
          ? spec.series.map((s, si) => s.data.map((v, k) => {
            const groupW = (iw / n) * 0.7
            const bw = groupW / spec.series.length
            const x0 = xPos(k) - groupW / 2 + si * bw
            return <rect key={`${si}-${k}`} x={x0} y={y(v)} width={bw - 3} height={P.t + ih - y(v)} rx="4" fill={s.color || SERIES_COLORS[si % SERIES_COLORS.length]}><title>{`${s.name}: ${v}`}</title></rect>
          }))
          : spec.series.map((s, si) => (
            <g key={si}>
              <polyline fill="none" stroke={s.color || SERIES_COLORS[si % SERIES_COLORS.length]} strokeWidth="2.5"
                points={s.data.map((v, k) => `${xPos(k)},${y(v)}`).join(' ')} />
              {s.data.map((v, k) => <circle key={k} cx={xPos(k)} cy={y(v)} r="3" fill={s.color || SERIES_COLORS[si % SERIES_COLORS.length]}><title>{`${s.name} @ ${spec.x[k]}: ${v}`}</title></circle>)}
            </g>
          ))}
      </svg>
      <div className="chart-legend">
        {spec.series.map((s, si) => (
          <span key={si}><i style={{ background: s.color || SERIES_COLORS[si % SERIES_COLORS.length] }} />{s.name}</span>
        ))}
      </div>
      {spec.note && <p className="muted small chart-note">{spec.note}</p>}
    </figure>
  )
}

/* ======================================================================== Diagram (Mermaid)
   ```diagram
   graph TD
     A --> B
   ```
*/
let mermaidPromise = null
let diagramSeq = 0

export function Diagram({ source }) {
  const { theme } = useTheme()
  const ref = useRef(null)
  const [error, setError] = useState(null)
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')

  useEffect(() => {
    let cancelled = false
    mermaidPromise ||= import('mermaid').then((m) => m.default)
    mermaidPromise.then(async (mermaid) => {
      mermaid.initialize({ startOnLoad: false, theme: theme === 'light' ? 'default' : 'dark', securityLevel: 'strict', fontFamily: 'Inter, sans-serif' })
      try {
        const { svg } = await mermaid.render(`d${uid}${diagramSeq++}`, source)
        if (!cancelled && ref.current) ref.current.innerHTML = svg
      } catch (e) {
        if (!cancelled) setError(String(e?.message || e))
      }
    })
    return () => { cancelled = true }
  }, [source, theme, uid])

  if (error) return <pre className="pg-error">Diagram error: {error}</pre>
  return <div className="diagram" ref={ref}><div className="spinner" /></div>
}
