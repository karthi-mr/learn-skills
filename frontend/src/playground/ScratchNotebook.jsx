// Playground → Python notebook: a Jupyter-style notebook. Code and Markdown cells, tables and charts inline,
// sample datasets in data/, .ipynb open and download.
//
// A live kernel (one sandboxed Python process per open notebook) keeps variables between runs, so running a cell
// runs only that cell. Kernels close after a few idle minutes; the next run then quietly replays the cells above
// first, so nothing breaks — the variable inspector shows what's in memory. Stop interrupts, Restart forgets.
//
// Notebooks can be saved to the account (autosaved, several of them, any laptop) or kept as the scratch notebook
// in this browser. Keyboard works like Jupyter: command mode (blue) and edit mode (green); H lists every shortcut.
//
// Like JupyterLab, the notebook has a working folder: the file browser on the left shows it — your files (helpers.py
// you can import, data you upload, files your cells write with to_csv / %%writefile) and the read-only sample data in
// data/. Your files are saved with the notebook and written into the kernel's folder before each run; after a run the
// folder is read back, so files made by code appear. The kernel speaks IPython: magics (%time, %timeit, %%writefile,
// !ls…), display(), rich tables, full tracebacks, Tab completion from the live variables and Shift+Tab help.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown, ArrowUp, BookOpen, ChevronDown, ChevronRight, Database, Download, Eraser, FileUp, FolderTree, Footprints, Keyboard, ListTree, Loader2,
  Pencil, Play, PlayCircle, Plus, RotateCcw, Search, Square, Trash2, Type, Variable, X,
} from 'lucide-react'
import { api } from '../api'
import CodeEditor from '../components/CodeEditor'
import { importLineFor } from '../lib/autoImport'
import { plainCell, setupFrom } from '../lib/notebookTrace'
import NotebookOutput, { InputPrompt } from './notebookOutput'
import FileExplorer from './FileExplorer'
import { FileTabs } from './CodeProject'
import { deleteFolder, dirName, fileLang, maxFiles, renameFolder, starterContent } from './projectFiles'
import EXAMPLES from './notebook-examples.json'
import { HandoffBanner, useHandoff } from './HandoffBanner'
import { confirmDialog } from '../components/Dialog'
import EditorSettingsButton from '../components/EditorSettings'
import { FocusButton, FocusFrame, useFocusShortcut } from './FocusView'
import DocText, { SignatureText } from '../components/DocText'
import { callAt } from '../lib/signatureHelp'
import { wordAt } from '../lib/hoverDocs'
import {
  Datasets, FindBar, MarkdownCell, NotebookMenu, ShortcutsHelp, TocPanel, VarsPanel, foldState, headingLevel, replaceAllIn,
} from './notebookParts'

const STORE = 'skillforge.playground.notebook'                 // the scratch notebook (this browser)
const CURRENT = 'skillforge.playground.notebook.current'       // which saved notebook was open last
const PANEL = 'skillforge.playground.notebook.panel'
const FILES = 'skillforge.playground.notebook.files'           // the scratch notebook's files (this browser)
const FILES_SHOWN = 'skillforge.playground.notebook.fileBrowser'
const MAX_UPLOAD = 700_000
const MAX_ALL_FILES = 1_400_000
const TEXT_EXT = /\.(py|txt|csv|tsv|json|md|html|css|js|yaml|yml|xml|ini|cfg|sql|sh)$/i
let seq = 0
const newId = () => `c${Date.now().toString(36)}${(seq++).toString(36)}`
const Visualizer = lazy(() => import('../components/widgets/Visualizer'))

