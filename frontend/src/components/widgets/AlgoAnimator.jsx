// ```algo-animate lesson block: an algorithm run step by step — bars for sorts and binary search, a drawn graph for
// BFS/DFS, a tree for the heap and a table for DP — with play, step, back, speed and the learner's own input.
// The steps come from lib/algorithms.js.
import { useEffect, useMemo, useState } from 'react'
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, Clapperboard, Pause, Play, RotateCcw } from 'lucide-react'
import { ALGORITHMS, parseAnimation, runAlgorithm } from '../../lib/algorithms'
import '../../styles/algo.css'

const SPEEDS = [{ label: '0.5×', ms: 1400 }, { label: '1×', ms: 800 }, { label: '2×', ms: 400 }, { label: '4×', ms: 180 }]

function Bars({ f }) {
  const max = Math.max(1, ...f.array.map((v) => Math.abs(v)))
  const ptrAt = (i) => Object.entries(f.pointers || {}).filter(([, p]) => p === i).map(([k]) => k)
  return (
    <div className="algo-bars" style={{ gridTemplateColumns: `repeat(${Math.max(1, f.array.length)}, minmax(28px, 1fr))` }}>
      {f.array.map((v, i) => {
        const inRange = !f.range || (i >= f.range[0] && i <= f.range[1])
        const cls = [
          f.done?.includes(i) ? 'done' : '', f.swap?.includes(i) ? 'swap' : f.compare?.includes(i) ? 'compare' : '', inRange ? '' : 'out',
        ].join(' ')
        return (
          <div key={i} className="algo-col">
            <div className="algo-bar-wrap"><div className={`algo-bar ${cls}`} style={{ height: `${12 + 88 * (Math.abs(v) / max)}%` }}><span>{v}</span></div></div>
            <span className="algo-idx">{i}</span>
            <span className="algo-ptrs">{ptrAt(i).map((p) => <b key={p}>{p}</b>)}</span>
          </div>
        )
      })}
    </div>
  )
}

/** Nodes in rows by their distance from the start node (BFS levels), so the graph reads top to bottom. */
function layout(nodes, edges, W, H) {
  const adj = Object.fromEntries(nodes.map((n) => [n, []]))
  for (const [u, v] of edges) { adj[u].push(v); adj[v].push(u) }
  const level = {}
  const rows = []
  for (const root of nodes) {                     // the first node is the start; others only if unreachable
    if (level[root] != null) continue
    const base = rows.length
    level[root] = base
    const queue = [root]
    while (queue.length) {
      const u = queue.shift()
      ;(rows[level[u]] ||= []).push(u)
      for (const v of [...adj[u]].sort()) if (level[v] == null) { level[v] = level[u] + 1; queue.push(v) }
    }
  }
  const gap = rows.length > 1 ? (H - 64) / (rows.length - 1) : 0
  const pos = {}
  rows.forEach((row, r) => row.forEach((id, k) => { pos[id] = { x: (W * (k + 0.5)) / row.length, y: rows.length > 1 ? 32 + r * gap : H / 2 } }))
  return pos
}

function Graph({ f }) {
  const W = 420
  const H = 260
  const start = f.order[0] || f.frontier?.[0] || f.nodes[0]
  const pos = useMemo(() => layout([start, ...f.nodes.filter((x) => x !== start)], f.edges, W, H), [start, f.nodes, f.edges])
  const isEdge = (u, v) => f.edge && ((f.edge[0] === u && f.edge[1] === v) || (f.edge[0] === v && f.edge[1] === u))
  return (
    <div className="algo-graph">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Graph">
        {f.edges.map(([u, v], i) => (
          <line key={i} x1={pos[u].x} y1={pos[u].y} x2={pos[v].x} y2={pos[v].y} className={`algo-edge ${isEdge(u, v) ? 'on' : ''}`} />
        ))}
        {f.nodes.map((id) => {
          const cls = f.current === id ? 'current' : f.order.includes(id) ? 'done' : f.frontier?.includes(id) ? 'frontier' : f.visited.includes(id) ? 'seen' : ''
          return (
            <g key={id} className={`algo-node ${cls}`}>
              <circle cx={pos[id].x} cy={pos[id].y} r={19} />
              <text x={pos[id].x} y={pos[id].y} dy="0.35em" textAnchor="middle">{id}</text>
            </g>
          )
        })}
      </svg>
      <div className="algo-side">
        <div><span className="algo-side-label">{f.structure === 'stack' ? 'Stack (bottom → top)' : 'Queue (front → back)'}</span>
          <span className="algo-chips">{(f.frontier || []).map((x, i) => <b key={i}>{x}</b>)}{!f.frontier?.length && <i className="muted">empty</i>}</span></div>
        <div><span className="algo-side-label">Visited in order</span>
          <span className="algo-chips">{f.order.map((x, i) => <b key={i} className="done">{x}</b>)}</span></div>
      </div>
    </div>
  )
}

