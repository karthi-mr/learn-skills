// Step-through visualizer: runs the code under a tracer, then lets the learner move line by line (forwards and back)
// and see the call stack, each frame's variables, and the objects they point to — drawn as boxes numbered ①②③ (the
// same object keeps its number in every step).
//
// Python, JavaScript, TypeScript and Bash are traced on the server (POST /api/playground/trace), Redis command by
// command (POST /api/playground/redis/trace) and MongoDB too (POST /api/playground/mongodb/trace), SQL statement by statement in the browser's own PostgreSQL (getTrace).
// All of them return the same step format, so this one panel shows them all.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, Footprints, Loader2, Pause, Play, X } from 'lucide-react'
import { api } from '../../api'
import '../../styles/visualizer.css'

const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳'
export const objLabel = (n) => (n >= 1 && n <= CIRCLED.length ? CIRCLED[n - 1] : `#${n}`)

/** The step to show for the last line's "what changed": names whose value differs from the previous step. */
export function changedNames(prev, step) {
  if (!prev || !step) return new Set()
  const key = (f) => f.name + '#' + (f.depth ?? '')
  const before = new Map(prev.frames.map((f, d) => [key({ ...f, depth: d }), new Map(f.vars.map(([k, v]) => [k, JSON.stringify(v)]))]))
  const out = new Set()
  step.frames.forEach((f, d) => {
    const old = before.get(key({ ...f, depth: d }))
    for (const [k, v] of f.vars) if (!old || old.get(k) !== JSON.stringify(v)) out.add(`${d}:${k}`)
  })
  return out
}

function Value({ v, hover, setHover }) {
  if (!v) return null
  if (v.r != null) {
    return (
      <button type="button" className={`viz-ref ${hover === v.r ? 'on' : ''}`} onMouseEnter={() => setHover(v.r)} onMouseLeave={() => setHover(null)}
        onFocus={() => setHover(v.r)} onBlur={() => setHover(null)} aria-label={`object ${v.r}`}>
        {objLabel(v.r)}
      </button>
    )
  }
  return <span className={`viz-val ${v.s ? 'str' : ''} ${v.f ? 'fn' : ''}`}>{v.p}</span>
}

// what the two columns are called, and what the objects column says while it's empty
const LABELS = {
  python: { frames: 'Frames', objects: 'Objects', empty: 'Lists, dicts, sets and objects appear here.' },
  javascript: { frames: 'Frames', objects: 'Objects', empty: 'Arrays, objects, Maps and Sets appear here.' },
  typescript: { frames: 'Frames', objects: 'Objects', empty: 'Arrays, objects, Maps and Sets appear here.' },
  bash: { frames: 'Frames', objects: 'Arrays', empty: 'Arrays and associative arrays appear here.' },
  redis: { frames: 'Keys', objects: 'Values', empty: 'Lists, sets, hashes and sorted sets appear here.', loading: 'Running your commands one by one…' },
  mongodb: { frames: 'Collections', objects: 'Documents', empty: 'Every collection and its documents appear here.', loading: 'Running your commands one by one…' },
  sql: { frames: 'Statement', objects: 'Tables', empty: 'Result rows and the tables a statement uses appear here.', loading: 'Running your statements one by one…', output: false },
}
export const VISUAL_LANGS = Object.keys(LABELS)

function Rows({ obj }) {
  return (
    <div className="viz-rows">
      <table>
        <thead><tr>{obj.columns.map((c, i) => <th key={i}>{c}</th>)}</tr></thead>
        <tbody>
          {obj.rows.length === 0 && <tr><td className="muted small" colSpan={Math.max(1, obj.columns.length)}>no rows</td></tr>}
          {obj.rows.map((row, r) => <tr key={r}>{row.map((v, c) => <td key={c} className={v == null ? 'null' : ''}>{v == null ? 'NULL' : String(v)}</td>)}</tr>)}
        </tbody>
      </table>
      {obj.more > 0 && <div className="muted small">+{obj.more} more row{obj.more === 1 ? '' : 's'}</div>}
    </div>
  )
}

