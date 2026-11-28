// Playground → Python notebook: a free Jupyter-style scratchpad. Code and markdown cells, variables shared between
// cells, tables and charts (Matplotlib / Seaborn) shown inline, sample datasets in data/, .ipynb open and download.
// Running a cell re-runs every code cell above it in a fresh sandbox, so results never depend on a hidden state.
import { useEffect, useRef, useState } from 'react'
import {
  ArrowDown, ArrowUp, Database, Download, Eraser, FileUp, Loader2, Pencil, Play, PlayCircle, Plus, Trash2, Type, X,
} from 'lucide-react'
import { api } from '../api'
import CodeEditor from '../components/CodeEditor'
import Markdown from '../components/Markdown'
import { Output } from '../components/Notebook'
import EXAMPLES from './notebook-examples.json'
import { HandoffBanner, useHandoff } from './HandoffBanner'
import { confirmDialog } from '../components/Dialog'

const STORE = 'skillforge.playground.notebook'
let seq = 0
const newId = () => `c${Date.now().toString(36)}${(seq++).toString(36)}`
const withIds = (cells) => cells.map((c) => ({ id: newId(), type: c.type, source: c.source }))
const loadCells = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null')
    if (Array.isArray(saved) && saved.length) return saved
  } catch { /* fall through */ }
  return withIds(EXAMPLES[0].cells)
}

// ---- .ipynb (nbformat 4) ----
const lines = (text) => (text ? text.split(/(?<=\n)/) : [])
function toIpynb(cells, outputs, counts) {
  return {
    nbformat: 4, nbformat_minor: 5,
    metadata: { kernelspec: { name: 'python3', display_name: 'Python 3', language: 'python' }, language_info: { name: 'python' } },
    cells: cells.map((c) => {
      if (c.type === 'markdown') return { cell_type: 'markdown', id: c.id, metadata: {}, source: lines(c.source) }
      const o = outputs[c.id]
      const outs = []
      if (o?.stdout) outs.push({ output_type: 'stream', name: 'stdout', text: lines(o.stdout) })
      for (const png of o?.images || []) outs.push({ output_type: 'display_data', data: { 'image/png': png }, metadata: {} })
      if (o?.display != null) outs.push({ output_type: 'execute_result', execution_count: counts[c.id] ?? null, data: { 'text/plain': lines(o.display) }, metadata: {} })
      if (o?.error) outs.push({ output_type: 'error', ename: 'Error', evalue: o.error.split('\n').filter(Boolean).pop() || '', traceback: o.error.split('\n') })
      return { cell_type: 'code', id: c.id, metadata: {}, execution_count: counts[c.id] ?? null, source: lines(c.source), outputs: outs }
    }),
  }
}
function fromIpynb(nb) {
  const join = (s) => (Array.isArray(s) ? s.join('') : String(s || ''))
  const cells = (nb?.cells || [])
    .filter((c) => c.cell_type === 'code' || c.cell_type === 'markdown')
    .slice(0, 60)
    .map((c) => ({ id: newId(), type: c.cell_type, source: join(c.source).slice(0, 20000) }))
  if (!cells.length) throw new Error('No code or markdown cells found in that file.')
  return cells
}

function Datasets({ onUse, onClose }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => { api.notebookDatasets().then((r) => setData(r.datasets)).catch((e) => setError(e.message)) }, [])
  return (
    <div className="snb-datasets">
      <div className="snb-datasets-head">
        <strong><Database size={15} /> Sample datasets</strong>
        <span className="muted small grow">Read them with <code>pd.read_csv("data/…")</code></span>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close the datasets panel"><X size={15} /></button>
      </div>
      {error && <p className="form-error">{error}</p>}
      {!data && !error && <p className="muted small"><Loader2 size={13} className="spin" /> Loading…</p>}
      <div className="snb-dataset-list">
        {data?.map((d) => (
          <div key={d.path} className="snb-dataset">
            <div className="snb-dataset-head">
              <code>{d.path}</code>
              <span className="muted small">{d.rows.toLocaleString()} rows · {d.columns.length} columns</span>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => onUse(d)}><Plus size={13} /> Load in a new cell</button>
            </div>
            <pre className="snb-preview">{d.preview.join('\n')}</pre>
          </div>
        ))}
      </div>
    </div>
  )
}

function MarkdownCell({ cell, editing, setEditing, onChange }) {
  if (editing || !cell.source.trim()) {
    return (
      <textarea className="snb-md-input" value={cell.source} autoFocus={editing} rows={Math.max(3, cell.source.split('\n').length)}
        placeholder="Write notes in Markdown — # headings, **bold**, lists, $$maths$$…" onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey || e.shiftKey) && e.key === 'Enter') { e.preventDefault(); setEditing(false) } }}
        onBlur={() => cell.source.trim() && setEditing(false)} aria-label="Markdown cell" />
    )
  }
  return (
    <div className="snb-md" onDoubleClick={() => setEditing(true)} title="Double-click to edit">
      <Markdown className="lesson-md">{cell.source}</Markdown>
    </div>
  )
}