function Heap({ f }) {
  const a = f.array
  const depth = Math.max(1, Math.ceil(Math.log2(a.length + 1)))
  const W = 460
  const H = 54 * depth + 10
  const at = (i) => {
    const level = Math.floor(Math.log2(i + 1))
    const first = 2 ** level - 1
    const slots = 2 ** level
    return { x: (W * (i - first + 0.5)) / slots, y: 28 + level * 54 }
  }
  const cls = (i) => (f.swap?.includes(i) ? 'swap' : f.compare?.includes(i) ? 'compare' : '')
  return (
    <div className="algo-heap">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Heap as a tree">
        {a.map((_, i) => (i > 0 ? <line key={`e${i}`} className="algo-edge" x1={at((i - 1) >> 1).x} y1={at((i - 1) >> 1).y} x2={at(i).x} y2={at(i).y} /> : null))}
        {a.map((v, i) => (
          <g key={i} className={`algo-node ${cls(i)}`}>
            <circle cx={at(i).x} cy={at(i).y} r={18} />
            <text x={at(i).x} y={at(i).y} dy="0.35em" textAnchor="middle">{v}</text>
          </g>
        ))}
      </svg>
      <div className="algo-heap-array">
        {a.map((v, i) => <span key={i} className={cls(i)}><small>{i}</small>{v}</span>)}
      </div>
    </div>
  )
}