const withIds = (cells) => cells.map((c) => ({ id: newId(), type: c.type, source: c.source }))
const keepIds = (cells) => {
  const seen = new Set()
  return cells.map((c) => {
    const id = c.id && !seen.has(c.id) ? c.id : newId()
    seen.add(id)
    return { id, type: c.type, source: c.source }
  })
}
const blank = () => [{ id: newId(), type: 'code', source: '' }]
// the notebook's files: [{ path, content, encoding? }] — content null for a file only the kernel has (a chart a cell
// saved, a file too large to send back), which is listed but not kept with the notebook
const cleanNbFiles = (v) => ({
  files: (Array.isArray(v?.files) ? v.files : []).filter((f) => f && typeof f.path === 'string' && !f.path.startsWith('data/'))
    .slice(0, maxFiles('notebook')).map((f) => ({ path: f.path, content: f.content == null ? null : String(f.content), encoding: f.encoding === 'base64' ? 'base64' : 'utf-8', ...(f.binary ? { binary: true } : {}), ...(f.big ? { big: true } : {}), ...(f.size ? { size: f.size } : {}) })),
  dirs: (Array.isArray(v?.dirs) ? v.dirs : []).filter((d) => typeof d === 'string' && !d.startsWith('data')),
})
const savedFiles = (fs) => ({ files: fs.files.filter((f) => f.content != null).map(({ path, content, encoding }) => ({ path, content, encoding })), dirs: fs.dirs })
const loadScratchFiles = () => { try { return cleanNbFiles(JSON.parse(store.get(FILES) || 'null')) } catch { return cleanNbFiles(null) } }
const docJson = (cells, fs) => JSON.stringify({ cells: plain(cells), files: savedFiles(fs) })
const readUpload = (file) => new Promise((resolve, reject) => {
  if (TEXT_EXT.test(file.name)) { file.text().then((t) => resolve({ content: t, encoding: 'utf-8' }), reject); return }
  const r = new FileReader()
  r.onload = () => resolve({ content: String(r.result).replace(/^data:[^,]*,/, ''), encoding: 'base64' })
  r.onerror = () => reject(r.error)
  r.readAsDataURL(file)
})
const plain = (cells) => cells.map(({ id, type, source }) => ({ id, type, source }))
const store = { get: (k) => { try { return localStorage.getItem(k) } catch { return null } }, set: (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v) } catch { /* not remembered */ } } }
const loadScratch = () => {
  try {
    const saved = JSON.parse(store.get(STORE) || 'null')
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
      if (Array.isArray(o?.outputs)) {
        for (const x of o.outputs) {
          if (x.type === 'stream') outs.push({ output_type: 'stream', name: x.name, text: lines(x.text) })
          else if (x.type === 'error') outs.push({ output_type: 'error', ename: x.ename, evalue: x.evalue || '', traceback: (x.traceback || '').split('\n') })
          else {
            const data = {}
            if (x.png) data['image/png'] = x.png
            if (x.markdown != null) data['text/markdown'] = lines(x.markdown)
            if (x.html != null) data['text/html'] = lines(x.html)
            data['text/plain'] = lines(x.text ?? (x.png ? '<Figure>' : ''))
            outs.push(x.type === 'result'
              ? { output_type: 'execute_result', execution_count: counts[c.id] ?? null, data, metadata: {} }
              : { output_type: 'display_data', data, metadata: {} })
          }
        }
        return { cell_type: 'code', id: c.id, metadata: {}, execution_count: counts[c.id] ?? null, source: lines(c.source), outputs: outs }
      }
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
    .slice(0, 200)
    .map((c) => ({ id: newId(), type: c.cell_type, source: join(c.source).slice(0, 20000) }))
  if (!cells.length) throw new Error('No code or markdown cells found in that file.')
  return cells
}
const fmtMs = (ms) => (ms == null ? '' : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)} s`)

export default function ScratchNotebook({ onShareData }) {
  const { handoff, backup, close: closeHandoff } = useHandoff('notebook', loadScratch())
  const fromHandoff = !!handoff?.payload?.cells
  const [cells, setCells] = useState(() => (fromHandoff ? withIds(handoff.payload.cells) : loadScratch()))
  const [outputs, setOutputs] = useState({})
  const [counts, setCounts] = useState({})
  const [running, setRunning] = useState(null)      // ids of the cells being run
  const [viz, setViz] = useState(null)              // {id, n}: the cell open in the step-through visualizer
  const [waiting, setWaiting] = useState(null)      // a cell paused in input(): { id, prompt, password, seq }
  const [error, setError] = useState('')
  const [editing, setEditing] = useState({})        // markdown cells being edited
  const [showData, setShowData] = useState(false)
  const [ms, setMs] = useState(null)
  const [sel, setSel] = useState(0)                 // the cursor cell
  const [anchor, setAnchor] = useState(0)           // other end of a Shift-selection
  const [mode, setMode] = useState('command')       // 'command' | 'edit'
  const [hidden, setHidden] = useState({})          // outputs collapsed with O
  const [collapsed, setCollapsed] = useState({})    // folded headings
  const [lineNumbers, setLineNumbers] = useState(true)
  const [showHelp, setShowHelp] = useState(false)
  const [showFind, setShowFind] = useState(false)
  const [panel, setPanel] = useState(() => store.get(PANEL) || null)   // 'vars' | 'toc' | null
  const [toast, setToast] = useState('')
  // the working folder
  const [nbFiles, setNbFiles] = useState(() => (fromHandoff && handoff.payload.files ? cleanNbFiles(handoff.payload.files) : loadScratchFiles()))
  const [dataFiles, setDataFiles] = useState([])      // data/*.csv — read-only samples
  const [showFiles, setShowFiles] = useState(() => store.get(FILES_SHOWN) !== '0')
  const [fileTabs, setFileTabs] = useState([])        // files open next to the notebook
  const [fileTab, setFileTab] = useState(null)        // the one shown (null: the notebook)
  const [docTip, setDocTip] = useState(null)          // Shift+Tab help: { cellId, info | error }
  const filesRef = useRef(nbFiles)
  filesRef.current = nbFiles
  // kernel
  const [kernelId, setKernelId] = useState(null)
  const [vars, setVars] = useState([])
  const replay = useRef(true)                       // replay the cells above when a run lands on a new kernel
  const emptyKernel = useRef(false)                       // the kernel was started empty (for Tab / Shift+Tab): still replay
  const starting = useRef(null)
  // saved notebooks
  const [docs, setDocs] = useState(null)
  const [docId, setDocId] = useState(null)          // null: the scratch notebook in this browser
  const [title, setTitle] = useState('')
  const [saveState, setSaveState] = useState('saved')
  const saved = useRef('')                          // JSON of the cells as last loaded / saved
  const saveTimer = useRef(null)

  const counter = useRef(0)
  const fileInput = useRef(null)
  const [focus, setFocus] = useState(false)
  const rootRef = useRef(null)
  useFocusShortcut(rootRef, focus, () => setFocus((f) => !f))
  const nbRef = useRef(null)
  const cellRefs = useRef({})
  const clipboard = useRef([])
  const trash = useRef([])
  const lastKey = useRef({ key: '', at: 0 })
  const cellsRef = useRef(cells)
  // the functions and classes the cells define (their headers): when one changes, every cell re-checks its calls
  const defsKey = useMemo(() => cells.filter((c) => c.type === 'code')
    .map((c) => (c.source.match(/^[ \t]*(?:async\s+)?(?:def|class)\s+\w+.*$|^[ \t]*\w+\s*=/gm) || []).join('\n')).join('\n'), [cells])
  cellsRef.current = cells
  const nbKey = docId ? `saved-${docId}` : 'local'
  const lo = Math.min(sel, anchor)
  const hi = Math.max(sel, anchor)
  const { hidden: folded, under } = useMemo(() => foldState(cells, collapsed), [cells, collapsed])

  // ---- saving ----
  useEffect(() => {
    if (docId == null) {
      store.set(STORE, JSON.stringify(cells))
      try { localStorage.setItem(FILES, JSON.stringify(savedFiles(nbFiles))) } catch { setToast("This browser's storage is full — the notebook's files aren't kept here (save the notebook to your account)") }
      return undefined
    }
    const json = docJson(cells, nbFiles)
    if (json === saved.current) return undefined
    setSaveState('unsaved')
    clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => save(docId, json), 1200)
    return undefined
  }, [cells, nbFiles, docId]) // eslint-disable-line react-hooks/exhaustive-deps
  const save = async (id, json) => {
    clearTimeout(saveTimer.current); saveTimer.current = null
    setSaveState('saving')
    try {
      const row = await api.saveNotebook(id, JSON.parse(json))
      saved.current = json
      setDocs((ds) => ds && [row, ...ds.filter((d) => d.id !== id)])
      setSaveState(docJson(cellsRef.current, filesRef.current) === json ? 'saved' : 'unsaved')
    } catch (e) {
      setSaveState('error')
      if (e?.status === 422) { setError(e.message); return }
      saveTimer.current = setTimeout(() => save(id, docJson(cellsRef.current, filesRef.current)), 5000)
    }
  }
  const flush = async () => {
    if (docId != null && saveTimer.current) await save(docId, docJson(cellsRef.current, filesRef.current))
  }
  // No browser "Leave site?" box: unsaved changes are saved the moment the tab is hidden or closed instead
  // (keepalive lets the request finish while the page unloads).
  useEffect(() => {
    const saveNow = () => {
      if (!saveTimer.current || docId == null) return
      clearTimeout(saveTimer.current); saveTimer.current = null
      api.saveNotebook(docId, JSON.parse(docJson(cellsRef.current, filesRef.current)), { keepalive: true }).catch(() => {})
    }
    const onVisibility = () => { if (document.visibilityState === 'hidden') saveNow() }
    window.addEventListener('pagehide', saveNow)
    document.addEventListener('visibilitychange', onVisibility)
    return () => { window.removeEventListener('pagehide', saveNow); document.removeEventListener('visibilitychange', onVisibility) }
  }, [docId])

  const reset = (next) => {
    setCells(next); setOutputs({}); setCounts({}); setEditing({}); setHidden({}); setCollapsed({}); setError(''); setMs(null)
    setSel(0); setAnchor(0); setMode('command'); counter.current = 0
  }
  // doc: {id, title, cells} or null for the scratch notebook; keep: same cells, just saved (keep outputs and selection)
  const switchTo = (doc, { keep = false } = {}) => {
    clearTimeout(saveTimer.current); saveTimer.current = null
    const next = doc ? keepIds(doc.cells?.length ? doc.cells : blank()) : loadScratch()
    const nextFiles = doc ? (keep ? filesRef.current : cleanNbFiles(doc.files)) : loadScratchFiles()
    saved.current = doc ? docJson(next, nextFiles) : ''
    setNbFiles(nextFiles); setFileTabs([]); setFileTab(null); setDocTip(null)
    setDocId(doc ? doc.id : null); setTitle(doc ? doc.title : ''); setSaveState('saved')
    setKernelId(null); setVars([]); replay.current = true; emptyKernel.current = false
    store.set(CURRENT, doc ? String(doc.id) : null)
    if (keep) setCells(next)
    else reset(next)
  }
  const openDoc = async (id) => {
    if (id === docId) return
    try {
      await flush()
      switchTo(id == null ? null : await api.savedNotebook(id))
    } catch (e) { setError(e.message) }
  }
  const createDoc = async (name, newCells, { keep = false } = {}) => {
    try {
      await flush()
      const doc = await api.createNotebook({ title: name, cells: plain(newCells), ...(keep ? { files: savedFiles(filesRef.current) } : {}) })
      setDocs((ds) => [doc, ...(ds || [])])
      switchTo(doc, { keep })
      setToast(`Saved “${doc.title}” to your account`)
      return doc
    } catch (e) { setError(e.message); return null }
  }
  useEffect(() => {
    api.savedNotebooks().then((r) => {
      setDocs(r.notebooks)
      const want = Number(store.get(CURRENT))
      if (!fromHandoff && want && r.notebooks.some((n) => n.id === want)) api.savedNotebook(want).then(switchTo).catch(() => {})
    }).catch(() => setDocs([]))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { onShareData?.(() => ({ cells: cells.map((c) => ({ type: c.type, source: c.source })), files: savedFiles(nbFiles) })) })
  useEffect(() => { store.set(FILES_SHOWN, showFiles ? '1' : '0') }, [showFiles])
  useEffect(() => {                                   // the sample datasets, until a run lists the real folder
    api.notebookDatasets().then((r) => setDataFiles((d) => (d.length ? d : r.datasets.map((x) => ({ path: x.path, size: x.bytes }))))).catch(() => {})
  }, [])
  useEffect(() => {
    if (sel > cells.length - 1) setSel(Math.max(0, cells.length - 1))
    if (anchor > cells.length - 1) setAnchor(Math.max(0, cells.length - 1))
  }, [cells.length, sel, anchor])
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(''), 2200); return () => clearTimeout(t) }, [toast])
  useEffect(() => { store.set(PANEL, panel) }, [panel])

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
  const focusNotebook = () => nbRef.current?.focus({ preventScroll: true })

  // ---- selection ----
  const selectOnly = (i) => { setSel(i); setAnchor(i) }
  const visible = (i) => i >= 0 && i < cells.length && !folded.has(cells[i].id)
  const step = (from, dir) => { let j = from + dir; while (j >= 0 && j < cells.length && !visible(j)) j += dir; return visible(j) ? j : from }
  const reveal = (index) => {                   // unfold whatever hides this cell
    let c = { ...collapsed }
    const id = cellsRef.current[index]?.id
    for (let j = index - 1; j >= 0 && foldState(cellsRef.current, c).hidden.has(id); j--) {
      if (c[cellsRef.current[j].id]) { c = { ...c }; delete c[cellsRef.current[j].id] }
    }
    setCollapsed(c)
  }
  const goTo = (index) => { reveal(index); selectOnly(index); setMode('command'); focusNotebook() }

  // ---- editing cells ----
  const update = (id, source) => setCells((cs) => cs.map((c) => (c.id === id ? { ...c, source } : c)))
  const insert = (index, type, source = '', { edit = false } = {}) => {
    const cell = { id: newId(), type, source }
    setCells((cs) => [...cs.slice(0, index), cell, ...cs.slice(index)])
    selectOnly(index)
    setMode(edit ? 'edit' : 'command')
    if (type === 'markdown' && edit) setEditing((e) => ({ ...e, [cell.id]: true }))
    return cell
  }
  const removeRange = (a, b) => {
    const cs = cellsRef.current
    if (b - a + 1 >= cs.length) { setToast('A notebook needs at least one cell'); return }
    const gone = cs.slice(a, b + 1)
    trash.current.push({ cells: gone, index: a, outputs: Object.fromEntries(gone.map((c) => [c.id, outputs[c.id]])) })
    setCells(cs.filter((_, i) => i < a || i > b))
    selectOnly(Math.min(a, cs.length - gone.length - 1))
  }
  const undoDelete = () => {
    const last = trash.current.pop()
    if (!last) { setToast('Nothing to undo'); return }
    setCells((cs) => [...cs.slice(0, last.index), ...last.cells, ...cs.slice(last.index)])
    setOutputs((o) => { const n = { ...o }; for (const [id, out] of Object.entries(last.outputs)) if (out) n[id] = out; return n })
    setSel(last.index + last.cells.length - 1); setAnchor(last.index)
  }
  const moveRange = (a, b, delta) => {
    const cs = cellsRef.current
    if (a + delta < 0 || b + delta >= cs.length) return
    const next = cs.slice()
    const block = next.splice(a, b - a + 1)
    next.splice(a + delta, 0, ...block)
    setCells(next)
    const cursorAtEnd = sel >= anchor && sel >= a && sel <= b
    setSel((cursorAtEnd ? b : a) + delta); setAnchor((cursorAtEnd ? a : b) + delta)
  }
  const setType = (a, b, type) => setCells((cs) => cs.map((c, i) => (i >= a && i <= b && c.type !== type ? { ...c, type } : c)))
  const paste = (index) => {
    if (!clipboard.current.length) { setToast('Nothing copied yet — select a cell and press C'); return }
    const copies = withIds(clipboard.current)
    setCells((cs) => [...cs.slice(0, index), ...copies, ...cs.slice(index)])
    setAnchor(index); setSel(index + copies.length - 1)
  }
  const merge = (a, b) => {
    const cs = cellsRef.current
    if (a === b) b = a + 1
    if (b >= cs.length) { setToast('No cell below to merge with'); return }
    const group = cs.slice(a, b + 1)
    const merged = { ...group[0], source: group.map((c) => c.source.replace(/\s+$/, '')).join('\n\n') }
    setCells([...cs.slice(0, a), merged, ...cs.slice(b + 1)])
    setOutputs((o) => { const n = { ...o }; for (const c of group) delete n[c.id]; return n })
    setCounts((o) => { const n = { ...o }; for (const c of group) delete n[c.id]; return n })
    selectOnly(a)
    setToast(`Merged ${group.length} cells`)
  }
  const split = (index, pos) => {
    const cs = cellsRef.current
    const cell = cs[index]
    if (!cell) return
    const head = cell.source.slice(0, pos).replace(/\s+$/, '')
    const tail = cell.source.slice(pos).replace(/^\s*\n/, '')
    const second = { id: newId(), type: cell.type, source: tail }
    setCells([...cs.slice(0, index), { ...cell, source: head }, second, ...cs.slice(index + 1)])
    selectOnly(index + 1)
    setMode('edit')
    if (cell.type === 'markdown') setEditing((e) => ({ ...e, [cell.id]: false, [second.id]: true }))
  }
  const toggleFold = (index, want) => {
    const c = cellsRef.current[index]
    if (!c || headingLevel(c) == null) return false
    setCollapsed((m) => { const n = { ...m }; if (want ?? !m[c.id]) n[c.id] = true; else delete n[c.id]; return n })
    return true
  }

  // ---- running ----
  const runCells = async (ids, { fresh = false } = {}) => {
    if (running) return
    const code = cellsRef.current.filter((c) => c.type === 'code')
    const targets = code.filter((c) => ids.includes(c.id))
    if (!targets.length) return
    const first = code.findIndex((c) => c.id === targets[0].id)
    const toReq = (c) => ({ id: c.id, code: c.source })
    setRunning(targets.map((c) => c.id)); setError('')
    const force = emptyKernel.current && !fresh
    const setup = (replay.current || force) && !fresh ? code.slice(0, first).map(toReq) : []
    const had = kernelId
    const fs = filesRef.current
    let paused = false
    try {
      const r = await api.kernelRun({ nb: nbKey, kernel_id: fresh ? null : kernelId, setup, cells: targets.map(toReq), files: fileReq(fs), dirs: fs.dirs, replay: force })
      emptyKernel.current = false
      applyReply(r)
      replay.current = true
      setMs(r.ms)
      paused = Boolean(r.waiting)
      const n = setup.length
      if (r.setup_errors) setToast(`${r.setup_errors} cell${r.setup_errors > 1 ? 's' : ''} above failed while being replayed — Run all to see why`)
      else if (r.fresh && n && !r.died) setToast(`${had ? 'The kernel had closed — a new one' : 'Kernel started —'} replayed the ${n} code cell${n > 1 ? 's' : ''} above first`)
    } catch (e) {
      setError(e.message)
    } finally {
      if (!paused) setRunning(null)
    }
  }
  // a run's reply → the cells' outputs (a cell paused in input() comes back with what it printed so far)
  const applyReply = (r) => {
    if (Array.isArray(r.files)) mergeListing(r)
    if (r.file_problems?.length) setToast(`Some files couldn't be written: ${r.file_problems.join('; ')}`)
    setOutputs((o) => { const n = { ...o }; for (const c of r.cells) n[c.id] = c; return n })
    setCounts((o) => { const n = { ...o }; for (const c of r.cells) if (c.count != null) n[c.id] = c.count; return n })
    setHidden((h) => { const n = { ...h }; for (const c of r.cells) delete n[c.id]; return n })
    if (!r.waiting) setVars(r.vars || [])
    setKernelId(r.kernel_id || null)
    setWaiting(r.waiting ? { ...r.waiting, seq: Date.now() } : null)
  }
  // the answer typed under a cell that called input() (cancel: Stop / Esc) → the run goes on
  const answerInput = async (value, cancel = false) => {
    if (!waiting) return
    setWaiting(null)
    try {
      const r = await api.kernelInput(nbKey, value, cancel)
      applyReply(r)
      if (r.waiting) return
      setMs(r.ms)
    } catch (e) {
      setError(e.message)
    }
    setRunning(null)
  }
  const fileReq = (fs) => fs.files.map((f) => (f.content == null ? { path: f.path, keep: true } : { path: f.path, content: f.content, encoding: f.encoding || 'utf-8' }))
  // Tab / Shift+Tab before any run: start the kernel quietly, with nothing run in it (like opening a notebook in
  // Jupyter) — it knows your files and the libraries; the first real run still replays the cells above
  const startKernel = () => {
    if (kernelId) return Promise.resolve(kernelId)
    if (running) return Promise.resolve(null)
    if (!starting.current) {
      starting.current = (async () => {
        try {
          const fs = filesRef.current
          const r = await api.kernelRun({ nb: nbKey, kernel_id: null, setup: [], cells: [], files: fileReq(fs), dirs: fs.dirs })
          if (Array.isArray(r.files)) mergeListing(r)
          setVars(r.vars || [])
          setKernelId(r.kernel_id || null)
          if (r.fresh) emptyKernel.current = true
          return r.kernel_id || null
        } catch { return null } finally { starting.current = null }
      })()
    }
    return starting.current
  }
  // the kernel's folder after a run → the file browser: new and changed files come with their text, the others keep
  // what the browser has; files only the kernel has (a saved chart, a big file) are listed without content
  const mergeListing = (r) => {
    setDataFiles(r.files.filter((f) => f.readonly).map((f) => ({ path: f.path, size: f.size })))
    setNbFiles((cur) => {
      const before = new Map(cur.files.map((f) => [f.path, f]))
      const files = r.files.filter((f) => !f.readonly).map((f) => {
        if (f.text != null) return { path: f.path, content: f.text, encoding: 'utf-8' }
        const had = before.get(f.path)
        if (had && !f.binary && !f.big) return had
        return { path: f.path, content: null, encoding: 'utf-8', ...(f.big ? { big: true } : { binary: true }), size: f.size }
      })
      const added = files.filter((f) => !before.has(f.path)).map((f) => f.path)
      if (added.length) setToast(`New in the folder: ${added.slice(0, 3).join(', ')}${added.length > 3 ? ` and ${added.length - 3} more` : ''}`)
      return { files, dirs: (r.dirs || []).filter((d) => d !== 'data' && !d.startsWith('data/')) }
    })
  }
  const codeIds = (from, to) => cellsRef.current.slice(from, to + 1).filter((c) => c.type === 'code').map((c) => c.id)
  const runAll = () => runCells(codeIds(0, cellsRef.current.length - 1))
  const runAbove = () => runCells(codeIds(0, sel - 1))
  const runBelow = () => runCells(codeIds(sel, cellsRef.current.length - 1))
  const stop = () => (waiting ? answerInput('', true) : api.kernelInterrupt(nbKey).catch(() => {}))
  const restart = async ({ thenRunAll = false, ask = true } = {}) => {
    if (ask && !await confirmDialog({
      title: thenRunAll ? 'Restart the kernel and run every cell?' : 'Restart the kernel?',
      message: 'Every variable in memory is forgotten. Your code and the outputs on the page stay.',
      confirmLabel: thenRunAll ? 'Restart & run all' : 'Restart', danger: !thenRunAll,
    })) return
    await api.kernelRestart(nbKey).catch(() => {})
    setKernelId(null); setVars([]); replay.current = false; emptyKernel.current = false
    if (thenRunAll) { setCounts({}); runCells(codeIds(0, cellsRef.current.length - 1), { fresh: true }) }
    else setToast('Kernel restarted — variables cleared')
  }

  // run the selection, then: 'stay' (⌘/Ctrl+Enter), 'next' (Shift+Enter), 'insert' (Alt+Enter)
  const runAnd = (a, b, then) => {
    const cs = cellsRef.current
    if (!cs[a]) return
    const group = cs.slice(a, b + 1)
    const mdIds = group.filter((c) => c.type === 'markdown').map((c) => c.id)
    if (mdIds.length) setEditing((e) => { const n = { ...e }; for (const id of mdIds) n[id] = false; return n })
    runCells(group.filter((c) => c.type === 'code').map((c) => c.id))
    if (then === 'stay') { setMode('command'); return }
    if (then === 'insert') { insert(b + 1, 'code', '', { edit: true }); return }
    if (b === cs.length - 1) insert(b + 1, 'code', '', { edit: true })      // like Jupyter: a new cell at the end
    else { selectOnly(step(b, 1)); setMode('command') }
  }
  const editorKeys = (index) => ({
    'Shift-Enter': () => runAnd(index, index, 'next'),
    'Alt-Enter': () => runAnd(index, index, 'insert'),
    'Mod-Enter': () => runAnd(index, index, 'stay'),
    Split: (view) => split(index, view?.state ? view.state.selection.main.head : view?.selectionStart ?? 0),
    'Shift-Tab': (view) => showDoc(index, view.state.doc.toString(), view.state.selection.main.head),
    Escape: () => { setDocTip(null); const c = cellsRef.current[index]; if (c?.type === 'markdown' && c.source.trim()) setEditing((e) => ({ ...e, [c.id]: false })); setMode('command'); focusNotebook() },
  })

  // Shift+Tab: the signature and docstring of the name at the cursor, from the kernel
  const showDoc = async (index, code, pos) => {
    const cell = cellsRef.current[index]
    if (!cell) return
    if (running) { setDocTip({ cellId: cell.id, error: 'The kernel is busy running — try again when it is done.' }); return }
    if (!kernelId) {
      setDocTip({ cellId: cell.id, error: 'Starting the kernel…' })
      if (!(await startKernel())) { setDocTip({ cellId: cell.id, error: "The kernel couldn't start — run a cell to try again." }); return }
    }
    // like Jupyter: on an argument (or just after the `(`), the help is for the function being called
    const w = wordAt(code, pos) || wordAt(code, Math.max(0, pos - 1))
    if (!w || /^\d/.test(w.name) || code[pos - 1] === '(' || code[pos - 1] === ',') {
      const call = callAt(code, pos, 'python')
      if (call) pos = call.calleeTo
    }
    try { const info = await api.kernelDoc(nbKey, code, pos); setDocTip({ cellId: cell.id, ...(info.error ? { error: info.error } : { info }) }) }
    catch (e) { setDocTip({ cellId: cell.id, error: e.message }) }
  }
  // parameter hints for names the editor doesn't know (defined in other cells): ask the running kernel, if idle
  const signature = (code, pos) => (kernelId && !running && !waiting ? api.kernelDoc(nbKey, code, pos) : Promise.resolve(null))
  const complete = async (code, pos, explicit) => {
    if (running) return null
    if (!kernelId && !(explicit && await startKernel())) return null     // Tab starts it; typing alone doesn't
    return api.kernelComplete(nbKey, code, pos).then((r) => r.result)
  }

  // ---- the working folder (file browser) ----
  const setFiles = (fn) => setNbFiles((cur) => ({ ...cur, ...fn(cur) }))
  const openFile = (path) => {
    if (path.startsWith('data/')) { loadData(path); return }
    setFileTabs((t) => (t.includes(path) ? t : [...t, path])); setFileTab(path)
  }
  const closeFileTab = (path) => setFileTabs((t) => {
    const i = t.indexOf(path)
    const next = t.filter((p) => p !== path)
    if (fileTab === path) setFileTab(next[Math.min(i, next.length - 1)] || null)
    return next
  })
  const keepDir = (path) => { const d = dirName(path); if (d) setFiles((cur) => ({ dirs: cur.dirs.includes(d) ? cur.dirs : [...cur.dirs, d] })) }
  const addFile = (path) => { setFiles((cur) => ({ files: [...cur.files, { path, content: starterContent('notebook', path), encoding: 'utf-8' }] })); openFile(path) }
  const addDir = (path) => setFiles((cur) => ({
    dirs: [...cur.dirs, path],
    files: cur.files.length < maxFiles('notebook') ? [...cur.files, { path: `${path}/__init__.py`, content: starterContent('notebook', `${path}/__init__.py`), encoding: 'utf-8' }] : cur.files,
  }))
  const renameFile = (from, to) => {
    setFiles((cur) => ({ files: cur.files.map((f) => (f.path === from ? { ...f, path: to } : f)) }))
    setFileTabs((t) => t.map((p) => (p === from ? to : p))); if (fileTab === from) setFileTab(to)
    keepDir(from)
  }
  const moveDir = (from, to) => {
    const asNames = filesRef.current.files.map((f) => ({ ...f, name: f.path }))
    const next = renameFolder(asNames, filesRef.current.dirs, from, to)
    const move = (p) => (p === from ? to : p.startsWith(`${from}/`) ? to + p.slice(from.length) : p)
    setNbFiles({ files: next.files.map(({ name, ...f }) => ({ ...f, path: name })), dirs: next.folders })
    setFileTabs((t) => t.map(move)); setFileTab((p) => (p ? move(p) : p))
    keepDir(from)
  }
  const removeFile = async (path) => {
    const f = filesRef.current.files.find((x) => x.path === path)
    if (f?.content && f.content !== starterContent('notebook', path) && !(await confirmDialog({ title: `Delete ${path}?`, message: 'It is removed from the notebook (and from the kernel’s folder on the next run).', confirmLabel: 'Delete', danger: true }))) return
    setFiles((cur) => ({ files: cur.files.filter((x) => x.path !== path) })); closeFileTab(path); keepDir(path)
  }
  const removeDir = async (path) => {
    const asNames = filesRef.current.files.map((f) => ({ ...f, name: f.path }))
    const gone = asNames.filter((f) => f.name.startsWith(`${path}/`))
    if (gone.some((f) => f.content && f.content !== starterContent('notebook', f.name))
      && !(await confirmDialog({ title: `Delete ${path}/?`, message: `The folder and its ${gone.length} file${gone.length === 1 ? '' : 's'} are removed from the notebook.`, confirmLabel: 'Delete', danger: true }))) return
    const next = deleteFolder(asNames, filesRef.current.dirs, path)
    setNbFiles({ files: next.files.map(({ name, ...f }) => ({ ...f, path: name })), dirs: next.folders })
    setFileTabs((t) => t.filter((p) => !next.removed.includes(p))); if (next.removed.includes(fileTab)) setFileTab(null)
    keepDir(path)
  }
  const upload = async (list, folder) => {
    const cur = filesRef.current
    let total = cur.files.reduce((n, f) => n + (f.content?.length || 0), 0)
    const added = []
    for (const file of list) {
      const name = file.name.replace(/[^A-Za-z0-9_.-]+/g, '_').replace(/^[.-]+/, '') || 'upload'
      const path = folder ? `${folder}/${name}` : name
      if (file.size > MAX_UPLOAD) { setToast(`${file.name} is over ${Math.round(MAX_UPLOAD / 1000)} KB — too large to keep with the notebook`); continue }
      if (cur.files.length + added.length >= maxFiles('notebook')) { setToast(`A notebook can keep ${maxFiles('notebook')} files`); break }
      try {
        const { content, encoding } = await readUpload(file)
        if (total + content.length > MAX_ALL_FILES) { setToast('The notebook’s files would be over 1.4 MB — delete one first'); break }
        total += content.length
        added.push({ path, content, encoding })
      } catch { setToast(`Couldn't read ${file.name}`) }
    }
    if (!added.length) return
    setFiles((c) => ({ files: [...c.files.filter((f) => !added.some((a) => a.path === f.path)), ...added] }))
    setToast(`Uploaded ${added.map((a) => a.path).join(', ')} — your cells can read ${added.length > 1 ? 'them' : 'it'} after the next run starts`)
  }
  const loadData = (path) => {
    const hasPandas = cellsRef.current.some((c) => c.type === 'code' && /import pandas as pd/.test(c.source))
    const name = path.split('/').pop().replace(/\.\w+$/, '').replace(/\W+/g, '_')
    insert(Math.min(hi + 1, cellsRef.current.length), 'code', `${hasPandas ? '' : 'import pandas as pd\n\n'}${name} = pd.read_csv("${path}"${path.endsWith('.tsv') ? ', sep="\\t"' : ''})\n${name}.head()`)
    setFileTab(null)
  }
  const importInCell = (path, name) => {             // the explorer's "Import into the notebook": a new cell below
    const line = importLineFor('notebook', '', path, name)
    if (!line) return
    insert(Math.min(hi + 1, cellsRef.current.length), 'code', line, { edit: true })
    setFileTab(null)
    setToast(`Added a cell: ${line}`)
  }
  const fileContent = (path, v) => setFiles((cur) => ({ files: cur.files.map((f) => (f.path === path ? { ...f, content: v, encoding: 'utf-8' } : f)) }))

  const twice = (key) => {          // D,D · 0,0 · I,I — the same key twice within a moment
    const now = Date.now()
    const hit = lastKey.current.key === key && now - lastKey.current.at < 700
    lastKey.current = hit ? { key: '', at: 0 } : { key, at: now }
    return hit
  }
  const commandKeys = (e) => {
    if (e.target !== nbRef.current || mode !== 'command' || showHelp || fileTab) return
    const k = e.key
    const mod = e.metaKey || e.ctrlKey
    const i = sel
    if (k === 'Enter') {
      e.preventDefault()
      if (e.shiftKey) runAnd(lo, hi, 'next')
      else if (mod) runAnd(lo, hi, 'stay')
      else if (e.altKey) runAnd(lo, hi, 'insert')
      else { selectOnly(i); setMode('edit') }
      return
    }
    const up = k === 'ArrowUp' || k === 'k' || k === 'K'
    const down = k === 'ArrowDown' || k === 'j' || k === 'J'
    if ((up || down) && mod && e.shiftKey) { e.preventDefault(); moveRange(lo, hi, up ? -1 : 1); return }
    if (mod || e.altKey) return                                // leave ⌘/Ctrl shortcuts (copy, find…) to the browser
    if ((up || down) && e.shiftKey) { e.preventDefault(); setSel(step(i, up ? -1 : 1)); return }
    if (up || down) { e.preventDefault(); selectOnly(step(i, up ? -1 : 1)); return }
    if (k === 'ArrowLeft' || k === 'ArrowRight') { if (toggleFold(i, k === 'ArrowLeft')) e.preventDefault(); return }
    const lower = k.toLowerCase()
    const act = {
      a: () => insert(lo, 'code'), b: () => insert(hi + 1, 'code'),
      d: () => { if (twice('d')) removeRange(lo, hi) },
      z: () => undoDelete(),
      x: () => { clipboard.current = cells.slice(lo, hi + 1); removeRange(lo, hi); setToast(`Cut ${hi - lo + 1} cell${hi > lo ? 's' : ''} — V pastes`) },
      c: () => { clipboard.current = cells.slice(lo, hi + 1); setToast(`Copied ${hi - lo + 1} cell${hi > lo ? 's' : ''} — V pastes below, Shift+V above`) },
      v: () => paste(e.shiftKey ? lo : hi + 1),
      m: () => (e.shiftKey ? merge(lo, hi) : setType(lo, hi, 'markdown')),
      y: () => setType(lo, hi, 'code'),
      o: () => setHidden((h) => { const n = { ...h }; const hide = !h[cells[i]?.id]; for (const c of cells.slice(lo, hi + 1)) if (hide) n[c.id] = true; else delete n[c.id]; return n }),
      l: () => { setLineNumbers((v) => !v); setToast(`Line numbers ${lineNumbers ? 'off' : 'on'}`) },
      f: () => setShowFind(true),
      h: () => setShowHelp(true),
      i: () => { if (twice('i')) { if (running) { stop(); setToast('Stopping…') } else setToast('Nothing is running') } },
      0: () => { if (twice('0')) restart() },
    }
    if (act[lower]) { e.preventDefault(); act[lower]() }
  }

  // ---- find & replace ----
  const findGo = async ({ index, from, to }) => {
    reveal(index); selectOnly(index)
    const c = cellsRef.current[index]
    if (c.type === 'markdown') {
      setEditing((e) => ({ ...e, [c.id]: true }))
      setTimeout(() => { const t = cellRefs.current[c.id]?.querySelector('textarea'); if (t) { t.setSelectionRange(from, to); t.blur(); t.focus() } }, 30)
      return
    }
    const { EditorView } = await import('@codemirror/view')
    const el = cellRefs.current[c.id]?.querySelector('.cm-editor')
    const view = el && EditorView.findFromDOM(el)
    if (view) view.dispatch({ selection: { anchor: from, head: to }, scrollIntoView: true })
  }
  const replaceOne = ({ index, from, to }, text) => {
    const c = cellsRef.current[index]
    update(c.id, c.source.slice(0, from) + text + c.source.slice(to))
  }
  const replaceAll = (query, text, matchCase, n) => {
    setCells((cs) => cs.map((c) => ({ ...c, source: replaceAllIn(c.source, query, text, matchCase) })))
    setToast(`Replaced ${n} match${n > 1 ? 'es' : ''}`)
  }

  const download = () => {
    const blob = new Blob([JSON.stringify(toIpynb(cells, outputs, counts), null, 1)], { type: 'application/x-ipynb+json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${(docId ? title : 'skillforge-notebook').replace(/[^\w.-]+/g, '-').replace(/^-|-$/g, '') || 'notebook'}.ipynb`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const open = (file) => {
    if (!file) return
    if (file.size > 2_000_000) { setError('That notebook is over 2 MB — too large to open here.'); return }
    file.text().then((text) => createDoc(file.name.replace(/\.ipynb$/i, ''), fromIpynb(JSON.parse(text))))
      .catch((e) => setError(`Couldn't open that file: ${e.message}`))
  }
  const useDataset = (d) => {
    const name = d.path.split('/').pop().replace('.csv', '')
    const hasPandas = cells.some((c) => c.type === 'code' && /import pandas as pd/.test(c.source))
    insert(cells.length, 'code', `${hasPandas ? '' : 'import pandas as pd\n\n'}${name} = pd.read_csv("${d.path}")\n${name}.head()`)
    setShowData(false)
  }
  const deleteDoc = async () => {
    if (!await confirmDialog({ title: `Delete “${title}”?`, message: 'The notebook is removed from your account for good. Download it first (.ipynb) if you might want it again.', confirmLabel: 'Delete notebook', danger: true })) return
    try {
      clearTimeout(saveTimer.current); saveTimer.current = null
      await api.deleteNotebook(docId)
      setDocs((ds) => ds.filter((d) => d.id !== docId))
      switchTo(null)
      setToast('Notebook deleted — this is your scratch notebook')
    } catch (e) { setError(e.message) }
  }

  const busy = !!running
  const kernelState = busy ? 'busy' : kernelId ? 'idle' : 'off'
  return (
    <div className="pg-lang snb" ref={rootRef}>
      <HandoffBanner info={handoff} onClose={closeHandoff} onRestore={backup ? () => { switchTo(null); reset(backup) } : null} />
      <p className="muted small pg-note">
        Python 3.13 with numpy, pandas, matplotlib and seaborn, in an isolated sandbox · a live kernel keeps your
        variables between runs (it closes after 10 idle minutes — the next run replays the cells above first) ·
        25 s per run · the Files panel is the notebook&apos;s folder: add modules to import, upload data, see files your code writes ·
        IPython magics (<code>%timeit</code>, <code>%%writefile</code>, <code>!ls</code>, <code>len?</code>) · <kbd>Tab</kbd> completes, <kbd>Shift</kbd>+<kbd>Tab</kbd> shows help ·
        Jupyter shortcuts — press <kbd>H</kbd> outside a cell
      </p>
      <div className="pg-examples">
        <button type="button" className="chip-btn snb-blank" onClick={() => createDoc('Untitled notebook', blank())}><Plus size={13} /> New notebook</button>
        <span className="muted small">Open an example as a new notebook:</span>
        {EXAMPLES.map((ex) => <button key={ex.id} type="button" className="chip-btn" onClick={() => createDoc(ex.label, withIds(ex.cells))}>{ex.label}</button>)}
      </div>
      {focus && <div className="pgf-placeholder card pgf-slot-note"><span className="muted">The notebook is in focus view.</span><button type="button" className="btn btn-ghost btn-sm" onClick={() => setFocus(false)}>Leave focus view</button></div>}
      <FocusFrame focus={focus} onClose={() => setFocus(false)} label="Notebook focus view" kind="notebook" title={title || 'Notebook'}>
      <section className={`card notebook snb-card ${mode === 'edit' ? 'mode-edit' : 'mode-command'}`} ref={nbRef} tabIndex={-1} onKeyDown={commandKeys} aria-label="Notebook">
        <NotebookMenu docs={docs} docId={docId} title={title} saveState={saveState}
          onOpen={openDoc} onNew={() => createDoc('Untitled notebook', blank())}
          onSaveScratch={() => createDoc('My notebook', cells, { keep: true })}
          onRename={async (name) => { try { const row = await api.saveNotebook(docId, { title: name }); setTitle(row.title); setDocs((ds) => ds.map((d) => (d.id === docId ? row : d))) } catch (e) { setError(e.message) } }}
          onDuplicate={async () => { try { await flush(); const doc = await api.duplicateNotebook(docId); setDocs((ds) => [doc, ...ds]); switchTo(doc); setToast(`Opened “${doc.title}”`) } catch (e) { setError(e.message) } }}
          onDelete={deleteDoc} />
        <div className="nb-toolbar">
          <div className="snb-split">
            <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={runAll} title="Run all cells">
              {busy && running.length > 1 ? <Loader2 size={14} className="spin" /> : <PlayCircle size={14} />} Run all
            </button>
            <RunMenu disabled={busy} onAbove={runAbove} onBelow={runBelow} onRestartAll={() => restart({ thenRunAll: true })} atTop={sel === 0} />
          </div>
          {busy
            ? <button type="button" className="btn btn-danger btn-sm" onClick={stop} title="Interrupt the kernel (I, I)"><Square size={13} /> Stop</button>
            : <button type="button" className="btn btn-ghost btn-sm" onClick={() => restart()} title="Restart the kernel — forget every variable (0, 0)"><RotateCcw size={14} /> Restart</button>}
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { setOutputs({}); setCounts({}); counter.current = 0; setMs(null) }} title="Clear every output (the variables stay)">
            <Eraser size={14} /> Clear
          </button>
          <button type="button" className={`btn btn-ghost btn-sm ${showFiles ? 'on' : ''}`} onClick={() => setShowFiles((v) => !v)} aria-pressed={showFiles} title="The notebook's files (its working folder)"><FolderTree size={14} /> Files</button>
          <button type="button" className={`btn btn-ghost btn-sm ${showData ? 'on' : ''}`} onClick={() => setShowData((s) => !s)} aria-expanded={showData} title="Datasets you can load"><Database size={14} /> Datasets</button>
          <button type="button" className={`btn btn-ghost btn-sm ${showFind ? 'on' : ''}`} onClick={() => setShowFind((s) => !s)} title="Find and replace (F)"><Search size={14} /> Find</button>
          <button type="button" className={`btn btn-ghost btn-sm ${panel === 'vars' ? 'on' : ''}`} onClick={() => setPanel((p) => (p === 'vars' ? null : 'vars'))} aria-pressed={panel === 'vars'} title="Variables in the kernel"><Variable size={14} /> Variables</button>
          <button type="button" className={`btn btn-ghost btn-sm ${panel === 'toc' ? 'on' : ''}`} onClick={() => setPanel((p) => (p === 'toc' ? null : 'toc'))} aria-pressed={panel === 'toc'} title="Table of contents"><ListTree size={14} /> Contents</button>
          <button type="button" className="icon-btn" onClick={() => setShowHelp(true)} title="Keyboard shortcuts (H)" aria-label="Keyboard shortcuts"><Keyboard size={15} /></button>
          <div className="snb-status">
          {ms != null && !busy && <span className="snb-lastrun muted small" title="How long the last run took">last run {fmtMs(ms)}</span>}
          <span className={`snb-kernel ${kernelState}`} title={kernelState === 'off' ? 'No kernel yet — one starts on your first run' : kernelState === 'busy' ? 'The kernel is running code' : 'The kernel is idle — your variables are in memory'}>
            <i /> Python 3 · {kernelState === 'off' ? 'no kernel' : kernelState}
          </span>
          <span className={`snb-mode ${mode}`} title={mode === 'edit' ? 'Edit mode — Esc for command mode' : 'Command mode — Enter to edit the selected cell'}>{mode === 'edit' ? '✎ Edit' : '⌘ Command'}</span>
          <EditorSettingsButton compact />
          <FocusButton on={focus} onToggle={() => setFocus((f) => !f)} />
          <button type="button" className="icon-btn" onClick={() => fileInput.current?.click()} title="Open a .ipynb notebook (as a new notebook)" aria-label="Open a .ipynb notebook"><FileUp size={15} /></button>
          <input ref={fileInput} type="file" accept=".ipynb,application/json" hidden onChange={(e) => { open(e.target.files?.[0]); e.target.value = '' }} />
          <button type="button" className="icon-btn" onClick={download} title="Download as .ipynb (opens in Jupyter, VS Code, Colab)" aria-label="Download as .ipynb"><Download size={15} /></button>
          </div>
        </div>
        {showFind && <FindBar cells={cells} onGo={findGo} onReplaceOne={replaceOne} onReplaceAll={replaceAll} onClose={() => { setShowFind(false); setMode('command'); focusNotebook() }} />}
        {showData && <Datasets onUse={useDataset} onClose={() => setShowData(false)} />}
        {error && <div className="form-error">{error} <button type="button" className="link-btn small" onClick={() => setError('')}>dismiss</button></div>}

        <div className={`snb-body ${panel ? 'with-side' : ''} ${showFiles ? 'with-files' : ''}`}>
          {showFiles && (
            <div className="snb-files">
              <FileExplorer lang="notebook" title="Files" files={[...dataFiles.map((d) => ({ name: d.path, content: '' })), ...nbFiles.files.map((f) => ({ name: f.path, content: f.content ?? '' }))]}
                folders={nbFiles.dirs} mainName={null} current={fileTab} readOnly={(p) => p === 'data' || p.startsWith('data/')}
                badges={Object.fromEntries(nbFiles.files.filter((f) => f.content == null).map((f) => [f.path, { label: f.big ? 'big' : 'bin', tone: 'muted', title: f.big ? 'Too large to show here — kept in the kernel’s folder' : 'A binary file in the kernel’s folder (not saved with the notebook)' }]))}
                importInto="a new cell" onOpen={openFile} onCreateFile={addFile} onCreateFolder={addDir} onRenameFile={renameFile} onRenameFolder={moveDir}
                onDeleteFile={removeFile} onDeleteFolder={removeDir} onImport={importInCell} onUpload={upload} onHide={() => setShowFiles(false)}
                note={<>{nbFiles.files.length}/{maxFiles('notebook')} files · saved with the notebook · the kernel gets them when a cell runs</>} />
            </div>
          )}
          <div className="snb-main">
          {fileTabs.length > 0 && (
            <FileTabs files={[{ name: `${(title || 'notebook').replace(/\//g, '-')}.ipynb` }, ...fileTabs.map((p) => ({ name: p }))]} mainName={`${(title || 'notebook').replace(/\//g, '-')}.ipynb`}
              active={fileTab || `${(title || 'notebook').replace(/\//g, '-')}.ipynb`} onSelect={(n) => setFileTab(fileTabs.includes(n) ? n : null)} onClose={closeFileTab} />
          )}
          {fileTab && (() => {
            const f = nbFiles.files.find((x) => x.path === fileTab)
            if (!f) return <p className="muted small">That file is gone.</p>
            return (
              <div className="snb-file-view">
                <div className="snb-file-head small muted">
                  <BookOpen size={13} /> <code>{f.path}</code> — saved with the notebook as you type; the kernel gets the new version when a cell runs
                  {/\.py$/.test(f.path) && <> (an edited module is imported fresh)</>}
                </div>
                {f.content == null || f.encoding === 'base64'
                  ? <p className="snb-file-bin muted">{f.big ? 'This file is too large to show here.' : 'This is a binary file — it can be read from your code but not edited here.'}{f.size ? ` (${Math.round(f.size / 1024)} KB)` : ''}</p>
                  : <CodeEditor key={f.path} value={f.content} onChange={(v) => fileContent(f.path, v)} lang={fileLang('notebook', f.path)} tabSize={4} minHeight={360}
                    label={`${f.path} — notebook file`} files={nbFiles.files.map((x) => ({ name: x.path, content: x.content ?? '' }))} fileName={f.path} />}
              </div>
            )
          })()}
          <div className="snb-cells" hidden={Boolean(fileTab)}>
            {cells.map((c, i) => {
              if (folded.has(c.id)) return null
              const isRunning = !!running?.includes(c.id) && waiting?.id !== c.id
              const inRange = i >= lo && i <= hi
              const level = c.type === 'markdown' ? headingLevel(c) : null
              const out = outputs[c.id]
              return (
                <div key={c.id} ref={(el) => { if (el) cellRefs.current[c.id] = el; else delete cellRefs.current[c.id] }}
                  className={`nb-cell snb-cell ${c.type === 'code' ? 'nb-code' : 'snb-md-cell'} ${inRange ? `selected ${mode}` : ''} ${i === sel ? 'cursor' : ''}`}
                  onMouseDown={(e) => {
                    if (e.shiftKey && mode === 'command') { e.preventDefault(); setSel(i); return }
                    selectOnly(i)
                    if (!e.target.closest('.cm-editor, textarea, button, input, a')) { setMode('command'); setTimeout(focusNotebook, 0) }
                  }}>
                  <div className="nb-cell-head">
                    {c.type === 'code'
                      ? <span className="nb-prompt">In [{isRunning ? '*' : counts[c.id] ?? ' '}]</span>
                      : level != null
                        ? <button type="button" className="snb-fold" onClick={() => toggleFold(i)} aria-expanded={!collapsed[c.id]} title={collapsed[c.id] ? 'Unfold this section (→)' : 'Fold this section (←)'}>
                          {collapsed[c.id] ? <ChevronRight size={14} /> : <ChevronDown size={14} />} Markdown
                        </button>
                        : <span className="nb-prompt snb-md-label">Markdown</span>}
                    {c.type === 'code' && out && !isRunning && out.ms != null && <span className="snb-time muted" title="How long this cell took">{fmtMs(out.ms)}</span>}
                    <span className="grow" />
                    <div className="snb-cell-actions">
                      {c.type === 'code' && (
                        <button type="button" className="btn btn-primary btn-xs" disabled={busy} onClick={() => runCells([c.id])} title="Run this cell · ⌘/Ctrl + Enter">
                          {isRunning ? <Loader2 size={13} className="spin" /> : <Play size={13} />} Run
                        </button>
                      )}
                      {c.type === 'code' && (
                        <button type="button" className="btn btn-ghost btn-xs" onClick={() => setViz((v) => ({ id: c.id, n: (v?.n || 0) + 1 }))}
                          title="Step through this cell line by line (the cells above run first)" aria-label={`Visualize cell ${i + 1}`}>
                          <Footprints size={13} /> Visualize
                        </button>
                      )}
                      {c.type === 'markdown' && c.source.trim() && !editing[c.id] && (
                        <button type="button" className="btn btn-ghost btn-xs" onClick={() => { selectOnly(i); setMode('edit') }}><Pencil size={13} /> Edit</button>
                      )}
                      <button type="button" className="icon-btn snb-mini" onClick={() => { selectOnly(i); moveRange(i, i, -1) }} disabled={i === 0} aria-label="Move cell up" title="Move up (⌘/Ctrl + Shift + ↑)"><ArrowUp size={13} /></button>
                      <button type="button" className="icon-btn snb-mini" onClick={() => { selectOnly(i); moveRange(i, i, 1) }} disabled={i === cells.length - 1} aria-label="Move cell down" title="Move down (⌘/Ctrl + Shift + ↓)"><ArrowDown size={13} /></button>
                      <button type="button" className="icon-btn snb-mini" onClick={() => removeRange(i, i)} disabled={cells.length === 1} aria-label="Delete cell" title="Delete (D, D) — Z brings it back"><Trash2 size={13} /></button>
                    </div>
                  </div>
                  {c.type === 'code' ? (
                    <>
                      <div className="pg-editor nb-editor">
                        <CodeEditor value={c.source} onChange={(v) => update(c.id, v)} lang="python" tabSize={4} onRun={() => runAnd(i, i, 'stay')}
                          keys={editorKeys(i)} onFocus={() => { selectOnly(i); setMode('edit') }} lineNumbers={lineNumbers}
                          minHeight={60} label={`Code cell ${i + 1}`} placeholder="# Python code — Shift+Enter to run · Tab completes · Shift+Tab shows help" check="syntax" statusBar={false}
                          lintContext={() => cellsRef.current.filter((o) => o.type === 'code' && o.id !== c.id).map((o) => o.source)} lintKey={defsKey}
                          complete={complete} signature={signature} files={nbFiles.files.filter((f) => f.content != null && f.encoding !== 'base64').map((f) => ({ name: f.path, content: f.content }))} fileName="__notebook__.py" />
                      </div>
                      {docTip?.cellId === c.id && (
                        <div className="snb-doc-tip" role="note">
                          <button type="button" className="icon-btn snb-doc-x" onClick={() => setDocTip(null)} aria-label="Close the help"><X size={13} /></button>
                          {docTip.error ? <span className="muted small">{docTip.error}</span> : (
                            <>
                              {docTip.info.signature
                                ? <SignatureText className="snb-doc-sig" code={docTip.info.signature} />
                                : <code className="snb-doc-sig">{docTip.info.name}</code>}
                              <span className="muted small snb-doc-type">{docTip.info.type}{docTip.info.file ? ` · ${docTip.info.file}` : ''}</span>
                              {docTip.info.value && <pre className="snb-doc-val">{docTip.info.value}</pre>}
                              {docTip.info.doc && <DocText className="snb-doc-text" text={docTip.info.doc} />}
                            </>
                          )}
                        </div>
                      )}
                      {hidden[c.id]
                        ? (out && <button type="button" className="snb-hidden-out" onClick={() => setHidden((h) => ({ ...h, [c.id]: false }))}>Output hidden — press O or click to show</button>)
                        : <NotebookOutput out={out} running={isRunning} />}
                      {viz?.id === c.id && (
                        <Suspense fallback={<div className="viz-loading muted"><Loader2 size={16} className="spin" /> Loading…</div>}>
                          <Visualizer key={viz.n} code={plainCell(c.source)} sampleData
                            setup={setupFrom(cells.slice(0, i).filter((o) => o.type === 'code').map((o) => o.source))}
                            files={nbFiles.files.filter((f) => f.content != null && f.encoding !== 'base64' && f.path.endsWith('.py')).map((f) => ({ name: f.path, content: f.content }))}
                            mainName={`cell ${i + 1}`} onClose={() => setViz(null)} />
                        </Suspense>
                      )}
                      {waiting?.id === c.id && (
                        <InputPrompt key={waiting.seq} prompt={waiting.prompt} password={waiting.password}
                          onSubmit={(v) => answerInput(v)} onCancel={() => answerInput('', true)} />
                      )}
                    </>
                  ) : (
                    <MarkdownCell cell={c} editing={!!editing[c.id]} setEditing={(v) => setEditing((e) => ({ ...e, [c.id]: v }))} onChange={(v) => update(c.id, v)}
                      onKeys={editorKeys(i)} onFocus={() => { selectOnly(i); setMode('edit') }} />
                  )}
                  {collapsed[c.id] && under[c.id] > 0 && (
                    <button type="button" className="snb-folded" onClick={() => toggleFold(i, false)}>{under[c.id]} cell{under[c.id] > 1 ? 's' : ''} folded — click to show</button>
                  )}
                  <div className="snb-add" aria-label="Add a cell below">
                    <button type="button" onClick={() => insert(i + 1, 'code', '', { edit: true })}><Plus size={12} /> Code</button>
                    <button type="button" onClick={() => insert(i + 1, 'markdown', '', { edit: true })}><Type size={12} /> Text</button>
                  </div>
                </div>
              )
            })}
          </div>
          </div>
          {panel && (
            <aside className="snb-side" aria-label={panel === 'vars' ? 'Variables' : 'Contents'}>
              <div className="snb-side-head">
                <strong>{panel === 'vars' ? <><Variable size={15} /> Variables</> : <><ListTree size={15} /> Contents</>}</strong>
                <span className="grow" />
                <button type="button" className="icon-btn" onClick={() => setPanel(null)} aria-label="Close the side panel"><X size={14} /></button>
              </div>
              {panel === 'vars'
                ? <VarsPanel nbKey={nbKey} vars={vars} kernel={kernelId} busy={busy} />
                : <TocPanel cells={cells} current={sel} onGo={goTo} />}
            </aside>
          )}
        </div>
        {toast && <div className="snb-toast" role="status">{toast}</div>}
      </section>
      </FocusFrame>
      {showHelp && <ShortcutsHelp onClose={() => { focusNotebook(); setShowHelp(false) }} />}
    </div>
  )
}

function RunMenu({ disabled, onAbove, onBelow, onRestartAll, atTop }) {
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const close = (e) => { if (!box.current?.contains(e.target)) setOpen(false) }
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) } }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc, true)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc, true) }
  }, [open])
  const pick = (fn) => () => { setOpen(false); fn() }
  return (
    <div className="snb-run-more" ref={box}>
      <button type="button" className="btn btn-primary btn-sm" disabled={disabled} onClick={() => setOpen((o) => !o)} aria-label="More ways to run" aria-expanded={open}><ChevronDown size={14} /></button>
      {open && (
        <div className="snb-doc-menu card" role="menu">
          <button type="button" role="menuitem" disabled={atTop} onClick={pick(onAbove)}>Run all above the selected cell</button>
          <button type="button" role="menuitem" onClick={pick(onBelow)}>Run the selected cell and all below</button>
          <button type="button" role="menuitem" onClick={pick(onRestartAll)}>Restart kernel &amp; run all</button>
        </div>
      )}
    </div>
  )
}