export default function ScratchNotebook({ onShareData }) {
  const { handoff, backup, close: closeHandoff } = useHandoff('notebook', loadCells())
  const [cells, setCells] = useState(() => (handoff?.payload?.cells ? withIds(handoff.payload.cells) : loadCells()))
  const [outputs, setOutputs] = useState({})
  const [counts, setCounts] = useState({})
  const [running, setRunning] = useState(null)     // cell id or '__all__'
  const [error, setError] = useState('')
  const [editing, setEditing] = useState({})
  const [showData, setShowData] = useState(false)
  const [ms, setMs] = useState(null)
  const counter = useRef(0)
  const fileInput = useRef(null)

  useEffect(() => { try { localStorage.setItem(STORE, JSON.stringify(cells)) } catch { /* not remembered */ } }, [cells])
  useEffect(() => { onShareData?.(() => ({ cells: cells.map((c) => ({ type: c.type, source: c.source })) })) })

  const update = (id, source) => setCells((cs) => cs.map((c) => (c.id === id ? { ...c, source } : c)))
  const insert = (index, type, source = '') => {
    const cell = { id: newId(), type, source }
    setCells((cs) => [...cs.slice(0, index), cell, ...cs.slice(index)])
    if (type === 'markdown') setEditing((e) => ({ ...e, [cell.id]: true }))
    return cell
  }
  const remove = (id) => setCells((cs) => (cs.length > 1 ? cs.filter((c) => c.id !== id) : cs))
  const move = (index, delta) => setCells((cs) => {
    const j = index + delta
    if (j < 0 || j >= cs.length) return cs
    const next = cs.slice()
    ;[next[index], next[j]] = [next[j], next[index]]
    return next
  })
  const reset = (next) => { setCells(next); setOutputs({}); setCounts({}); setEditing({}); setError(''); setMs(null); counter.current = 0 }

  const run = async (upto) => {
    if (running) return
    const code = cells.filter((c) => c.type === 'code')
    if (!code.length) return
    setRunning(upto || '__all__'); setError('')
    try {
      const r = await api.runScratchNotebook(code.map((c) => ({ id: c.id, code: c.source })), upto)
      setOutputs((o) => { const n = { ...o }; for (const c of r.cells) n[c.id] = c; return n })
      setCounts((o) => { const n = { ...o }; for (const c of r.cells) n[c.id] = ++counter.current; return n })
      setMs(r.ms)
    } catch (e) {
      setError(e.message)
    } finally {
      setRunning(null)
    }
  }

  const download = () => {
    const blob = new Blob([JSON.stringify(toIpynb(cells, outputs, counts), null, 1)], { type: 'application/x-ipynb+json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'skillforge-notebook.ipynb'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const open = (file) => {
    if (!file) return
    if (file.size > 2_000_000) { setError('That notebook is over 2 MB — too large to open here.'); return }
    file.text().then((text) => reset(fromIpynb(JSON.parse(text)))).catch((e) => setError(`Couldn't open that file: ${e.message}`))
  }
  const useDataset = (d) => {
    const name = d.path.split('/').pop().replace('.csv', '')
    const hasPandas = cells.some((c) => c.type === 'code' && /import pandas as pd/.test(c.source))
    insert(cells.length, 'code', `${hasPandas ? '' : 'import pandas as pd\n\n'}${name} = pd.read_csv("${d.path}")\n${name}.head()`)
    setShowData(false)
    setTimeout(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }), 50)
  }

  const busy = !!running
  return (
    <div className="pg-lang snb">
      <HandoffBanner info={handoff} onClose={closeHandoff} onRestore={backup ? () => reset(backup) : null} />
      <p className="muted small pg-note">Python 3.12 with numpy, pandas, matplotlib and seaborn, in an isolated sandbox · running a cell re-runs the cells above it from scratch · 25 s per run · your notebook is saved in this browser</p>
      <div className="pg-examples">
        <button type="button" className="chip-btn snb-blank" onClick={async () => {
          const hasWork = cells.some((c) => c.source.trim())
          if (!hasWork || await confirmDialog({ title: 'Start a blank notebook?', message: 'It replaces the cells in your notebook. Download your notebook first (.ipynb) if you want to keep it.', confirmLabel: 'Start blank', danger: true })) reset([{ id: newId(), type: 'code', source: '' }])
        }}><Plus size={13} /> New blank notebook</button>
        <span className="muted small">Examples:</span>
        {EXAMPLES.map((ex) => (
          <button key={ex.id} type="button" className="chip-btn"
            onClick={async () => { if (await confirmDialog({ title: `Open the “${ex.label}” example?`, message: 'It replaces the cells in your notebook. Download your notebook first (.ipynb) if you want to keep it.', confirmLabel: 'Replace notebook', danger: true })) reset(withIds(ex.cells)) }}>{ex.label}</button>
        ))}
      </div>
      <section className="card notebook snb-card">
        <div className="nb-toolbar">
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => run(null)}>
            {running === '__all__' ? <Loader2 size={14} className="spin" /> : <PlayCircle size={14} />} Run all
          </button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { setOutputs({}); setCounts({}); counter.current = 0; setMs(null) }} title="Clear every output">
            <Eraser size={14} /> Clear outputs
          </button>
          <button type="button" className={`btn btn-ghost btn-sm ${showData ? 'on' : ''}`} onClick={() => setShowData((s) => !s)} aria-expanded={showData}>
            <Database size={14} /> Datasets
          </button>
          <span className="grow muted small">{ms != null && !busy ? `last run ${ms} ms` : ''}</span>
          <button type="button" className="icon-btn" onClick={() => fileInput.current?.click()} title="Open a .ipynb notebook" aria-label="Open a .ipynb notebook"><FileUp size={15} /></button>
          <input ref={fileInput} type="file" accept=".ipynb,application/json" hidden onChange={(e) => { open(e.target.files?.[0]); e.target.value = '' }} />
          <button type="button" className="icon-btn" onClick={download} title="Download as .ipynb (opens in Jupyter, VS Code, Colab)" aria-label="Download as .ipynb"><Download size={15} /></button>
        </div>
        {showData && <Datasets onUse={useDataset} onClose={() => setShowData(false)} />}
        {error && <div className="form-error">{error}</div>}

        {cells.map((c, i) => {
          const isRunning = running === '__all__' || (running && cells.findIndex((x) => x.id === running) >= i)
          return (
            <div key={c.id} className={`nb-cell snb-cell ${c.type === 'code' ? 'nb-code' : 'snb-md-cell'}`}>
              <div className="nb-cell-head">
                {c.type === 'code'
                  ? <span className="nb-prompt">In [{counts[c.id] ?? ' '}]</span>
                  : <span className="nb-prompt snb-md-label">Markdown</span>}
                <span className="grow" />
                <div className="snb-cell-actions">
                  {c.type === 'code' && (
                    <button type="button" className="btn btn-primary btn-xs" disabled={busy} onClick={() => run(c.id)} title="Run this cell (and the ones above) · ⌘/Ctrl + Enter">
                      {running === c.id ? <Loader2 size={13} className="spin" /> : <Play size={13} />} Run
                    </button>
                  )}
                  {c.type === 'markdown' && c.source.trim() && !editing[c.id] && (
                    <button type="button" className="btn btn-ghost btn-xs" onClick={() => setEditing((e) => ({ ...e, [c.id]: true }))}><Pencil size={13} /> Edit</button>
                  )}
                  <button type="button" className="icon-btn snb-mini" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move cell up"><ArrowUp size={13} /></button>
                  <button type="button" className="icon-btn snb-mini" onClick={() => move(i, 1)} disabled={i === cells.length - 1} aria-label="Move cell down"><ArrowDown size={13} /></button>
                  <button type="button" className="icon-btn snb-mini" onClick={() => remove(c.id)} disabled={cells.length === 1} aria-label="Delete cell"><Trash2 size={13} /></button>
                </div>
              </div>
              {c.type === 'code' ? (
                <>
                  <div className="pg-editor nb-editor">
                    <CodeEditor value={c.source} onChange={(v) => update(c.id, v)} lang="python" tabSize={4} onRun={() => run(c.id)}
                      minHeight={60} label={`Code cell ${i + 1}`} placeholder="# Python code — ⌘/Ctrl + Enter to run" />
                  </div>
                  <Output out={outputs[c.id]} running={isRunning} />
                </>
              ) : (
                <MarkdownCell cell={c} editing={!!editing[c.id]} setEditing={(v) => setEditing((e) => ({ ...e, [c.id]: v }))} onChange={(v) => update(c.id, v)} />
              )}
              <div className="snb-add" aria-label="Add a cell below">
                <button type="button" onClick={() => insert(i + 1, 'code')}><Plus size={12} /> Code</button>
                <button type="button" onClick={() => insert(i + 1, 'markdown')}><Type size={12} /> Text</button>
              </div>
            </div>
          )
        })}
      </section>
    </div>
  )
}