function Table({ f }) {
  const isFrom = (i, j) => f.from?.some(([a, b]) => a === i && b === j)
  return (
    <div className="algo-table-wrap">
      <table className="algo-table">
        <thead><tr><th />{f.cols.map((c, j) => <th key={j}>{c}</th>)}</tr></thead>
        <tbody>
          {f.grid.map((row, i) => (
            <tr key={i}>
              <th>{f.rows[i]}</th>
              {row.map((v, j) => (
                <td key={j} className={`${f.cur?.[0] === i && f.cur?.[1] === j ? 'cur' : ''} ${isFrom(i, j) ? 'from' : ''}`}>{v ?? ''}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function AlgoAnimator({ source }) {
  const spec = useMemo(() => parseAnimation(source), [source])
  const algo = ALGORITHMS[spec.algorithm]
  const [input, setInput] = useState(spec.input || '')
  const [target, setTarget] = useState(spec.target || '')
  const [start, setStart] = useState(spec.start || '')
  const [applied, setApplied] = useState({ input: spec.input || '', target: spec.target || '', start: spec.start || '' })
  const frames = useMemo(() => (algo ? runAlgorithm(spec.algorithm, applied.input, applied) : []), [algo, spec.algorithm, applied])
  const [i, setI] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const n = frames.length

  useEffect(() => {
    if (!playing) return undefined
    if (i >= n - 1) { setPlaying(false); return undefined }
    const t = setTimeout(() => setI((x) => Math.min(x + 1, n - 1)), SPEEDS[speed].ms)
    return () => clearTimeout(t)
  }, [playing, i, n, speed])

  if (!algo) return <div className="algo algo-error">Unknown algorithm “{spec.algorithm}”. Use one of: {Object.keys(ALGORITHMS).join(', ')}.</div>
  const f = frames[Math.min(i, n - 1)]
  const go = (to) => { setPlaying(false); setI(Math.max(0, Math.min(n - 1, to))) }
  const apply = (e) => { e.preventDefault(); setApplied({ input, target, start }); setI(0); setPlaying(false) }
  const atEnd = i >= n - 1
  const placeholder = algo.input === 'edges' ? 'A-B A-C B-D' : algo.input === 'words' ? 'ABCBDAB BDCABA' : '5 1 4 2 8'

  return (
    <div className="algo" tabIndex={0} aria-label={`${algo.title} animation`}
      onKeyDown={(e) => { if (e.target.tagName === 'INPUT') return; if (e.key === 'ArrowRight') { e.preventDefault(); go(i + 1) } if (e.key === 'ArrowLeft') { e.preventDefault(); go(i - 1) } }}>
      <div className="algo-head">
        <span className="algo-badge"><Clapperboard size={14} /> Animation</span>
        <strong>{algo.title}</strong>
        <span className="muted small grow-right">step {Math.min(i, n - 1) + 1} of {n}</span>
      </div>

      {f && (f.kind === 'array' ? <Bars f={f} /> : f.kind === 'graph' ? <Graph f={f} /> : f.kind === 'heap' ? <Heap f={f} /> : <Table f={f} />)}
      <div className="algo-note" aria-live="polite">{f?.note}</div>

      <div className="algo-controls">
        <button type="button" className="icon-btn" onClick={() => go(0)} disabled={i === 0} aria-label="First step"><ChevronFirst size={16} /></button>
        <button type="button" className="icon-btn" onClick={() => go(i - 1)} disabled={i === 0} aria-label="Previous step"><ChevronLeft size={16} /></button>
        <button type="button" className="btn algo-play" onClick={() => { if (atEnd) setI(0); setPlaying((p) => !p) }} aria-label={playing ? 'Pause' : 'Play'}>
          {playing ? <Pause size={15} /> : <Play size={15} />} {playing ? 'Pause' : atEnd ? 'Replay' : 'Play'}
        </button>
        <button type="button" className="icon-btn" onClick={() => go(i + 1)} disabled={atEnd} aria-label="Next step"><ChevronRight size={16} /></button>
        <button type="button" className="icon-btn" onClick={() => go(n - 1)} disabled={atEnd} aria-label="Last step"><ChevronLast size={16} /></button>
        <input type="range" className="algo-slider" min={0} max={Math.max(0, n - 1)} value={Math.min(i, n - 1)} onChange={(e) => go(Number(e.target.value))} aria-label="Step" />
        <div className="algo-speed" role="group" aria-label="Speed">
          {SPEEDS.map((s, k) => <button key={s.label} type="button" className={k === speed ? 'on' : ''} aria-pressed={k === speed} onClick={() => setSpeed(k)}>{s.label}</button>)}
        </div>
      </div>

      <form className="algo-input" onSubmit={apply}>
        <label>
          <span>{algo.input === 'edges' ? 'Edges' : algo.input === 'words' ? 'Two words' : 'Numbers'}</span>
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder={placeholder} spellCheck={false} aria-label="Your input" />
        </label>
        {spec.algorithm === 'binary-search' && (
          <label className="algo-small"><span>Find</span><input value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Value to find" /></label>
        )}
        {algo.input === 'edges' && (
          <label className="algo-small"><span>Start</span><input value={start} onChange={(e) => setStart(e.target.value)} aria-label="Start node" /></label>
        )}
        <button type="submit" className="btn btn-ghost btn-sm">Run with this input</button>
        <button type="button" className="icon-btn" title="Back to the lesson's example" aria-label="Reset the input"
          onClick={() => { const s = { input: spec.input || '', target: spec.target || '', start: spec.start || '' }; setInput(s.input); setTarget(s.target); setStart(s.start); setApplied(s); setI(0); setPlaying(false) }}>
          <RotateCcw size={14} />
        </button>
      </form>
    </div>
  )
}