function HeapObject({ id, obj, hover, setHover }) {
  const items = obj.items
  return (
    <div className={`viz-obj ${hover === Number(id) ? 'on' : ''}`} onMouseEnter={() => setHover(Number(id))} onMouseLeave={() => setHover(null)}>
      <div className="viz-obj-head"><span className="viz-obj-n">{objLabel(Number(id))}</span> {obj.type}</div>
      {items && (
        <div className="viz-cells">
          {items.length === 0 && <span className="muted small">empty</span>}
          {items.map((v, i) => (
            <div key={i} className="viz-cell"><span className="viz-idx">{i}</span><Value v={v} hover={hover} setHover={setHover} /></div>
          ))}
          {obj.more > 0 && <span className="muted small">+{obj.more} more</span>}
        </div>
      )}
      {obj.pairs && (
        <table className="viz-pairs"><tbody>
          {obj.pairs.length === 0 && <tr><td className="muted small">empty</td></tr>}
          {obj.pairs.map(([k, v], i) => (
            <tr key={i}>
              <th>{obj.obj ? <span className="viz-attr">{k.p}</span> : <Value v={k} hover={hover} setHover={setHover} />}</th>
              <td><Value v={v} hover={hover} setHover={setHover} /></td>
            </tr>
          ))}
          {obj.more > 0 && <tr><td className="muted small" colSpan={2}>+{obj.more} more</td></tr>}
        </tbody></table>
      )}
      {obj.text != null && <span className="viz-val">{obj.text}</span>}
      {obj.columns && <Rows obj={obj} />}
    </div>
  )
}

