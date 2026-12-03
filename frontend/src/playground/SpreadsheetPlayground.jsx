// Playground → Spreadsheet: a small Excel/Google Sheets-style grid on top of the course's formula engine
// (src/lib/formula.js). Formulas live in cells and dynamic arrays (FILTER, SORT, UNIQUE, SEQUENCE…) spill into the
// cells around them. Excel-style editing — fill handle, copy/paste that adjusts references, insert/delete rows and
// columns, sort, AutoSum, formats, resizable columns — uses ./sheetOps.js. The sheet is saved in this browser.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlignCenter, AlignLeft, AlignRight, Bold, Columns3, Download, Eye, EyeOff, FileUp, Italic, Plus, Redo2, Rows3, Sigma,
  Table2, Trash2, Undo2,
} from 'lucide-react'
import { DateNum, FUNCTIONS, GridSheet, XErr, colName, display, formatText } from '../lib/formula'
import { SHEET_DOCS, unknownFunction } from './sheetDocs'
import { SHEET_EXAMPLES } from './sheet-examples'
import { adjustDelete, adjustInsert, fillValue, refsIn, shiftFormula } from './sheetOps'
import { HandoffBanner, useHandoff } from './HandoffBanner'
import { FocusButton, FocusFrame, useFocusShortcut } from './FocusView'
import { alertDialog, confirmDialog } from '../components/Dialog'

const STORE = 'skillforge.playground.sheet'
const MIN_ROWS = 30
const MIN_COLS = 12
const MAX_ROWS = 300
const MAX_COLS = 52
const HISTORY = 100
const COL_W = 120
const ROW_HEAD_W = 46
const REF_COLORS = ['#4d7cfe', '#e5484d', '#30a46c', '#f76b15', '#8e4ec6', '#0090ff']

const NUMBER_FORMATS = [
  ['', 'General'], ['0', 'Whole number (0)'], ['0.00', 'Number (0.00)'], ['#,##0', 'Thousands (1,234)'], ['#,##0.00', 'Thousands (1,234.56)'],
  ['0%', 'Percent (12%)'], ['0.00%', 'Percent (12.34%)'], ['₹#,##0.00', 'Rupees (₹1,234.56)'], ['$#,##0.00', 'Dollars ($1,234.56)'],
  ['€#,##0.00', 'Euros (€1,234.56)'], ['yyyy-mm-dd', 'Date (2025-03-31)'], ['dd mmm yyyy', 'Date (31 Mar 2025)'], ['ddd d mmm', 'Date (Mon 31 Mar)'],
]

// one-line syntax hints for the functions people reach for most
// signatures and descriptions of all 105 functions (playground/sheetDocs.js)
const SIGNATURES = Object.fromEntries(Object.entries(SHEET_DOCS).map(([name, [sig]]) => [name, sig]))
const KNOWN_FUNCTIONS = new Set(FUNCTIONS)

// ------------------------------------------------------------------------------------------- document
// doc = { cells: string[][], fmts: (null | {b, i, al, nf})[][], widths: number[] } — one undo step = one doc
const grid = (rows, cols, fill) => Array.from({ length: rows }, () => Array(cols).fill(fill))
function sized(doc, rows, cols) {
  const nr = Math.min(MAX_ROWS, Math.max(rows, MIN_ROWS)), nc = Math.min(MAX_COLS, Math.max(cols, MIN_COLS))
  return {
    cells: Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => String(doc.cells?.[i]?.[j] ?? ''))),
    fmts: Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => doc.fmts?.[i]?.[j] ?? null)),
    widths: Array.from({ length: nc }, (_, j) => doc.widths?.[j] ?? COL_W),
  }
}
const docFromRows = (rows) => sized({ cells: rows }, rows.length + 10, Math.max(0, ...rows.map((r) => r.length + 2)))
function loadSaved() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || 'null')
    if (Array.isArray(s?.cells) && s.cells.length) return sized(s, s.cells.length, s.cells[0].length)
  } catch { /* fall through */ }
  return docFromRows(SHEET_EXAMPLES[0].rows)
}
const mapFormulas = (cells, f) => cells.map((row) => row.map((v) => (v.trimStart().startsWith('=') ? f(v) : v)))

const addr = (r, c) => `${colName(c)}${r + 1}`
const norm = (a, b) => ({ r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c), r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c) })
const isNumber = (v) => typeof v === 'number' || v instanceof DateNum
const mod = (n, m) => ((n % m) + m) % m

// CSV: values out, raw text in (also used for pasting from other apps: tab-separated)
const csvCell = (s) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
function parseDelimited(text) {
  const delim = text.includes('\t') ? '\t' : ','
  const rows = []
  let row = [], cur = '', q = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++ } else if (ch === '"') q = false; else cur += ch
    } else if (ch === '"' && cur === '') q = true
    else if (ch === delim) { row.push(cur); cur = '' }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = '' }
    else cur += ch
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row) }
  return rows
}

// the function name the caret is typing, the innermost function the caret is inside and which of its arguments
// the caret is on (0-based — for the hint's highlight)
function formulaContext(draft) {
  if (!draft.startsWith('=')) return { word: '', inside: '', arg: 0 }
  let inStr = false
  const stack = []                                    // { name, arg }
  let braces = 0                                      // {1, 2, 3} array constants: their commas aren't arguments
  let word = ''
  for (let i = 1; i < draft.length; i++) {
    const ch = draft[i]
    if (ch === '"') { inStr = !inStr; word = ''; continue }
    if (inStr) continue
    if (/[A-Za-z0-9._]/.test(ch)) { word += ch; continue }
    if (ch === '(') stack.push({ name: word.toUpperCase(), arg: 0 })
    else if (ch === ')') stack.pop()
    else if (ch === '{') braces++
    else if (ch === '}') braces = Math.max(0, braces - 1)
    else if (ch === ',' && !braces && stack.length) stack[stack.length - 1].arg++
    word = ''
  }
  const top = stack[stack.length - 1]
  return { word: inStr || /^\d/.test(word) ? '' : word, inside: top?.name || '', arg: top?.arg || 0 }
}

// 'IF(test, value_if_true, [value_if_false])' → its name, arguments and note; the argument the caret is on gets
// highlighted (like the code editors' parameter hints) and one past the last says there are too many
function sigParts(sig) {
  const open = sig.indexOf('(')
  let depth = 0
  let close = -1
  for (let i = open; i < sig.length; i++) {
    if ('(['.includes(sig[i])) depth++
    else if (')]'.includes(sig[i]) && --depth === 0) { close = i; break }
  }
  if (open < 0 || close < 0) return null
  const args = []
  let cur = ''
  depth = 0
  for (const ch of sig.slice(open + 1, close)) {
    if ('([{'.includes(ch)) depth++
    else if (')]}'.includes(ch)) depth--
    if (ch === ',' && depth === 0) { args.push(cur.trim()); cur = '' } else cur += ch
  }
  if (cur.trim()) args.push(cur.trim())
  return { name: sig.slice(0, open), args, note: sig.slice(close + 1) }
}
function FormulaHint({ sig, arg, current }) {
  const parts = sigParts(sig)
  if (!parts) return <code>{sig}</code>
  const repeats = parts.args.some((a) => a.includes('…'))
  const last = parts.args.length - 1
  // past the end of a repeating list (SUM(a, b, …)): the … stays highlighted
  const on = !current ? -1 : arg <= last ? arg : repeats ? parts.args.findLastIndex((a) => a.includes('…')) : -1
  const tooMany = current && !repeats && arg > Math.max(last, 0)
  const desc = SHEET_DOCS[parts.name]?.[1]
  return (
    <>
      <code>
        {parts.name}(
        {parts.args.map((a, i) => (
          <span key={i}>{i > 0 && ', '}<span className={i === on ? 'ss-arg-on' : undefined}>{a}</span></span>
        ))}
        ){parts.note}
      </code>
      {desc && <div className="ss-sig-desc">{desc}</div>}
      {tooMany && <div className="ss-sig-err" role="alert">Too many arguments — {parts.name} takes {last < 0 ? 'no arguments' : last + 1 === 1 ? '1 argument' : `at most ${last + 1} arguments`}.</div>}
    </>
  )
}

