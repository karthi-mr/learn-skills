// Playground → Python notebook: a free Jupyter-style scratchpad. Code and markdown cells, variables shared between
// cells, tables and charts (Matplotlib / Seaborn) shown inline, sample datasets in data/, .ipynb open and download.
// Running a cell replays the code cells above it in a fresh sandbox (for their variables) but only that cell's output
// and counter change, as in Jupyter — results never depend on a hidden state.
// Keyboard works like Jupyter: command mode (blue) to move/insert/delete/cut/paste cells, edit mode (green) to type;
// Shift+Enter runs and moves on, Esc leaves the editor, H lists every shortcut.
import { useEffect, useRef, useState } from 'react'
import {
  ArrowDown, ArrowUp, Database, Download, Eraser, FileUp, Keyboard, Loader2, Pencil, Play, PlayCircle, Plus, Trash2, Type, X,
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

// Jupyter's shortcuts, as shown in the help panel (H)
const SHORTCUTS = [
  ['Edit mode (green — typing in a cell)', [
    ['Shift + Enter', 'run the cell, select the next one (adds a cell at the end)'],
    ['⌘/Ctrl + Enter', 'run the cell, stay on it'],
    ['Alt/Option + Enter', 'run the cell, insert a new one below'],
    ['Esc', 'command mode'],
    ['Tab', 'accept a suggestion (or indent)'],
  ]],
  ['Command mode (blue — a cell is selected)', [
    ['Enter', 'edit the selected cell'],
    ['↑ / K · ↓ / J', 'select the cell above / below'],
    ['Shift + Enter · ⌘/Ctrl + Enter · Alt + Enter', 'run, like in edit mode'],
    ['A · B', 'insert a cell above · below'],
    ['D, D', 'delete the cell'],
    ['Z', 'undo the last cell deletion'],
    ['X · C · V · Shift + V', 'cut · copy · paste below · paste above'],
    ['M · Y', 'make it Markdown · make it code'],
    ['Shift + ↑ / ↓', 'move the cell up / down'],
    ['O', 'hide / show the cell’s output'],
    ['L', 'line numbers on / off'],
    ['0, 0', 'clear every output (a fresh start)'],
    ['H', 'this list'],
  ]],
]

function ShortcutsHelp({ onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' || e.key === 'h' || e.key === 'H') { e.preventDefault(); e.stopPropagation(); onClose() } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])
  return (
    <div className="dlg-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="dlg-card snb-help" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
        <div className="snb-help-head"><Keyboard size={18} /> <strong>Keyboard shortcuts</strong><span className="grow" />
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close" autoFocus><X size={15} /></button></div>
        {SHORTCUTS.map(([group, rows]) => (
          <div key={group} className="snb-help-group">
            <h3>{group}</h3>
            <dl>{rows.map(([k, what]) => <div key={k}><dt>{k.split(' · ').map((x, i) => <span key={i}>{i > 0 && ' · '}{x.split(' + ').map((y, j) => <span key={j}>{j > 0 && ' + '}<kbd>{y}</kbd></span>)}</span>)}</dt><dd>{what}</dd></div>)}</dl>
          </div>
        ))}
      </div>
    </div>
  )
}

function MarkdownCell({ cell, editing, setEditing, onChange, onKeys, onFocus }) {
  if (editing || !cell.source.trim()) {
    return (
      <textarea className="snb-md-input" value={cell.source} autoFocus={editing} rows={Math.max(3, cell.source.split('\n').length)}
        placeholder="Write notes in Markdown — # headings, **bold**, lists, $$maths$$…" onChange={(e) => onChange(e.target.value)}
        onFocus={onFocus}
        onKeyDown={(e) => {
          const key = e.key === 'Escape' ? 'Escape' : e.key === 'Enter' && e.shiftKey ? 'Shift-Enter' : e.key === 'Enter' && e.altKey ? 'Alt-Enter' : e.key === 'Enter' && (e.metaKey || e.ctrlKey) ? 'Mod-Enter' : null
          if (key && onKeys[key]) { e.preventDefault(); onKeys[key]() }
        }}
        onBlur={() => cell.source.trim() && setEditing(false)} aria-label="Markdown cell" data-cell-editor />
    )
  }
  return (
    <div className="snb-md" onDoubleClick={() => setEditing(true)} title="Double-click (or Enter) to edit">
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
  const [editing, setEditing] = useState({})        // markdown cells being edited
  const [showData, setShowData] = useState(false)
  const [ms, setMs] = useState(null)
  const [sel, setSel] = useState(0)                 // selected cell index
  const [mode, setMode] = useState('command')       // 'command' | 'edit'
  const [hidden, setHidden] = useState({})          // outputs collapsed with O
  const [lineNumbers, setLineNumbers] = useState(true)
  const [showHelp, setShowHelp] = useState(false)
  const [toast, setToast] = useState('')
  const counter = useRef(0)
  const fileInput = useRef(null)
  const nbRef = useRef(null)
  const cellRefs = useRef({})
  const clipboard = useRef([])
  const trash = useRef([])
  const lastKey = useRef({ key: '', at: 0 })
  const cellsRef = useRef(cells)
  cellsRef.current = cells

  useEffect(() => { try { localStorage.setItem(STORE, JSON.stringify(cells)) } catch { /* not remembered */ } }, [cells])
  useEffect(() => { onShareData?.(() => ({ cells: cells.map((c) => ({ type: c.type, source: c.source })) })) })
  useEffect(() => { if (sel > cells.length - 1) setSel(Math.max(0, cells.length - 1)) }, [cells.length, sel])
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(''), 1600); return () => clearTimeout(t) }, [toast])

  // keep keyboard focus where the mode says: the selected cell's editor, or the notebook itself (command mode)
  useEffect(() => {
    const cell = cells[sel]
    const box = cell && cellRefs.current[cell.id]
    if (!box) return
    box.scrollIntoView({ block: 'nearest' })
    if (mode === 'edit') {
      if (cell.type === 'markdown' && !editing[cell.id]) { setEditing((e) => ({ ...e, [cell.id]: true })); return }
      const target = box.querySelector('.cm-content, textarea[data-cell-editor]')
      if (target && !box.contains(document.activeElement)) target.focus({ preventScroll: true })
    } else if (nbRef.current && (document.activeElement === document.body || nbRef.current.querySelector('.snb-cells')?.contains(document.activeElement))) {
      nbRef.current.focus({ preventScroll: true })
    }
  }, [mode, sel, cells, editing])

  const update = (id, source) => setCells((cs) => cs.map((c) => (c.id === id ? { ...c, source } : c)))
  const insert = (index, type, source = '', { edit = false } = {}) => {
    const cell = { id: newId(), type, source }
    setCells((cs) => [...cs.slice(0, index), cell, ...cs.slice(index)])
    setSel(index)
    setMode(edit ? 'edit' : 'command')
    if (type === 'markdown' && edit) setEditing((e) => ({ ...e, [cell.id]: true }))
    return cell
  }
  const removeAt = (index) => {
    const cs = cellsRef.current
    if (cs.length <= 1) { setToast('A notebook needs at least one cell'); return }
    trash.current.push({ cell: cs[index], index, output: outputs[cs[index].id] })
    setCells(cs.filter((_, i) => i !== index))
    setSel(Math.min(index, cs.length - 2))
  }
  const undoDelete = () => {
    const last = trash.current.pop()
    if (!last) { setToast('Nothing to undo'); return }
    setCells((cs) => [...cs.slice(0, last.index), last.cell, ...cs.slice(last.index)])
    if (last.output) setOutputs((o) => ({ ...o, [last.cell.id]: last.output }))
    setSel(last.index)
  }
  const move = (index, delta) => {
    const j = index + delta
    if (j < 0 || j >= cellsRef.current.length) return
    setCells((cs) => { const next = cs.slice(); [next[index], next[j]] = [next[j], next[index]]; return next })
    setSel(j)
  }
  const setType = (index, type) => setCells((cs) => cs.map((c, i) => (i === index && c.type !== type ? { ...c, type } : c)))
  const paste = (index) => {
    if (!clipboard.current.length) { setToast('Nothing copied yet — select a cell and press C'); return }
    const copies = withIds(clipboard.current)
    setCells((cs) => [...cs.slice(0, index), ...copies, ...cs.slice(index)])
    setSel(index + copies.length - 1)
  }
  const reset = (next) => { setCells(next); setOutputs({}); setCounts({}); setEditing({}); setHidden({}); setError(''); setMs(null); setSel(0); setMode('command'); counter.current = 0 }

  const run = async (upto) => {
    if (running) return
    const code = cellsRef.current.filter((c) => c.type === 'code')
    if (!code.length) return
    if (upto && !code.some((c) => c.id === upto)) return
    setRunning(upto || '__all__'); setError('')
    try {
      const r = await api.runScratchNotebook(code.map((c) => ({ id: c.id, code: c.source })), upto)
      // the cells above are replayed only to rebuild their variables — like Jupyter, just the cell you ran changes
      let done = r.cells
      if (upto) {
        const target = r.cells.find((c) => c.id === upto)
        const failedAbove = r.cells.filter((c) => c.id !== upto && c.error).length
        done = target ? [failedAbove && target.error
          ? { ...target, error: `${target.error}\n\n(${failedAbove} cell${failedAbove > 1 ? 's' : ''} above also failed — fix ${failedAbove > 1 ? 'them' : 'it'} or use Run all to see why.)` }
          : target] : []
      }
      setOutputs((o) => { const n = { ...o }; for (const c of done) n[c.id] = c; return n })
      setCounts((o) => { const n = { ...o }; for (const c of done) n[c.id] = ++counter.current; return n })
      setHidden((h) => { const n = { ...h }; for (const c of done) delete n[c.id]; return n })
      setMs(r.ms)
    } catch (e) {
      setError(e.message)
    } finally {
      setRunning(null)
    }
  }

  // run the selected cell, then: 'stay' (⌘/Ctrl+Enter), 'next' (Shift+Enter), 'insert' (Alt+Enter)
  const runAnd = (index, then) => {
    const cs = cellsRef.current
    const cell = cs[index]
    if (!cell) return
    if (cell.type === 'markdown') setEditing((e) => ({ ...e, [cell.id]: false }))
    else run(cell.id)
    if (then === 'stay') { setMode('command'); return }
    if (then === 'insert') { insert(index + 1, 'code', '', { edit: true }); return }
    if (index === cs.length - 1) insert(index + 1, 'code', '', { edit: true })      // like Jupyter: a new cell at the end
    else { setSel(index + 1); setMode('command') }
  }
  const editorKeys = (index) => ({
    'Shift-Enter': () => runAnd(index, 'next'),
    'Alt-Enter': () => runAnd(index, 'insert'),
    'Mod-Enter': () => runAnd(index, 'stay'),
    Escape: () => { const c = cellsRef.current[index]; if (c?.type === 'markdown' && c.source.trim()) setEditing((e) => ({ ...e, [c.id]: false })); setMode('command'); nbRef.current?.focus({ preventScroll: true }) },
  })

  const twice = (key) => {          // D,D and 0,0 — the same key twice within a moment
    const now = Date.now()
    const hit = lastKey.current.key === key && now - lastKey.current.at < 700
    lastKey.current = hit ? { key: '', at: 0 } : { key, at: now }
    return hit
  }
  const commandKeys = async (e) => {
    if (e.target !== nbRef.current || mode !== 'command' || showHelp) return
    const k = e.key
    const mod = e.metaKey || e.ctrlKey
    const i = sel
    const plain = !mod && !e.altKey
    if (k === 'Enter') {
      e.preventDefault()
      if (e.shiftKey) runAnd(i, 'next')
      else if (mod) runAnd(i, 'stay')
      else if (e.altKey) runAnd(i, 'insert')
      else setMode('edit')
      return
    }
    if ((k === 'ArrowUp' || k === 'ArrowDown') && e.shiftKey && !mod) { e.preventDefault(); move(i, k === 'ArrowUp' ? -1 : 1); return }
    if (!plain) return                                   // leave ⌘/Ctrl shortcuts (copy, find…) to the browser
    const lower = k.toLowerCase()
    const act = {
      arrowup: () => setSel(Math.max(0, i - 1)), k: () => setSel(Math.max(0, i - 1)),
      arrowdown: () => setSel(Math.min(cells.length - 1, i + 1)), j: () => setSel(Math.min(cells.length - 1, i + 1)),
      a: () => insert(i, 'code'), b: () => insert(i + 1, 'code'),
      d: () => { if (twice('d')) removeAt(i) },
      z: () => undoDelete(),
      x: () => { clipboard.current = [cells[i]]; removeAt(i); setToast('Cut 1 cell — V pastes it') },
      c: () => { clipboard.current = [cells[i]]; setToast('Copied 1 cell — V pastes below, Shift+V above') },
      v: () => paste(e.shiftKey ? i : i + 1),
      m: () => setType(i, 'markdown'), y: () => setType(i, 'code'),
      o: () => { const id = cells[i]?.id; if (id) setHidden((h) => ({ ...h, [id]: !h[id] })) },
      l: () => { setLineNumbers((v) => !v); setToast(`Line numbers ${lineNumbers ? 'off' : 'on'}`) },
      h: () => setShowHelp(true),
    }
    if (k === '0') {
      e.preventDefault()
      if (twice('0') && await confirmDialog({ title: 'Clear every output?', message: 'Like restarting the kernel: all results and run counters are cleared. Your code stays.', confirmLabel: 'Clear outputs' })) {
        setOutputs({}); setCounts({}); setHidden({}); counter.current = 0; setMs(null)
      }
      return
    }
    if (act[lower]) { e.preventDefault(); act[lower]() }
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
  }

  const busy = !!running
    return (
    <div className="pg-lang snb">
      <HandoffBanner info={handoff} onClose={closeHandoff} onRestore={backup ? () => reset(backup) : null} />
      <p className="muted small pg-note">Python 3.12 with numpy, pandas, matplotlib and seaborn, in an isolated sandbox · running a cell only updates that cell (the cells above are quietly replayed for their variables) · 25 s per run · your notebook is saved in this browser · Jupyter keyboard shortcuts — press <kbd>H</kbd> outside a cell to see them</p>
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
      <section className={`card notebook snb-card ${mode === 'edit' ? 'mode-edit' : 'mode-command'}`} ref={nbRef} tabIndex={-1} onKeyDown={commandKeys} aria-label="Notebook">
        <div className="nb-toolbar">
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => run(null)}>
            {running === '__all__' ? <Loader2 size={14} className="spin" /> : <PlayCircle size={14} />} Run all
          </button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { setOutputs({}); setCounts({}); counter.current = 0; setMs(null) }} title="Clear every output (0, 0)">
            <Eraser size={14} /> Clear outputs
          </button>
          <button type="button" className={`btn btn-ghost btn-sm ${showData ? 'on' : ''}`} onClick={() => setShowData((s) => !s)} aria-expanded={showData}>
            <Database size={14} /> Datasets
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowHelp(true)} title="Keyboard shortcuts (H)"><Keyboard size={14} /> Shortcuts</button>
          <span className="grow muted small">{ms != null && !busy ? `last run ${ms} ms` : ''}</span>
          <span className={`snb-mode ${mode}`} title={mode === 'edit' ? 'Edit mode — Esc for command mode' : 'Command mode — Enter to edit the selected cell'}>{mode === 'edit' ? '✎ Edit' : '⌘ Command'}</span>
          <button type="button" className="icon-btn" onClick={() => fileInput.current?.click()} title="Open a .ipynb notebook" aria-label="Open a .ipynb notebook"><FileUp size={15} /></button>
          <input ref={fileInput} type="file" accept=".ipynb,application/json" hidden onChange={(e) => { open(e.target.files?.[0]); e.target.value = '' }} />
          <button type="button" className="icon-btn" onClick={download} title="Download as .ipynb (opens in Jupyter, VS Code, Colab)" aria-label="Download as .ipynb"><Download size={15} /></button>
        </div>
        {showData && <Datasets onUse={useDataset} onClose={() => setShowData(false)} />}
        {error && <div className="form-error">{error}</div>}

        <div className="snb-cells">
          {cells.map((c, i) => {
            const isRunning = running === '__all__' || running === c.id
            const selected = i === sel
            return (
              <div key={c.id} ref={(el) => { if (el) cellRefs.current[c.id] = el; else delete cellRefs.current[c.id] }}
                className={`nb-cell snb-cell ${c.type === 'code' ? 'nb-code' : 'snb-md-cell'} ${selected ? `selected ${mode}` : ''}`}
                onMouseDown={(e) => {
                  setSel(i)
                  if (!e.target.closest('.cm-editor, textarea, button, input, a')) { setMode('command'); setTimeout(() => nbRef.current?.focus({ preventScroll: true }), 0) }
                }}>
                <div className="nb-cell-head">
                  {c.type === 'code'
                    ? <span className="nb-prompt">In [{isRunning ? '*' : counts[c.id] ?? ' '}]</span>
                    : <span className="nb-prompt snb-md-label">Markdown</span>}
                  <span className="grow" />
                  <div className="snb-cell-actions">
                    {c.type === 'code' && (
                      <button type="button" className="btn btn-primary btn-xs" disabled={busy} onClick={() => run(c.id)} title="Run this cell · ⌘/Ctrl + Enter">
                        {running === c.id ? <Loader2 size={13} className="spin" /> : <Play size={13} />} Run
                      </button>
                    )}
                    {c.type === 'markdown' && c.source.trim() && !editing[c.id] && (
                      <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setSel(i); setMode('edit') }}><Pencil size={13} /> Edit</button>
                    )}
                    <button type="button" className="icon-btn snb-mini" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move cell up" title="Move up (Shift + ↑)"><ArrowUp size={13} /></button>
                    <button type="button" className="icon-btn snb-mini" onClick={() => move(i, 1)} disabled={i === cells.length - 1} aria-label="Move cell down" title="Move down (Shift + ↓)"><ArrowDown size={13} /></button>
                    <button type="button" className="icon-btn snb-mini" onClick={() => removeAt(i)} disabled={cells.length === 1} aria-label="Delete cell" title="Delete (D, D) — Z brings it back"><Trash2 size={13} /></button>
                  </div>
                </div>
                {c.type === 'code' ? (
                  <>
                    <div className="pg-editor nb-editor">
                      <CodeEditor value={c.source} onChange={(v) => update(c.id, v)} lang="python" tabSize={4} onRun={() => runAnd(i, 'stay')}
                        keys={editorKeys(i)} onFocus={() => { setSel(i); setMode('edit') }} lineNumbers={lineNumbers}
                        minHeight={60} label={`Code cell ${i + 1}`} placeholder="# Python code — Shift+Enter to run" />
                    </div>
                    {hidden[c.id]
                      ? (outputs[c.id] && <button type="button" className="snb-hidden-out" onClick={() => setHidden((h) => ({ ...h, [c.id]: false }))}>Output hidden — press O or click to show</button>)
                      : <Output out={outputs[c.id]} running={isRunning} />}
                  </>
                ) : (
                  <MarkdownCell cell={c} editing={!!editing[c.id]} setEditing={(v) => setEditing((e) => ({ ...e, [c.id]: v }))} onChange={(v) => update(c.id, v)}
                    onKeys={editorKeys(i)} onFocus={() => { setSel(i); setMode('edit') }} />
                )}
                <div className="snb-add" aria-label="Add a cell below">
                  <button type="button" onClick={() => insert(i + 1, 'code', '', { edit: true })}><Plus size={12} /> Code</button>
                  <button type="button" onClick={() => insert(i + 1, 'markdown', '', { edit: true })}><Type size={12} /> Text</button>
                </div>
              </div>
            )
          })}
        </div>
        {toast && <div className="snb-toast" role="status">{toast}</div>}
      </section>
      {showHelp && <ShortcutsHelp onClose={() => { setShowHelp(false); setTimeout(() => nbRef.current?.focus({ preventScroll: true }), 0) }} />}
    </div>
  )
}