export default function Visualizer({ code, stdin = '', files = [], setup = '', sampleData = false, mainName, onClose, autoRun = true,
  language = 'python', practice = false, getTrace }) {
  const labels = LABELS[language] || LABELS.python
  const [trace, setTrace] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [i, setI] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [hover, setHover] = useState(null)
  const box = useRef(null)
  const ran = useRef(null)
  const sources = useRef({})

  const run = useCallback(async () => {
    setLoading(true); setError(''); setPlaying(false)
    try {
      const t = getTrace ? await getTrace(code)
        : language === 'redis' ? await api.traceRedis(code)
          : language === 'mongodb' ? await api.traceMongo(code)
          : await api.trace({ language, code, stdin, files, setup, sample_data: sampleData, practice })
      ran.current = code
      sources.current = Object.fromEntries([[t.entry || 'main.py', code], ...files.map((f) => [f.name, f.content])])
      setTrace(t); setI(0)
    } catch (e) { setError(e.message); setTrace(null) } finally { setLoading(false) }
  }, [code, stdin, files, setup, sampleData, language, practice, getTrace])
  useEffect(() => { if (autoRun) run() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const steps = trace?.steps || []
  const n = steps.length
  const step = steps[i]
  const prev = i > 0 ? steps[i - 1] : null
  const changed = useMemo(() => changedNames(prev, step), [prev, step])
  const entry = trace?.entry || 'main.py'
  const file = step?.file || entry
  const lines = useMemo(() => (sources.current[file] ?? ran.current ?? code).split('\n'), [trace, code, file]) // eslint-disable-line react-hooks/exhaustive-deps
  const multi = files.length > 0
  const atEnd = n > 0 && i === n - 1
  // the last step shows everything the program printed (its last line has run by then)
  const out = trace ? trace.stdout.slice(0, step && !atEnd ? step.out : trace.stdout.length) : ''

  useEffect(() => {
    if (!playing) return undefined
    if (i >= n - 1) { setPlaying(false); return undefined }
    const t = setTimeout(() => setI((x) => Math.min(x + 1, n - 1)), 650)
    return () => clearTimeout(t)
  }, [playing, i, n])

  const go = (to) => { setPlaying(false); setI(Math.max(0, Math.min(n - 1, to))) }
  const onKey = (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(i + 1) }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(i - 1) }
    if (e.key === 'Home') { e.preventDefault(); go(0) }
    if (e.key === 'End') { e.preventDefault(); go(n - 1) }
  }
  const stale = trace && ran.current !== code

  return (
    <div className="viz" ref={box} tabIndex={0} onKeyDown={onKey} aria-label="Step-through visualizer">
      <div className="viz-head">
        <span className="viz-badge"><Footprints size={14} /> Step through</span>
        {n > 0 && <span className="muted small">step {i + 1} of {n}{step ? ` · line ${step.line}` : ''}</span>}
        {stale && <button type="button" className="chip-btn" onClick={run}>The code changed — step through it again</button>}
        <span className="grow" />
        {!autoRun && !trace && <button type="button" className="btn btn-run" onClick={run} disabled={loading}>{loading ? <Loader2 size={16} className="spin" /> : <Footprints size={16} />} Step through</button>}
        {onClose && <button type="button" className="icon-btn" onClick={onClose} aria-label="Close the visualizer" title="Close"><X size={16} /></button>}
      </div>

      {loading && <div className="viz-loading muted"><Loader2 size={16} className="spin" /> {labels.loading || 'Running your code line by line…'}</div>}
      {error && <div className="viz-error">{error}</div>}
      {trace && n === 0 && <div className="viz-error">{trace.error || 'Nothing ran — add some code.'}</div>}

      {n > 0 && step && (
        <>
          <div className="viz-controls">
            <button type="button" className="icon-btn" onClick={() => go(0)} disabled={i === 0} aria-label="First step" title="First (Home)"><ChevronFirst size={16} /></button>
            <button type="button" className="icon-btn" onClick={() => go(i - 1)} disabled={i === 0} aria-label="Previous step" title="Back (←)"><ChevronLeft size={16} /></button>
            <button type="button" className="btn viz-play" onClick={() => { if (atEnd) setI(0); setPlaying((p) => !p) }} aria-label={playing ? 'Pause' : 'Play'}>
              {playing ? <Pause size={15} /> : <Play size={15} />} {playing ? 'Pause' : atEnd ? 'Replay' : 'Play'}
            </button>
            <button type="button" className="icon-btn" onClick={() => go(i + 1)} disabled={atEnd} aria-label="Next step" title="Forward (→)"><ChevronRight size={16} /></button>
            <button type="button" className="icon-btn" onClick={() => go(n - 1)} disabled={atEnd} aria-label="Last step" title="Last (End)"><ChevronLast size={16} /></button>
            <input type="range" className="viz-slider" min={0} max={n - 1} value={i} onChange={(e) => go(Number(e.target.value))} aria-label="Step" />
          </div>

          <div className="viz-body">
            <div className="viz-code-col">
            {multi && <div className="viz-file">{file === entry ? mainName || entry : file}</div>}
            <ol className="viz-code" aria-label="Code">
              {lines.map((text, k) => {
                const ln = k + 1
                const cur = step.line === ln
                const was = prev && prev.line === ln && (prev.file || entry) === file && !cur
                return (
                  <li key={k} className={`${cur ? 'cur' : ''} ${was ? 'was' : ''}`}>
                    <span className="viz-arrow" aria-hidden="true">{cur ? '➜' : was ? '→' : ''}</span>
                    <span className="viz-ln">{ln}</span>
                    <span className="viz-src">{text || ' '}</span>
                  </li>
                )
              })}
            </ol>
            </div>

            <div className="viz-state">
              <div className="viz-col">
                <div className="viz-col-title">{labels.frames}</div>
                {step.frames.map((f, d) => (
                  <div key={d} className={`viz-frame ${d === step.frames.length - 1 ? 'top' : ''}`}>
                    <div className="viz-frame-name">{f.plain || f.name === 'Global frame' || f.name.startsWith('module ') ? f.name : `${f.name}()`}</div>
                    {f.vars.length === 0 && <div className="muted small">{f.note || 'no variables yet'}</div>}
                    {f.vars.length > 0 && f.note && step.frames.length > 1 && d === 0 && <div className="muted small">{f.note}</div>}
                    <table className="viz-pairs"><tbody>
                      {f.vars.map(([k, v]) => (
                        <tr key={k} className={changed.has(`${d}:${k}`) ? 'changed' : ''}>
                          <th><span className="viz-name">{k}</span></th>
                          <td><Value v={v} hover={hover} setHover={setHover} /></td>
                        </tr>
                      ))}
                    </tbody></table>
                    {d === step.frames.length - 1 && step.event === 'return' && step.ret && (
                      <div className="viz-ret">returns <Value v={step.ret} hover={hover} setHover={setHover} /></div>
                    )}
                  </div>
                ))}
              </div>
              <div className="viz-col">
                <div className="viz-col-title">{labels.objects}</div>
                {Object.keys(step.heap).length === 0 && <div className="muted small">{labels.empty}</div>}
                {Object.entries(step.heap).map(([id, obj]) => <HeapObject key={id} id={id} obj={obj} hover={hover} setHover={setHover} />)}
              </div>
            </div>
          </div>

          {step.exc && <div className="viz-error">⚠ {step.exc}</div>}
          {labels.output !== false && (
            <div className="viz-out">
              <div className="viz-col-title">Output so far</div>
              <pre>{out || ' '}</pre>
            </div>
          )}
          {atEnd && trace.error && <div className="viz-error">{trace.error}</div>}
          {atEnd && trace.stopped && <div className="viz-note muted small">{trace.stopped}</div>}
        </>
      )}
    </div>
  )
}

/** A ```python-visualize lesson block: the code, read-only, stepped through as soon as it is shown. */
export function VisualizeBlock({ source }) {
  return <Visualizer code={source.replace(/\n$/, '')} />
}