let measureCtx = null
function textWidth(text, bold) {
  measureCtx ||= document.createElement('canvas').getContext('2d')
  measureCtx.font = `${bold ? 700 : 400} 13px Inter, system-ui, sans-serif`
  return measureCtx.measureText(text).width
}

export default function SpreadsheetPlayground({ onShareData }) {
  const { handoff, backup, close: closeHandoff } = useHandoff('spreadsheet', loadSaved())
  const [doc, setDoc] = useState(() => {
    const p = handoff?.payload
    if (p?.doc) return sized(p.doc, p.doc.cells?.length || 0, p.doc.cells?.[0]?.length || 0)
    if (p?.rows) return docFromRows(p.rows)
    return loadSaved()
  })
  const [sel, setSel] = useState({ r: 0, c: 0 })
  const [anchor, setAnchor] = useState(null)               // other corner of a range selection
  const [editing, setEditing] = useState(null)             // null | { where: 'cell' | 'bar', mode: 'enter' | 'edit' }
  const [draft, setDraft] = useState('')
  const [showFormulas, setShowFormulas] = useState(false)
  const [showFns, setShowFns] = useState(false)
  const [focus, setFocus] = useState(false)
  const rootRef = useRef(null)
  useFocusShortcut(rootRef, focus, () => setFocus((f) => !f))
  const [menu, setMenu] = useState(null)                   // right-click menu {x, y} in viewport pixels
  const [fill, setFill] = useState(null)                   // fill-handle drag target {axis, lo, hi}
  const [copied, setCopied] = useState(null)               // dashed outline after copy / cut
  const [, bump] = useState(0)
  const past = useRef([])
  const future = useRef([])
  const clip = useRef(null)                                // last copy from this sheet: {text, r1, c1, cells, fmts, values, cut}
  const gridRef = useRef(null)
  const cellInput = useRef(null)
  const barInput = useRef(null)
  const fileInput = useRef(null)
  const dragging = useRef(null)                            // 'select' | 'fill'
  const menuRef = useRef(null)
  const editingRef = useRef(false)                         // guards against committing twice (click + blur)

  const { cells, fmts, widths } = doc
  useEffect(() => { try { localStorage.setItem(STORE, JSON.stringify(doc)) } catch { /* not remembered */ } }, [doc])
  useEffect(() => { onShareData?.(() => ({ doc })) })
  const sheet = useMemo(() => new GridSheet(cells).computeAll(), [cells])
  const nRows = cells.length
  const nCols = cells[0]?.length || MIN_COLS
  const range = norm(sel, anchor || sel)
  const multi = range.r1 !== range.r2 || range.c1 !== range.c2
  const inRange = (r, c) => r >= range.r1 && r <= range.r2 && c >= range.c1 && c <= range.c2
  const raw = cells[sel.r]?.[sel.c] ?? ''
  const fmtAt = (r, c) => fmts[r]?.[c] || null

  // ---- edits with undo
  const commitDoc = (next, { keepCopied = false } = {}) => {
    past.current.push(doc)
    if (past.current.length > HISTORY) past.current.shift()
    future.current = []
    setDoc(next)
    if (!keepCopied) setCopied(null)                      // like Excel: changing the sheet ends the copy outline
  }
  const undo = () => { if (!past.current.length) return; future.current.push(doc); setDoc(past.current.pop()); setCopied(null); bump((x) => x + 1) }
  const redo = () => { if (!future.current.length) return; past.current.push(doc); setDoc(future.current.pop()); bump((x) => x + 1) }
  const clone = () => ({ cells: cells.map((r) => [...r]), fmts: fmts.map((r) => [...r]), widths: [...widths] })
  const writeBlock = (r0, c0, block, fmtBlock = null, base = doc, opts = {}) => {
    const next = sized(base, Math.max(nRows, r0 + block.length + 5), Math.max(nCols, c0 + Math.max(...block.map((b) => b.length)) + 1))
    block.forEach((row, i) => row.forEach((v, j) => {
      if (r0 + i >= next.cells.length || c0 + j >= next.widths.length) return
      next.cells[r0 + i][c0 + j] = v
      if (fmtBlock) next.fmts[r0 + i][c0 + j] = fmtBlock[i]?.[j] ?? null
    }))
    commitDoc(next, opts)
    return next
  }

  // ---- selection
  const focusGrid = () => gridRef.current?.focus({ preventScroll: true })
  const select = (r, c, extend = false) => {
    r = Math.max(0, Math.min(nRows - 1, r)); c = Math.max(0, Math.min(nCols - 1, c))
    if (extend) { setAnchor((a) => a || sel); setSel({ r, c }) } else { setAnchor(null); setSel({ r, c }) }
  }
  const move = (dr, dc, extend = false) => select(sel.r + dr, sel.c + dc, extend)
  const filled = (r, c) => display(sheet.cell(r, c)) !== ''
  const jump = (dr, dc, extend) => {                       // Ctrl+arrow: to the edge of the data
    let r = sel.r, c = sel.c
    const inside = (rr, cc) => rr >= 0 && cc >= 0 && rr < nRows && cc < nCols
    if (filled(r, c) && inside(r + dr, c + dc) && filled(r + dr, c + dc)) {
      while (inside(r + dr, c + dc) && filled(r + dr, c + dc)) { r += dr; c += dc }
    } else {
      r += dr; c += dc
      while (inside(r, c) && !filled(r, c)) { r += dr; c += dc }
      if (!inside(r, c)) { r -= dr; c -= dc }
    }
    select(r, c, extend)
  }
  useEffect(() => {
    gridRef.current?.querySelector(`[data-cell="${sel.r},${sel.c}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [sel])

  // ---- editing
  const startEdit = (where, mode, text) => {
    editingRef.current = true
    setEditing({ where, mode })
    setDraft(text)
    setShowFns(false)
    setMenu(null)
    setCopied(null)
    if (where === 'cell') setTimeout(() => { const el = cellInput.current; if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length) } }, 0)
  }
  const commit = (dr = 0, dc = 0) => {
    if (!editing || !editingRef.current) return
    editingRef.current = false
    if (draft !== raw) writeBlock(sel.r, sel.c, [[draft]])
    setEditing(null)
    if (dr || dc) move(dr, dc)
    setAnchor(null)
    setTimeout(focusGrid, 0)
  }
  const cancel = () => { editingRef.current = false; setEditing(null); setTimeout(focusGrid, 0) }
  const pointing = editing && draft.startsWith('=') && /[=(,+\-*/^&<>:;]\s*$/.test(draft)
  const insertText = (text) => {
    setDraft((d) => d + text)
    setTimeout(() => { const el = editing?.where === 'bar' ? barInput.current : cellInput.current; el?.focus(); el?.setSelectionRange(el.value.length, el.value.length) }, 0)
  }

  const ctx = editing ? formulaContext(draft) : { word: '', inside: '', arg: 0 }
  const suggestions = ctx.word.length >= 1 ? FUNCTIONS.filter((f) => f.startsWith(ctx.word.toUpperCase()) && f !== ctx.word.toUpperCase()).slice(0, 6) : []
  const acceptSuggestion = (name) => { setDraft((d) => d.slice(0, d.length - ctx.word.length) + name + '('); insertText('') }
  const typed = ctx.word.toUpperCase()
  const hintFor = SIGNATURES[typed] ? typed : suggestions[0] && ctx.word ? suggestions[0] : ctx.inside
  const hint = SIGNATURES[hintFor] || (ctx.inside && KNOWN_FUNCTIONS.has(ctx.inside) ? `${ctx.inside}(…)` : '')
  // a misspelled function shows as you type, not only as #NAME? after Enter
  const unknownFn = editing ? unknownFunction(draft, KNOWN_FUNCTIONS) : null

  // coloured outlines on the cells the formula being typed refers to (like Excel)
  const refColor = useMemo(() => {
    const map = new Map()
    if (!editing || !draft.startsWith('=')) return map
    refsIn(draft, nRows - 1).forEach((g, k) => {
      let budget = 3000
      for (let r = g.r1; r <= Math.min(g.r2, nRows - 1); r++) {
        for (let c = g.c1; c <= Math.min(g.c2, nCols - 1); c++) {
          if (budget-- <= 0) return
          if (!map.has(`${r},${c}`)) map.set(`${r},${c}`, { color: REF_COLORS[k % REF_COLORS.length], top: r === g.r1, bottom: r === g.r2, left: c === g.c1, right: c === g.c2 })
        }
      }
    })
    return map
  }, [editing, draft, nRows, nCols])

  const editorKeys = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); commit(e.shiftKey ? -1 : 1, 0) }
    else if (e.key === 'Tab') {
      e.preventDefault()
      if (suggestions.length) acceptSuggestion(suggestions[0]); else commit(0, e.shiftKey ? -1 : 1)
    } else if (e.key === 'Escape') { e.preventDefault(); cancel() }
    else if (editing?.mode === 'enter' && editing.where === 'cell' && !draft.startsWith('=') && e.key.startsWith('Arrow')) {
      e.preventDefault()
      commit(e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0, e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0)
    }
  }

  // ---- fill (handle drag, double-click, Ctrl+D / Ctrl+R)
  const applyFill = (target) => {
    const { r1, c1, r2, c2 } = range
    const next = sized(doc, Math.max(nRows, target.axis === 'v' ? target.hi + 1 : 0), Math.max(nCols, target.axis === 'h' ? target.hi + 1 : 0))
    if (target.axis === 'v') {
      for (let c = c1; c <= c2; c++) {
        const sources = []
        for (let r = r1; r <= r2; r++) sources.push(cells[r][c])
        for (let r = target.lo; r <= target.hi; r++) {
          const t = r - r1
          next.cells[r][c] = fillValue(sources, t, 'down')
          next.fmts[r][c] = fmts[r1 + mod(t, sources.length)][c]
        }
      }
    } else {
      for (let r = r1; r <= r2; r++) {
        const sources = cells[r].slice(c1, c2 + 1)
        for (let c = target.lo; c <= target.hi; c++) {
          const t = c - c1
          next.cells[r][c] = fillValue(sources, t, 'right')
          next.fmts[r][c] = fmts[r][c1 + mod(t, sources.length)]
        }
      }
    }
    commitDoc(next)
    const all = target.axis === 'v'
      ? { r1: Math.min(r1, target.lo), r2: Math.max(r2, target.hi), c1, c2 }
      : { r1, r2, c1: Math.min(c1, target.lo), c2: Math.max(c2, target.hi) }
    setSel({ r: all.r1, c: all.c1 }); setAnchor({ r: all.r2, c: all.c2 })
  }
  const fillTargetFor = (r, c) => {
    const { r1, c1, r2, c2 } = range
    const dv = r > r2 ? r - r2 : r < r1 ? r1 - r : 0
    const dh = c > c2 ? c - c2 : c < c1 ? c1 - c : 0
    if (!dv && !dh) return null
    if (dv >= dh) return r > r2 ? { axis: 'v', lo: r2 + 1, hi: r } : { axis: 'v', lo: r, hi: r1 - 1 }
    return c > c2 ? { axis: 'h', lo: c2 + 1, hi: c } : { axis: 'h', lo: c, hi: c1 - 1 }
  }
  const autoFillDown = () => {                             // double-click the handle: fill down as far as the data next to it
    const { c1, r2, c2 } = range
    let end = r2
    for (const col of [c1 - 1, c2 + 1]) {
      if (col < 0 || col >= nCols || !filled(r2, col)) continue
      let r = r2
      while (r + 1 < nRows && filled(r + 1, col)) r++
      end = Math.max(end, r)
    }
    if (end > r2) applyFill({ axis: 'v', lo: r2 + 1, hi: end })
  }
  const fillDownOrRight = (down) => {                      // Ctrl+D / Ctrl+R: copy the first row/column of the selection
    const { r1, c1, r2, c2 } = range
    const next = clone()
    if (down) {
      const src = r1 === r2 ? r1 - 1 : r1
      if (src < 0) return
      for (let c = c1; c <= c2; c++) for (let r = src + 1; r <= r2; r++) { next.cells[r][c] = shiftFormula(cells[src][c], r - src, 0); next.fmts[r][c] = fmts[src][c] }
    } else {
      const src = c1 === c2 ? c1 - 1 : c1
      if (src < 0) return
      for (let r = r1; r <= r2; r++) for (let c = src + 1; c <= c2; c++) { next.cells[r][c] = shiftFormula(cells[r][src], 0, c - src); next.fmts[r][c] = fmts[r][src] }
    }
    commitDoc(next)
  }

  // ---- clipboard (copies inside this sheet keep formulas and formats and move references, like Excel)
  const blockOf = (src) => src.slice(range.r1, range.r2 + 1).map((row) => row.slice(range.c1, range.c2 + 1))
  const remember = (cut) => {
    const text = blockOf(cells).map((row) => row.join('\t')).join('\n')
    const values = []
    for (let r = range.r1; r <= range.r2; r++) { const row = []; for (let c = range.c1; c <= range.c2; c++) row.push(display(sheet.cell(r, c))); values.push(row) }
    clip.current = { text, r1: range.r1, c1: range.c1, cells: blockOf(cells), fmts: blockOf(fmts), values, cut }
    setCopied({ ...range, cut })
    return text
  }
  const clearRange = (what = 'contents') => {
    const next = clone()
    for (let r = range.r1; r <= range.r2; r++) for (let c = range.c1; c <= range.c2; c++) {
      if (what !== 'formats') next.cells[r][c] = ''
      if (what !== 'contents') next.fmts[r][c] = null
    }
    commitDoc(next)
  }
  const pasteText = (text, { valuesOnly = false } = {}) => {
    const r0 = range.r1, c0 = range.c1
    const mine = clip.current && clip.current.text === text ? clip.current : null
    let block, fmtBlock = null
    if (mine && valuesOnly) block = mine.values
    else if (mine) {
      block = mine.cut ? mine.cells : mine.cells.map((row) => row.map((v) => shiftFormula(v, r0 - mine.r1, c0 - mine.c1)))
      fmtBlock = mine.fmts
    } else block = parseDelimited(text.replace(/\n$/, ''))
    let base = doc
    if (mine?.cut && !valuesOnly) {                        // a cut moves the cells: clear where they came from
      base = clone()
      mine.cells.forEach((row, i) => row.forEach((_, j) => { base.cells[mine.r1 + i][mine.c1 + j] = ''; base.fmts[mine.r1 + i][mine.c1 + j] = null }))
      clip.current = { ...mine, cut: false, text: '' }
      setCopied(null)
    }
    const next = writeBlock(r0, c0, block, fmtBlock, base, { keepCopied: !!mine && !mine.cut })   // paste again from the same copy
    if (block.length > 1 || block[0].length > 1) {
      setSel({ r: r0, c: c0 }); setAnchor({ r: Math.min(next.cells.length - 1, r0 + block.length - 1), c: Math.min(next.widths.length - 1, c0 + block[0].length - 1) })
    }
  }
  const onCopy = (e) => { if (editing) return; e.preventDefault(); e.clipboardData.setData('text/plain', remember(false)) }
  const onCut = (e) => { if (editing) return; e.preventDefault(); e.clipboardData.setData('text/plain', remember(true)) }
  const onPaste = (e) => {
    if (editing) return
    e.preventDefault()
    const text = e.clipboardData.getData('text/plain')
    if (text) pasteText(text)
  }
  const menuCopy = (cut) => { const text = remember(cut); navigator.clipboard?.writeText(text).catch(() => {}) }
  const menuPaste = async (valuesOnly = false) => {
    let text = null
    try { text = await navigator.clipboard.readText() } catch { /* not allowed: fall back to this sheet's own copy */ }
    if (!text && clip.current?.text) text = clip.current.text
    if (text) pasteText(text, { valuesOnly })
  }

  // ---- rows & columns (formulas everywhere are updated, like Excel)
  const insertRows = (at, count) => {
    if (nRows + count > MAX_ROWS) return
    const next = clone()
    next.cells = mapFormulas(next.cells, (v) => adjustInsert(v, 'row', at, count))
    next.cells.splice(at, 0, ...grid(count, nCols, ''))
    next.fmts.splice(at, 0, ...grid(count, nCols, null))
    commitDoc(next)
  }
  const deleteRows = (at, count) => {
    const next = clone()
    next.cells.splice(at, count); next.fmts.splice(at, count)
    next.cells = mapFormulas(next.cells, (v) => adjustDelete(v, 'row', at, count))
    commitDoc(sized(next, next.cells.length, nCols))
    setAnchor(null); setSel({ r: Math.min(at, Math.max(next.cells.length, MIN_ROWS) - 1), c: sel.c })
  }
  const insertCols = (at, count) => {
    if (nCols + count > MAX_COLS) return
    const next = clone()
    next.cells = mapFormulas(next.cells, (v) => adjustInsert(v, 'col', at, count)).map((row) => { const r = [...row]; r.splice(at, 0, ...Array(count).fill('')); return r })
    next.fmts = next.fmts.map((row) => { const r = [...row]; r.splice(at, 0, ...Array(count).fill(null)); return r })
    next.widths.splice(at, 0, ...Array(count).fill(COL_W))
    commitDoc(next)
  }
  const deleteCols = (at, count) => {
    const next = clone()
    next.cells = next.cells.map((row) => { const r = [...row]; r.splice(at, count); return r })
    next.fmts = next.fmts.map((row) => { const r = [...row]; r.splice(at, count); return r })
    next.widths.splice(at, count)
    next.cells = mapFormulas(next.cells, (v) => adjustDelete(v, 'col', at, count))
    commitDoc(sized(next, nRows, next.widths.length))
    setAnchor(null); setSel({ r: sel.r, c: Math.min(at, Math.max(next.widths.length, MIN_COLS) - 1) })
  }

  // ---- sort the selected rows by the active cell's column
  const rank = (v) => (v == null || v === '' ? 3 : isNumber(v) ? 0 : typeof v === 'string' ? 1 : 2)
  const headerRow = (() => {                               // keep the first row in place when it looks like a header
    if (range.r2 - range.r1 < 2) return false
    let allText = true, anyBold = false
    for (let c = range.c1; c <= range.c2; c++) {
      const v = sheet.cell(range.r1, c)
      if (typeof v !== 'string' || !v) allText = false
      if (fmtAt(range.r1, c)?.b) anyBold = true
    }
    if (!allText) return false
    if (anyBold) return true
    for (let r = range.r1 + 1; r <= range.r2; r++) if (isNumber(sheet.cell(r, sel.c))) return true
    return false
  })()
  const sortRange = (dir) => {
    const start = range.r1 + (headerRow ? 1 : 0)
    const rows = []
    for (let r = start; r <= range.r2; r++) rows.push({ r, key: sheet.cell(r, sel.c) })
    rows.sort((a, b) => {
      const ra = rank(a.key), rb = rank(b.key)
      if (ra !== rb || ra === 3) return ra - rb || a.r - b.r              // numbers, then text, then TRUE/FALSE; blanks last
      const x = ra === 0 ? Number(a.key) : String(a.key).toLowerCase(), y = rb === 0 ? Number(b.key) : String(b.key).toLowerCase()
      return (x < y ? -1 : x > y ? 1 : 0) * dir || a.r - b.r
    })
    const next = clone()
    rows.forEach(({ r }, i) => {
      for (let c = range.c1; c <= range.c2; c++) {
        next.cells[start + i][c] = shiftFormula(cells[r][c], start + i - r, 0)
        next.fmts[start + i][c] = fmts[r][c]
      }
    })
    commitDoc(next)
  }

  // ---- AutoSum
  const autoSum = () => {
    const { r1, c1, r2, c2 } = range
    if (multi) {                                           // a total under each selected column
      const next = sized(doc, Math.max(nRows, r2 + 2), nCols)
      for (let c = c1; c <= c2; c++) if (!next.cells[r2 + 1][c]) next.cells[r2 + 1][c] = `=SUM(${addr(r1, c)}:${addr(r2, c)})`
      commitDoc(next)
      return
    }
    const num = (r, c) => isNumber(sheet.cell(r, c))
    if (sel.r > 0 && num(sel.r - 1, sel.c)) {
      let k = sel.r - 1
      while (k - 1 >= 0 && num(k - 1, sel.c)) k--
      startEdit('cell', 'edit', `=SUM(${addr(k, sel.c)}:${addr(sel.r - 1, sel.c)})`)
      return
    }
    if (sel.c > 0 && num(sel.r, sel.c - 1)) {
      let j = sel.c - 1
      while (j - 1 >= 0 && num(sel.r, j - 1)) j--
      startEdit('cell', 'edit', `=SUM(${addr(sel.r, j)}:${addr(sel.r, sel.c - 1)})`)
      return
    }
    startEdit('cell', 'edit', '=SUM(')
  }

  // ---- formats
  const setFormat = (patch) => {
    const next = clone()
    for (let r = range.r1; r <= range.r2; r++) for (let c = range.c1; c <= range.c2; c++) {
      const f = { ...(next.fmts[r][c] || {}), ...patch }
      Object.keys(f).forEach((key) => { if (f[key] === '' || f[key] === false || f[key] == null) delete f[key] })
      next.fmts[r][c] = Object.keys(f).length ? f : null
    }
    commitDoc(next)
  }
  const activeFmt = fmtAt(sel.r, sel.c) || {}

  // ---- grid keyboard
  const gridKeys = (e) => {
    const cmd = e.metaKey || e.ctrlKey
    if (editing) {                                         // keys typed before the cell editor took focus
      if (e.target !== gridRef.current) return
      if (['Enter', 'Tab', 'Escape'].includes(e.key)) editorKeys(e)
      else if (e.key.length === 1 && !cmd && !e.altKey) { e.preventDefault(); setDraft((d) => d + e.key) }
      return
    }
    const key = e.key.toLowerCase()
    if (cmd && key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return }
    if (cmd && key === 'y') { e.preventDefault(); redo(); return }
    if (cmd && e.key === '`') { e.preventDefault(); setShowFormulas((s) => !s); return }
    if (cmd && key === 'a') { e.preventDefault(); setAnchor({ r: 0, c: 0 }); setSel({ r: nRows - 1, c: nCols - 1 }); return }
    if (cmd && key === 'b') { e.preventDefault(); setFormat({ b: !activeFmt.b }); return }
    if (cmd && key === 'i') { e.preventDefault(); setFormat({ i: !activeFmt.i }); return }
    if (cmd && key === 'd') { e.preventDefault(); fillDownOrRight(true); return }
    if (cmd && key === 'r') { e.preventDefault(); fillDownOrRight(false); return }
    if (cmd && e.key === 'Home') { e.preventDefault(); select(0, 0); return }
    if (cmd && e.key === 'End') {
      e.preventDefault()
      let lr = 0, lc = 0
      for (let r = 0; r < nRows; r++) for (let c = 0; c < nCols; c++) if (cells[r][c]) { lr = Math.max(lr, r); lc = Math.max(lc, c) }
      select(lr, lc); return
    }
    if (e.altKey && (e.code === 'Equal' || e.key === '=')) { e.preventDefault(); autoSum(); return }
    const arrows = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }
    if (arrows[e.key]) { e.preventDefault(); if (cmd) jump(...arrows[e.key], e.shiftKey); else move(...arrows[e.key], e.shiftKey); return }
    if (cmd) return                                        // let copy / paste / cut events through
    if (e.key === 'Tab') { e.preventDefault(); move(0, e.shiftKey ? -1 : 1); return }
    if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); startEdit('cell', 'edit', raw); return }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); clearRange(); return }
    if (e.key === 'Escape') { setCopied(null); setAnchor(null); setMenu(null); return }
    if (e.key.length === 1 && !e.altKey) { e.preventDefault(); setAnchor(null); startEdit('cell', 'enter', e.key) }
  }

  // ---- mouse: selection, fill handle, column resize, context menu
  const onCellDown = (r, c, e) => {
    if (e.button === 2) return                             // right-click: the context menu handles it
    setMenu(null)
    if (pointing) {                                        // clicking while typing a formula inserts a reference
      e.preventDefault()
      insertText(addr(r, c))
      return
    }
    if (editing) commit()
    if (e.shiftKey) { setAnchor((a) => a || sel); setSel({ r, c }) } else { setAnchor(null); setSel({ r, c }) }
    dragging.current = 'select'
    setTimeout(focusGrid, 0)
  }
  const onCellEnter = (r, c) => {
    if (dragging.current === 'select' && !editing) { setAnchor((a) => a || sel); setSel({ r, c }) }
    else if (dragging.current === 'fill') setFill(fillTargetFor(r, c))
  }
  const onHandleDown = (e) => { e.preventDefault(); e.stopPropagation(); dragging.current = 'fill'; setFill(null); focusGrid() }
  const latest = useRef({})
  latest.current = { fill, applyFill }
  useEffect(() => {
    const up = () => {
      if (dragging.current === 'fill') {
        const { fill: target, applyFill: apply } = latest.current
        if (target) apply(target)
        setFill(null)
      }
      dragging.current = null
    }
    window.addEventListener('mouseup', up)
    return () => window.removeEventListener('mouseup', up)
  }, [])
  const startResize = (c, e) => {
    e.preventDefault(); e.stopPropagation()
    const startX = e.clientX, startW = widths[c]
    past.current.push(doc); future.current = []
    const onMove = (ev) => {
      const w = Math.max(40, Math.min(600, Math.round(startW + ev.clientX - startX)))
      setDoc((d) => { const ws = [...d.widths]; ws[c] = w; return { ...d, widths: ws } })
    }
    const onUp = () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp) }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }
  const shown = (r, c) => {
    const v = sheet.cell(r, c)
    if (showFormulas && cells[r][c].trimStart().startsWith('=')) return cells[r][c]
    const nf = fmtAt(r, c)?.nf
    return nf && isNumber(v) ? formatText(v, nf) : display(v)
  }
  const autoFit = (c) => {
    let w = 48
    for (let r = 0; r < nRows; r++) { const text = shown(r, c); if (text) w = Math.max(w, textWidth(text, fmtAt(r, c)?.b) + 22) }
    const next = clone(); next.widths[c] = Math.min(480, Math.ceil(w)); commitDoc(next)
  }
  const openMenu = (e) => {
    e.preventDefault()
    if (editing) commit()
    setMenu({ x: e.clientX, y: e.clientY, placed: false })
    focusGrid()
  }
  // keep the whole menu on screen: open upward near the bottom of the window, leftward near the right edge
  useLayoutEffect(() => {
    if (!menu || menu.placed || !menuRef.current) return
    const { width, height } = menuRef.current.getBoundingClientRect()
    const pad = 8
    let x = menu.x, y = menu.y
    if (x + width > window.innerWidth - pad) x = Math.max(pad, menu.x - width)
    if (y + height > window.innerHeight - pad) y = menu.y - height >= pad ? menu.y - height : Math.max(pad, window.innerHeight - pad - height)
    setMenu({ x: Math.max(pad, x), y: Math.max(pad, y), placed: true })
  }, [menu])
  useEffect(() => {
    if (!menu) return undefined
    const close = (e) => { if (!e.target.closest?.('.ss-menu')) setMenu(null) }
    const closeNow = () => setMenu(null)
    const onWheel = (e) => { if (!e.target.closest?.('.ss-menu')) setMenu(null) }   // the user scrolling away (the grid's own
    window.addEventListener('mousedown', close)                                     // scroll-into-view must not close it)
    window.addEventListener('resize', closeNow)
    window.addEventListener('wheel', onWheel, { capture: true, passive: true })
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('resize', closeNow); window.removeEventListener('wheel', onWheel, { capture: true }) }
  }, [menu])

  // ---- toolbar actions
  const loadExample = async (ex) => {
    if (cells.some((row) => row.some((v) => v !== '')) && !await confirmDialog({ title: `Open “${ex.label}”?`, message: 'It replaces the current sheet. Undo (⌘/Ctrl + Z) brings your sheet back.', confirmLabel: 'Replace sheet' })) return
    editingRef.current = false
    commitDoc(docFromRows(ex.rows)); setSel({ r: 0, c: 0 }); setAnchor(null); setEditing(null); setCopied(null)
  }
  const exportCsv = () => {
    let lastR = 0, lastC = 0
    for (let r = 0; r < nRows; r++) for (let c = 0; c < nCols; c++) if (display(sheet.cell(r, c)) !== '') { lastR = Math.max(lastR, r); lastC = Math.max(lastC, c) }
    const text = Array.from({ length: lastR + 1 }, (_, r) => Array.from({ length: lastC + 1 }, (_, c) => csvCell(display(sheet.cell(r, c)))).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([text + '\n'], { type: 'text/csv' }))
    a.download = 'skillforge-sheet.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const importCsv = (file) => {
    if (!file) return
    if (file.size > 1_000_000) { alertDialog({ title: 'That file is too large', message: 'CSV files up to 1 MB can be opened in the playground sheet.' }); return }
    file.text().then((text) => { commitDoc(docFromRows(parseDelimited(text.replace(/\n$/, '')).slice(0, MAX_ROWS - 10))); setSel({ r: 0, c: 0 }); setAnchor(null) })
  }

  // ---- status bar
  const value = sheet.cell(sel.r, sel.c)
  const spillOf = sheet.spillAnchor(sel.r, sel.c)
  const extent = sheet.extent.get(`${sel.r},${sel.c}`)
  let status
  if (fill) status = <span>Release to fill {fill.axis === 'v' ? `rows ${fill.lo + 1}–${fill.hi + 1}` : `columns ${colName(fill.lo)}–${colName(fill.hi)}`}</span>
  else if (copied) status = <span>{copied.cut ? 'Cut' : 'Copied'} {addr(copied.r1, copied.c1)}{copied.r2 !== copied.r1 || copied.c2 !== copied.c1 ? `:${addr(copied.r2, copied.c2)}` : ''} — select a cell and paste (⌘/Ctrl + V) · Esc to cancel</span>
  else if (value instanceof XErr) status = <span className="ss-status-err"><strong>{value.code}</strong> {sheet.errorHint(sel.r, sel.c)}</span>
  else if (extent) status = <span>Spills into {addr(sel.r, sel.c)}:{addr(sel.r + extent.rows - 1, sel.c + extent.cols - 1)} ({extent.rows}×{extent.cols})</span>
  else if (spillOf) { const [ar, ac] = spillOf.split(',').map(Number); status = <span>Spilled from {addr(ar, ac)} — edit the formula there</span> }
  else if (raw.startsWith('=')) status = <span className="muted">Formula</span>
  const nums = []
  if (multi) for (let r = range.r1; r <= range.r2; r++) for (let c = range.c1; c <= range.c2; c++) { const v = sheet.cell(r, c); if (isNumber(v)) nums.push(Number(v)) }
  const sum = nums.reduce((s, x) => s + x, 0)
  const fmtN = (n) => (Number.isInteger(n) ? n.toLocaleString() : n.toLocaleString(undefined, { maximumFractionDigits: 4 }))
  const nameBox = multi ? `${addr(range.r1, range.c1)}:${addr(range.r2, range.c2)}` : addr(sel.r, sel.c)
  const nr = range.r2 - range.r1 + 1, nc = range.c2 - range.c1 + 1
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`
  const tableWidth = ROW_HEAD_W + widths.reduce((s, w) => s + w, 0)
  const inFill = (r, c) => fill && (fill.axis === 'v' ? r >= fill.lo && r <= fill.hi && c >= range.c1 && c <= range.c2 : c >= fill.lo && c <= fill.hi && r >= range.r1 && r <= range.r2)
  const inCopied = (r, c) => copied && r >= copied.r1 && r <= copied.r2 && c >= copied.c1 && c <= copied.c2

  const item = (label, onClick, { keys, disabled } = {}) => (
    <button key={label} type="button" role="menuitem" className="ss-menu-item" disabled={disabled}
      onClick={() => { setMenu(null); onClick(); setTimeout(focusGrid, 0) }}>
      <span>{label}</span>{keys && <kbd>{keys}</kbd>}
    </button>
  )

  return (
    <div className="pg-lang ss" ref={rootRef}>
      <HandoffBanner info={handoff} onClose={closeHandoff} onRestore={backup ? () => { commitDoc(backup); setSel({ r: 0, c: 0 }); setAnchor(null) } : null} />
      <p className="muted small pg-note">
        A spreadsheet in your browser with {FUNCTIONS.length} Excel / Google Sheets functions — type numbers, text, dates
        (2025-03-31) or formulas starting with =. Drag the square at the corner of the selection to fill, right-click for
        rows, columns and sorting, and drag a column letter's edge to resize. Your sheet is saved in this browser.
      </p>
      <div className="pg-examples">
        <span className="muted small">Examples:</span>
        {SHEET_EXAMPLES.map((ex) => <button key={ex.id} type="button" className="chip-btn" onClick={() => loadExample(ex)}>{ex.label}</button>)}
      </div>

      {focus && <div className="pgf-placeholder card pgf-slot-note"><span className="muted">The spreadsheet is in focus view.</span><button type="button" className="btn btn-ghost btn-sm" onClick={() => setFocus(false)}>Leave focus view</button></div>}
      <FocusFrame focus={focus} onClose={() => setFocus(false)} label="Spreadsheet focus view" kind="sheet" title="Spreadsheet" scroll={false}>
      <div className="ss-frame">
        <div className="ss-toolbar">
          <button type="button" className="icon-btn" onClick={undo} disabled={!past.current.length} title="Undo (⌘/Ctrl + Z)" aria-label="Undo"><Undo2 size={15} /></button>
          <button type="button" className="icon-btn" onClick={redo} disabled={!future.current.length} title="Redo (⌘/Ctrl + Shift + Z)" aria-label="Redo"><Redo2 size={15} /></button>
          <span className="ss-sep" />
          <button type="button" className={`icon-btn ${activeFmt.b ? 'on' : ''}`} onClick={() => setFormat({ b: !activeFmt.b })} title="Bold (⌘/Ctrl + B)" aria-label="Bold" aria-pressed={!!activeFmt.b}><Bold size={15} /></button>
          <button type="button" className={`icon-btn ${activeFmt.i ? 'on' : ''}`} onClick={() => setFormat({ i: !activeFmt.i })} title="Italic (⌘/Ctrl + I)" aria-label="Italic" aria-pressed={!!activeFmt.i}><Italic size={15} /></button>
          {[['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]].map(([al, Icon]) => (
            <button key={al} type="button" className={`icon-btn ${activeFmt.al === al ? 'on' : ''}`} onClick={() => setFormat({ al: activeFmt.al === al ? '' : al })} title={`Align ${al}`} aria-label={`Align ${al}`} aria-pressed={activeFmt.al === al}><Icon size={15} /></button>
          ))}
          <select className="ss-select" value={activeFmt.nf || ''} onChange={(e) => { setFormat({ nf: e.target.value }); focusGrid() }} aria-label="Number format" title="Number format">
            {NUMBER_FORMATS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
          <span className="ss-sep" />
          <button type="button" className="btn btn-ghost btn-sm" onClick={autoSum} title="AutoSum (Alt + =)"><Sigma size={14} /> AutoSum</button>
          <button type="button" className={`btn btn-ghost btn-sm ${showFormulas ? 'on' : ''}`} onClick={() => setShowFormulas((s) => !s)} title="Show formulas (⌘/Ctrl + `)">
            {showFormulas ? <EyeOff size={14} /> : <Eye size={14} />} {showFormulas ? 'Values' : 'Formulas'}
          </button>
          <button type="button" className={`btn btn-ghost btn-sm ${showFns ? 'on' : ''}`} onClick={() => setShowFns((s) => !s)} aria-expanded={showFns}><Table2 size={14} /> Functions</button>
          <span className="grow" />
          <button type="button" className="icon-btn" onClick={() => insertRows(nRows, 10)} disabled={nRows >= MAX_ROWS} title="Add 10 rows at the bottom" aria-label="Add 10 rows"><Rows3 size={15} /></button>
          <button type="button" className="icon-btn" onClick={() => insertCols(nCols, 2)} disabled={nCols >= MAX_COLS} title="Add 2 columns at the right" aria-label="Add 2 columns"><Columns3 size={15} /></button>
          <button type="button" className="icon-btn" onClick={() => fileInput.current?.click()} title="Import a CSV file" aria-label="Import a CSV file"><FileUp size={15} /></button>
          <input ref={fileInput} type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={(e) => { importCsv(e.target.files?.[0]); e.target.value = '' }} />
          <button type="button" className="icon-btn" onClick={exportCsv} title="Download the values as CSV" aria-label="Download as CSV"><Download size={15} /></button>
          <button type="button" className="icon-btn" onClick={async () => { if (await confirmDialog({ title: 'Clear the whole sheet?', message: 'Every cell, format and column width is removed. Undo (⌘/Ctrl + Z) brings it back.', confirmLabel: 'Clear sheet', danger: true })) { commitDoc(sized({}, MIN_ROWS, MIN_COLS)); setSel({ r: 0, c: 0 }); setAnchor(null) } }} title="Clear the sheet" aria-label="Clear the sheet"><Trash2 size={15} /></button>
          <FocusButton on={focus} onToggle={() => setFocus((f) => !f)} />
        </div>

        {showFns && (
          <div className="ss-fns">
            {FUNCTIONS.map((f) => (
              <button key={f} type="button" className="ss-fn" title={SHEET_DOCS[f] ? `${SHEET_DOCS[f][0]}\n${SHEET_DOCS[f][1]}` : f}
                onClick={() => { if (editing && draft.startsWith('=')) insertText(`${f}(`); else startEdit('bar', 'edit', `=${f}(`); if (!editing) setTimeout(() => barInput.current?.focus(), 0) }}>{f}</button>
            ))}
          </div>
        )}

        <div className="ss-bar">
          <span className="ss-name" aria-label="Selected cell">{nameBox}</span>
          <span className="ss-fx">fx</span>
          <div className="ss-input-wrap">
            <input
              ref={barInput}
              className="ss-input"
              value={editing ? draft : raw}
              onFocus={() => { if (!editing) startEdit('bar', 'edit', raw) }}
              onChange={(e) => { if (!editing) startEdit('bar', 'edit', e.target.value); else setDraft(e.target.value) }}
              onKeyDown={editorKeys}
              onBlur={() => { if (editing?.where === 'bar') commit() }}
              spellCheck={false}
              aria-label={`Contents of ${addr(sel.r, sel.c)}`}
              placeholder="Type a value or a formula, e.g. =XLOOKUP(H2, A2:A7, B2:B7)"
            />
            {editing && (suggestions.length > 0 || hint || unknownFn) && (
              <div className="ss-help">
                {suggestions.length > 0 && (
                  <div className="ss-suggest">
                    {suggestions.map((s, i) => (
                      <button key={s} type="button" className={i === 0 ? 'on' : ''} onMouseDown={(e) => { e.preventDefault(); acceptSuggestion(s) }}>{s}</button>
                    ))}
                    <span className="muted small">Tab to insert</span>
                  </div>
                )}
                {unknownFn && <div className="ss-sig-err" role="alert">Unknown function: {unknownFn.name}{unknownFn.near ? ` — did you mean ${unknownFn.near}?` : ''} (it would show #NAME?)</div>}
                {hint && <div className="ss-sig">{SIGNATURES[hintFor] ? <FormulaHint sig={SIGNATURES[hintFor]} arg={ctx.arg} current={hintFor === ctx.inside && !(SIGNATURES[typed] && typed !== ctx.inside)} /> : <code>{hint}</code>}</div>}
              </div>
            )}
          </div>
        </div>

        <div className={`ss-grid-wrap ${fill ? 'filling' : ''}`} ref={gridRef} tabIndex={0} onKeyDown={gridKeys} onCopy={onCopy} onCut={onCut} onPaste={onPaste} aria-label="Spreadsheet grid">
          <table className="ss-grid" style={{ width: tableWidth }}>
            <colgroup>
              <col style={{ width: ROW_HEAD_W }} />
              {widths.map((w, c) => <col key={c} style={{ width: w }} />)}
            </colgroup>
            <thead>
              <tr>
                <th className="ss-corner" onMouseDown={(e) => { e.preventDefault(); setAnchor({ r: 0, c: 0 }); setSel({ r: nRows - 1, c: nCols - 1 }); focusGrid() }} />
                {widths.map((_, c) => (
                  <th key={c} className={c >= range.c1 && c <= range.c2 ? 'hl' : ''}
                    onMouseDown={(e) => { if (e.button === 2) return; e.preventDefault(); setAnchor({ r: 0, c: e.shiftKey ? (range.c1 === c ? range.c2 : range.c1) : c }); setSel({ r: nRows - 1, c }); focusGrid() }}
                    onContextMenu={(e) => { if (!(range.r1 === 0 && range.r2 === nRows - 1 && c >= range.c1 && c <= range.c2)) { setAnchor({ r: 0, c }); setSel({ r: nRows - 1, c }) } openMenu(e) }}>
                    {colName(c)}
                    <span className="ss-resize" onMouseDown={(e) => startResize(c, e)} onDoubleClick={(e) => { e.stopPropagation(); autoFit(c) }} title="Drag to resize · double-click to fit" />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {cells.map((row, r) => (
                <tr key={r}>
                  <th className={r >= range.r1 && r <= range.r2 ? 'hl' : ''}
                    onMouseDown={(e) => { if (e.button === 2) return; e.preventDefault(); setAnchor({ r: e.shiftKey ? range.r1 : r, c: 0 }); setSel({ r, c: nCols - 1 }); focusGrid() }}
                    onContextMenu={(e) => { if (!(range.c1 === 0 && range.c2 === nCols - 1 && r >= range.r1 && r <= range.r2)) { setAnchor({ r, c: 0 }); setSel({ r, c: nCols - 1 }) } openMenu(e) }}>{r + 1}</th>
                  {row.map((cellRaw, c) => {
                    const active = r === sel.r && c === sel.c
                    const v = sheet.cell(r, c)
                    const f = fmts[r][c]
                    const isFx = cellRaw.trim().startsWith('=')
                    const spilledFrom = !cellRaw && sheet.spillAnchor(r, c)
                    const ref = refColor.get(`${r},${c}`)
                    const handle = !editing && r === range.r2 && c === range.c2
                    const cls = [
                      isNumber(v) ? 'num' : '', v instanceof XErr ? 'err' : '', isFx ? 'fx' : '',
                      spilledFrom ? 'spill' : '', sheet.extent.has(`${r},${c}`) ? 'spill-anchor' : '',
                      active ? 'active' : '', multi && inRange(r, c) ? 'in-range' : '', typeof v === 'boolean' ? 'bool' : '',
                      inFill(r, c) ? 'fill-preview' : '', inCopied(r, c) ? 'copied' : '',
                    ].filter(Boolean).join(' ')
                    const style = {}
                    if (f?.b) style.fontWeight = 700
                    if (f?.i) style.fontStyle = 'italic'
                    if (f?.al) style.textAlign = f.al
                    if (ref) {
                      style.boxShadow = [ref.top && `inset 0 2px 0 ${ref.color}`, ref.bottom && `inset 0 -2px 0 ${ref.color}`,
                        ref.left && `inset 2px 0 0 ${ref.color}`, ref.right && `inset -2px 0 0 ${ref.color}`].filter(Boolean).join(', ') || undefined
                      style.background = `color-mix(in srgb, ${ref.color} 9%, transparent)`
                    }
                    return (
                      <td key={c} data-cell={`${r},${c}`} className={cls} style={style}
                        onMouseDown={(e) => onCellDown(r, c, e)} onMouseEnter={() => onCellEnter(r, c)}
                        onDoubleClick={() => startEdit('cell', 'edit', cellRaw)}
                        onContextMenu={(e) => { if (!inRange(r, c)) { setAnchor(null); setSel({ r, c }) } openMenu(e) }}
                        title={isFx && !showFormulas ? cellRaw : undefined}>
                        {active && editing?.where === 'cell' ? (
                          <input ref={cellInput} autoFocus className="ss-cell-input" value={draft} onChange={(e) => setDraft(e.target.value)}
                            onKeyDown={editorKeys} onBlur={() => { if (editing?.where === 'cell') commit() }} spellCheck={false} aria-label={`Edit ${addr(r, c)}`} />
                        ) : (
                          <span>{shown(r, c)}</span>
                        )}
                        {handle && <span className="ss-handle" onMouseDown={onHandleDown} onDoubleClick={(e) => { e.stopPropagation(); autoFillDown() }} title="Drag to fill · double-click to fill down" />}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {menu && createPortal(
          <div ref={menuRef} className="ss-menu" style={{ left: menu.x, top: menu.y, visibility: menu.placed ? 'visible' : 'hidden' }} role="menu" onContextMenu={(e) => e.preventDefault()}>
            {item('Cut', () => menuCopy(true), { keys: '⌘X' })}
            {item('Copy', () => menuCopy(false), { keys: '⌘C' })}
            {item('Paste', () => menuPaste(false), { keys: '⌘V' })}
            {item('Paste values only', () => menuPaste(true), { disabled: !clip.current?.text })}
            <hr />
            {item(`Insert ${plural(nr, 'row')} above`, () => insertRows(range.r1, nr), { disabled: nRows + nr > MAX_ROWS })}
            {item(`Insert ${plural(nr, 'row')} below`, () => insertRows(range.r2 + 1, nr), { disabled: nRows + nr > MAX_ROWS })}
            {item(`Delete ${nr === 1 ? `row ${range.r1 + 1}` : `rows ${range.r1 + 1}–${range.r2 + 1}`}`, () => deleteRows(range.r1, nr))}
            {item(`Insert ${plural(nc, 'column')} left`, () => insertCols(range.c1, nc), { disabled: nCols + nc > MAX_COLS })}
            {item(`Insert ${plural(nc, 'column')} right`, () => insertCols(range.c2 + 1, nc), { disabled: nCols + nc > MAX_COLS })}
            {item(`Delete ${nc === 1 ? `column ${colName(range.c1)}` : `columns ${colName(range.c1)}–${colName(range.c2)}`}`, () => deleteCols(range.c1, nc))}
            <hr />
            {item(`Sort A → Z by column ${colName(sel.c)}${headerRow ? ' (header kept)' : ''}`, () => sortRange(1), { disabled: range.r2 === range.r1 })}
            {item(`Sort Z → A by column ${colName(sel.c)}${headerRow ? ' (header kept)' : ''}`, () => sortRange(-1), { disabled: range.r2 === range.r1 })}
            {item('Fill down', () => fillDownOrRight(true), { keys: '⌘D' })}
            {item('Fill right', () => fillDownOrRight(false), { keys: '⌘R' })}
            <hr />
            {item('Clear contents', () => clearRange('contents'), { keys: 'Del' })}
            {item('Clear formatting', () => clearRange('formats'))}
          </div>,
          document.body,
        )}

        <div className="ss-status">
          <span className="grow">{status}</span>
          {nums.length > 0 && (
            <span className="ss-stats">
              <span>Count <strong>{nums.length}</strong></span>
              <span>Sum <strong>{fmtN(sum)}</strong></span>
              <span>Average <strong>{fmtN(sum / nums.length)}</strong></span>
              <span>Min <strong>{fmtN(Math.min(...nums))}</strong></span>
              <span>Max <strong>{fmtN(Math.max(...nums))}</strong></span>
            </span>
          )}
        </div>
      </div>
      </FocusFrame>
      <details className="ss-tips muted small">
        <summary><Plus size={12} /> Shortcuts &amp; tips</summary>
        <ul>
          <li><strong>Fill handle</strong>: drag the square at the bottom-right of the selection. 1, 2 → 3, 4…; Jan → Feb; Monday → Tuesday; 2025-01-31 → the next day; “Item 1” → “Item 2”. Formulas move their relative references (A1) but not absolute ones ($A$1). Double-click the square to fill down as far as the column next to it goes.</li>
          <li><strong>Copy / paste</strong> (⌘/Ctrl + C, X, V) moves formulas’ references like Excel, and ranges paste straight from Excel or Google Sheets. Right-click → <em>Paste values only</em> pastes results instead of formulas.</li>
          <li><strong>Editing</strong>: type to replace, Enter / F2 / double-click to edit, Esc to cancel. While typing a formula, click a cell to insert its address; the cells it refers to get coloured outlines.</li>
          <li><strong>Moving</strong>: arrows, Tab, Enter; ⌘/Ctrl + arrow jumps to the edge of the data; Shift extends the selection; ⌘/Ctrl + Home / End.</li>
          <li><strong>Commands</strong>: ⌘/Ctrl + D fill down, ⌘/Ctrl + R fill right, Alt + = AutoSum, ⌘/Ctrl + B / I bold / italic, ⌘/Ctrl + ` show formulas, ⌘/Ctrl + Z / Shift + Z undo / redo.</li>
          <li><strong>Right-click</strong> a cell, row number or column letter to insert or delete rows and columns (formulas update), sort, fill or clear. Drag a column letter’s right edge to resize it; double-click the edge to fit the contents.</li>
        </ul>
      </details>
    </div>
  )
}
