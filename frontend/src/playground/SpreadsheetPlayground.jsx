// Playground → Spreadsheet: a small Excel/Google Sheets-style grid on top of the course's formula engine
// (src/lib/formula.js). Formulas live in cells and dynamic arrays (FILTER, SORT, UNIQUE, SEQUENCE…) spill into
// the cells around them. Everything runs in the browser; the sheet is saved in this browser.
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Download, Eye, EyeOff, FileUp, Plus, Redo2, Rows3, Columns3, Sigma, Table2, Trash2, Undo2,
} from 'lucide-react'
import { DateNum, FUNCTIONS, GridSheet, XErr, colName, display } from '../lib/formula'
import { SHEET_EXAMPLES } from './sheet-examples'

const STORE = 'skillforge.playground.sheet'
const MIN_ROWS = 30
const MIN_COLS = 12
const MAX_ROWS = 300
const MAX_COLS = 52
const HISTORY = 100

// one-line syntax hints for the functions people reach for most
const SIGNATURES = {
  SUM: 'SUM(number1, [number2], …)', AVERAGE: 'AVERAGE(number1, [number2], …)', COUNT: 'COUNT(value1, …) — counts numbers',
  COUNTA: 'COUNTA(value1, …) — counts non-empty cells', IF: 'IF(test, value_if_true, [value_if_false])',
  IFS: 'IFS(test1, value1, [test2, value2], …)', IFERROR: 'IFERROR(value, value_if_error)', AND: 'AND(test1, [test2], …)', OR: 'OR(test1, [test2], …)',
  SUMIF: 'SUMIF(range, criteria, [sum_range])', SUMIFS: 'SUMIFS(sum_range, criteria_range1, criteria1, [criteria_range2, criteria2], …)',
  COUNTIF: 'COUNTIF(range, criteria)', COUNTIFS: 'COUNTIFS(criteria_range1, criteria1, [criteria_range2, criteria2], …)',
  AVERAGEIFS: 'AVERAGEIFS(average_range, criteria_range1, criteria1, …)', MAXIFS: 'MAXIFS(max_range, criteria_range1, criteria1, …)',
  MINIFS: 'MINIFS(min_range, criteria_range1, criteria1, …)',
  XLOOKUP: 'XLOOKUP(lookup_value, lookup_array, return_array, [if_not_found], [match_mode: 0 exact, -1 next smaller, 1 next larger, 2 wildcard])',
  VLOOKUP: 'VLOOKUP(lookup_value, table, col_index, [approximate: FALSE for exact])', HLOOKUP: 'HLOOKUP(lookup_value, table, row_index, [approximate])',
  INDEX: 'INDEX(array, row, [column])', MATCH: 'MATCH(lookup_value, lookup_array, [match_type: 0 exact])', XMATCH: 'XMATCH(lookup_value, lookup_array, [match_mode])',
  FILTER: 'FILTER(array, include, [if_empty])', SORT: 'SORT(array, [sort_index], [order: 1 asc, -1 desc])', SORTBY: 'SORTBY(array, by_array1, [order1], …)',
  UNIQUE: 'UNIQUE(array)', SEQUENCE: 'SEQUENCE(rows, [columns], [start], [step])', TAKE: 'TAKE(array, rows, [columns])', DROP: 'DROP(array, rows, [columns])',
  CHOOSECOLS: 'CHOOSECOLS(array, col1, [col2], …)', CHOOSEROWS: 'CHOOSEROWS(array, row1, [row2], …)', VSTACK: 'VSTACK(array1, [array2], …)', HSTACK: 'HSTACK(array1, [array2], …)',
  LET: 'LET(name1, value1, [name2, value2, …], calculation)', LAMBDA: 'LAMBDA([param1, …], calculation)', MAP: 'MAP(array, LAMBDA(x, …))',
  BYROW: 'BYROW(array, LAMBDA(row, …))', TEXT: 'TEXT(value, format) — e.g. "0.00", "#,##0", "0%", "dd mmm yyyy"', TEXTJOIN: 'TEXTJOIN(delimiter, ignore_empty, text1, …)',
  LEFT: 'LEFT(text, [num_chars])', RIGHT: 'RIGHT(text, [num_chars])', MID: 'MID(text, start, num_chars)', FIND: 'FIND(find_text, within_text, [start]) — case-sensitive',
  SEARCH: 'SEARCH(find_text, within_text, [start]) — wildcards, not case-sensitive', SUBSTITUTE: 'SUBSTITUTE(text, old_text, new_text, [instance])',
  DATE: 'DATE(year, month, day)', EOMONTH: 'EOMONTH(start_date, months)', EDATE: 'EDATE(start_date, months)', DATEDIF: 'DATEDIF(start, end, unit: "y" | "m" | "d")',
  NETWORKDAYS: 'NETWORKDAYS(start, end, [holidays])', WORKDAY: 'WORKDAY(start, days, [holidays])', ROUND: 'ROUND(number, digits)',
  PMT: 'PMT(rate, nper, pv, [fv], [type]) — rate per period', FV: 'FV(rate, nper, pmt, [pv], [type])', NPV: 'NPV(rate, value1, [value2], …)',
  LARGE: 'LARGE(array, k)', SMALL: 'SMALL(array, k)', SUMPRODUCT: 'SUMPRODUCT(array1, [array2], …)', SWITCH: 'SWITCH(expression, value1, result1, …, [default])',
}

const blank = (rows, cols) => Array.from({ length: rows }, () => Array(cols).fill(''))
function padded(rows) {
  const nr = Math.min(MAX_ROWS, Math.max(MIN_ROWS, rows.length + 10))
  const nc = Math.min(MAX_COLS, Math.max(MIN_COLS, ...rows.map((r) => r.length + 2)))
  return Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => String(rows[i]?.[j] ?? '')))
}
const addr = (r, c) => `${colName(c)}${r + 1}`
const norm = (a, b) => ({ r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c), r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c) })
const isNumber = (v) => typeof v === 'number' || v instanceof DateNum

function loadSaved() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || 'null')
    if (Array.isArray(s?.cells) && s.cells.length) return s.cells
  } catch { /* fall through */ }
  return padded(SHEET_EXAMPLES[0].rows)
}

// CSV: values out, raw text in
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

// the function name the caret is typing, and the innermost function the caret is inside
function formulaContext(draft) {
  if (!draft.startsWith('=')) return { word: '', inside: '' }
  let inStr = false
  const stack = []
  let word = ''
  for (let i = 1; i < draft.length; i++) {
    const ch = draft[i]
    if (ch === '"') { inStr = !inStr; word = ''; continue }
    if (inStr) continue
    if (/[A-Za-z0-9._]/.test(ch)) { word += ch; continue }
    if (ch === '(') stack.push(word.toUpperCase())
    else if (ch === ')') stack.pop()
    word = ''
  }
  return { word: inStr || /^\d/.test(word) ? '' : word, inside: stack[stack.length - 1] || '' }
}

export default function SpreadsheetPlayground() {
  const [cells, setCells] = useState(loadSaved)
  const [sel, setSel] = useState({ r: 0, c: 0 })
  const [anchor, setAnchor] = useState(null)               // other corner of a range selection
  const [editing, setEditing] = useState(null)             // null | { where: 'cell' | 'bar', mode: 'enter' | 'edit' }
  const [draft, setDraft] = useState('')
  const [showFormulas, setShowFormulas] = useState(false)
  const [showFns, setShowFns] = useState(false)
  const [, bump] = useState(0)
  const past = useRef([])
  const future = useRef([])
  const gridRef = useRef(null)
  const cellInput = useRef(null)
  const barInput = useRef(null)
  const fileInput = useRef(null)
  const dragging = useRef(false)
  const editingRef = useRef(false)                           // guards against committing twice (click + blur)

  useEffect(() => { try { localStorage.setItem(STORE, JSON.stringify({ cells })) } catch { /* not remembered */ } }, [cells])
  const sheet = useMemo(() => new GridSheet(cells).computeAll(), [cells])
  const nRows = cells.length
  const nCols = cells[0]?.length || MIN_COLS
  const range = norm(sel, anchor || sel)
  const inRange = (r, c) => r >= range.r1 && r <= range.r2 && c >= range.c1 && c <= range.c2
  const raw = cells[sel.r]?.[sel.c] ?? ''

  // ---- edits with undo
  const commitCells = (next) => {
    past.current.push(cells)
    if (past.current.length > HISTORY) past.current.shift()
    future.current = []
    setCells(next)
  }
  const writeBlock = (r0, c0, block) => {
    const needR = Math.min(MAX_ROWS, Math.max(nRows, r0 + block.length + 5))
    const needC = Math.min(MAX_COLS, Math.max(nCols, c0 + Math.max(...block.map((b) => b.length)) + 1))
    const next = Array.from({ length: needR }, (_, i) => Array.from({ length: needC }, (_, j) => cells[i]?.[j] ?? ''))
    block.forEach((row, i) => row.forEach((v, j) => { if (r0 + i < needR && c0 + j < needC) next[r0 + i][c0 + j] = v }))
    commitCells(next)
  }
  const undo = () => { if (!past.current.length) return; future.current.push(cells); setCells(past.current.pop()); bump((x) => x + 1) }
  const redo = () => { if (!future.current.length) return; past.current.push(cells); setCells(future.current.pop()); bump((x) => x + 1) }

  // ---- selection
  const focusGrid = () => gridRef.current?.focus({ preventScroll: true })
  const move = (dr, dc, extend = false) => {
    const r = Math.max(0, Math.min(nRows - 1, sel.r + dr)), c = Math.max(0, Math.min(nCols - 1, sel.c + dc))
    if (extend) { setAnchor((a) => a || sel); setSel({ r, c }) } else { setAnchor(null); setSel({ r, c }) }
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

  const ctx = editing ? formulaContext(draft) : { word: '', inside: '' }
  const suggestions = ctx.word.length >= 1 ? FUNCTIONS.filter((f) => f.startsWith(ctx.word.toUpperCase()) && f !== ctx.word.toUpperCase()).slice(0, 6) : []
  const acceptSuggestion = (name) => { setDraft((d) => d.slice(0, d.length - ctx.word.length) + name + '('); insertText('') }
  const typed = ctx.word.toUpperCase()
  const hintFor = SIGNATURES[typed] ? typed : suggestions[0] && ctx.word ? suggestions[0] : ctx.inside
  const hint = SIGNATURES[hintFor] || (ctx.inside ? `${ctx.inside}(…)` : '')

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

  // ---- grid keyboard
  const clearRange = () => {
    const next = cells.map((row, i) => row.map((v, j) => (inRange(i, j) ? '' : v)))
    commitCells(next)
  }
  const gridKeys = (e) => {
    const mod = e.metaKey || e.ctrlKey
    if (editing) {                                         // keys typed before the cell editor took focus
      if (e.target !== gridRef.current) return
      if (['Enter', 'Tab', 'Escape'].includes(e.key)) editorKeys(e)
      else if (e.key.length === 1 && !mod && !e.altKey) { e.preventDefault(); setDraft((d) => d + e.key) }
      return
    }
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return }
    if (mod && e.key === '`') { e.preventDefault(); setShowFormulas((s) => !s); return }
    if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); setAnchor({ r: 0, c: 0 }); setSel({ r: nRows - 1, c: nCols - 1 }); return }
    if (mod) return                                        // let copy / paste / cut events through
    const arrows = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }
    if (arrows[e.key]) { e.preventDefault(); move(...arrows[e.key], e.shiftKey); return }
    if (e.key === 'Tab') { e.preventDefault(); move(0, e.shiftKey ? -1 : 1); return }
    if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); startEdit('cell', 'edit', raw); return }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); clearRange(); return }
    if (e.key.length === 1 && !e.altKey) { e.preventDefault(); setAnchor(null); startEdit('cell', 'enter', e.key) }
  }
  const rangeText = () => cells.slice(range.r1, range.r2 + 1).map((row) => row.slice(range.c1, range.c2 + 1).join('\t')).join('\n')
  const onCopy = (e) => { if (editing) return; e.preventDefault(); e.clipboardData.setData('text/plain', rangeText()) }
  const onCut = (e) => { if (editing) return; onCopy(e); clearRange() }
  const onPaste = (e) => {
    if (editing) return
    e.preventDefault()
    const text = e.clipboardData.getData('text/plain')
    if (!text) return
    const block = parseDelimited(text.replace(/\n$/, ''))
    writeBlock(range.r1, range.c1, block)
    if (block.length > 1 || block[0].length > 1) { setSel({ r: range.r1, c: range.c1 }); setAnchor({ r: Math.min(nRows - 1, range.r1 + block.length - 1), c: Math.min(nCols - 1, range.c1 + block[0].length - 1) }) }
  }

  // ---- mouse
  const onCellDown = (r, c, e) => {
    if (pointing) {                                        // clicking while typing a formula inserts a reference
      e.preventDefault()
      insertText(addr(r, c))
      return
    }
    if (editing) commit()
    if (e.shiftKey) { setAnchor((a) => a || sel); setSel({ r, c }) } else { setAnchor(null); setSel({ r, c }) }
    dragging.current = true
    setTimeout(focusGrid, 0)
  }
  const onCellEnter = (r, c) => { if (dragging.current && !editing) { setAnchor((a) => a || sel); setSel({ r, c }) } }
  useEffect(() => { const up = () => { dragging.current = false }; window.addEventListener('mouseup', up); return () => window.removeEventListener('mouseup', up) }, [])

  // ---- toolbar actions
  const loadExample = (ex) => {
    if (cells.some((row) => row.some((v) => v !== '')) && !window.confirm(`Replace the current sheet with “${ex.label}”? (Undo brings it back.)`)) return
    editingRef.current = false
    commitCells(padded(ex.rows)); setSel({ r: 0, c: 0 }); setAnchor(null); setEditing(null)
  }
  const addRows = () => commitCells([...cells, ...blank(Math.min(10, MAX_ROWS - nRows), nCols)])
  const addCols = () => commitCells(cells.map((row) => [...row, ...Array(Math.min(2, MAX_COLS - nCols)).fill('')]))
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
    if (file.size > 1_000_000) { window.alert('That file is over 1 MB — too large for the playground sheet.'); return }
    file.text().then((text) => { commitCells(padded(parseDelimited(text.replace(/\n$/, '')).slice(0, MAX_ROWS - 10))); setSel({ r: 0, c: 0 }); setAnchor(null) })
  }

  // ---- status bar
  const value = sheet.cell(sel.r, sel.c)
  const spillOf = sheet.spillAnchor(sel.r, sel.c)
  const extent = sheet.extent.get(`${sel.r},${sel.c}`)
  let status
  if (value instanceof XErr) status = <span className="ss-status-err"><strong>{value.code}</strong> {sheet.errorHint(sel.r, sel.c)}</span>
  else if (extent) status = <span>Spills into {addr(sel.r, sel.c)}:{addr(sel.r + extent.rows - 1, sel.c + extent.cols - 1)} ({extent.rows}×{extent.cols})</span>
  else if (spillOf) { const [ar, ac] = spillOf.split(',').map(Number); status = <span>Spilled from {addr(ar, ac)} — edit the formula there</span> }
  else if (raw.startsWith('=')) status = <span className="muted">Formula</span>
  const nums = []
  if (range.r1 !== range.r2 || range.c1 !== range.c2) {
    for (let r = range.r1; r <= range.r2; r++) for (let c = range.c1; c <= range.c2; c++) { const v = sheet.cell(r, c); if (isNumber(v)) nums.push(Number(v)) }
  }
  const sum = nums.reduce((s, x) => s + x, 0)

  const fmt = (n) => (Number.isInteger(n) ? n.toLocaleString() : n.toLocaleString(undefined, { maximumFractionDigits: 4 }))
  const nameBox = anchor ? `${addr(range.r1, range.c1)}:${addr(range.r2, range.c2)}` : addr(sel.r, sel.c)

  return (
    <div className="pg-lang ss">
      <p className="muted small pg-note">
        A spreadsheet in your browser with {FUNCTIONS.length} Excel / Google Sheets functions — type numbers, text, dates
        (2025-03-31) or formulas starting with =. Dynamic arrays (FILTER, SORT, UNIQUE, SEQUENCE…) spill into the cells
        around them. Paste ranges straight from Excel or Sheets. Your sheet is saved in this browser.
      </p>
      <div className="pg-examples">
        <span className="muted small">Examples:</span>
        {SHEET_EXAMPLES.map((ex) => <button key={ex.id} type="button" className="chip-btn" onClick={() => loadExample(ex)}>{ex.label}</button>)}
      </div>

      <div className="ss-frame">
        <div className="ss-toolbar">
          <button type="button" className="icon-btn" onClick={undo} disabled={!past.current.length} title="Undo (⌘/Ctrl + Z)" aria-label="Undo"><Undo2 size={15} /></button>
          <button type="button" className="icon-btn" onClick={redo} disabled={!future.current.length} title="Redo (⌘/Ctrl + Shift + Z)" aria-label="Redo"><Redo2 size={15} /></button>
          <span className="ss-sep" />
          <button type="button" className={`btn btn-ghost btn-sm ${showFormulas ? 'on' : ''}`} onClick={() => setShowFormulas((s) => !s)} title="Show formulas (⌘/Ctrl + `)">
            {showFormulas ? <EyeOff size={14} /> : <Eye size={14} />} {showFormulas ? 'Show values' : 'Show formulas'}
          </button>
          <button type="button" className={`btn btn-ghost btn-sm ${showFns ? 'on' : ''}`} onClick={() => setShowFns((s) => !s)} aria-expanded={showFns}><Sigma size={14} /> Functions</button>
          <span className="ss-sep" />
          <button type="button" className="btn btn-ghost btn-sm" onClick={addRows} disabled={nRows >= MAX_ROWS}><Rows3 size={14} /> +10 rows</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={addCols} disabled={nCols >= MAX_COLS}><Columns3 size={14} /> +2 columns</button>
          <span className="grow" />
          <button type="button" className="icon-btn" onClick={() => fileInput.current?.click()} title="Import a CSV file" aria-label="Import a CSV file"><FileUp size={15} /></button>
          <input ref={fileInput} type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={(e) => { importCsv(e.target.files?.[0]); e.target.value = '' }} />
          <button type="button" className="icon-btn" onClick={exportCsv} title="Download the values as CSV" aria-label="Download as CSV"><Download size={15} /></button>
          <button type="button" className="icon-btn" onClick={() => { if (window.confirm('Clear the whole sheet? (Undo brings it back.)')) { commitCells(blank(MIN_ROWS, MIN_COLS)); setSel({ r: 0, c: 0 }); setAnchor(null) } }} title="Clear the sheet" aria-label="Clear the sheet"><Trash2 size={15} /></button>
        </div>

        {showFns && (
          <div className="ss-fns">
            {FUNCTIONS.map((f) => (
              <button key={f} type="button" className="ss-fn" title={SIGNATURES[f] || f}
                onClick={() => { if (editing && draft.startsWith('=')) insertText(`${f}(`); else startEdit('bar', 'edit', `=${f}(`); if (!editing) setTimeout(() => barInput.current?.focus(), 0) }}>{f}</button>
            ))}
          </div>
        )}

        <div className="ss-bar">
          <span className="ss-name" aria-label="Selected cell">{nameBox}</span>
          <span className="ss-fx"><Table2 size={14} /> fx</span>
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
            {editing && (suggestions.length > 0 || hint) && (
              <div className="ss-help">
                {suggestions.length > 0 && (
                  <div className="ss-suggest">
                    {suggestions.map((s, i) => (
                      <button key={s} type="button" className={i === 0 ? 'on' : ''} onMouseDown={(e) => { e.preventDefault(); acceptSuggestion(s) }}>{s}</button>
                    ))}
                    <span className="muted small">Tab to insert</span>
                  </div>
                )}
                {hint && <div className="ss-sig"><code>{hint}</code></div>}
              </div>
            )}
          </div>
        </div>

        <div className="ss-grid-wrap" ref={gridRef} tabIndex={0} onKeyDown={gridKeys} onCopy={onCopy} onCut={onCut} onPaste={onPaste} aria-label="Spreadsheet grid">
          <table className="ss-grid">
            <thead>
              <tr>
                <th className="ss-corner" onMouseDown={(e) => { e.preventDefault(); setAnchor({ r: 0, c: 0 }); setSel({ r: nRows - 1, c: nCols - 1 }); focusGrid() }} />
                {Array.from({ length: nCols }, (_, c) => (
                  <th key={c} className={c >= range.c1 && c <= range.c2 ? 'hl' : ''}
                    onMouseDown={(e) => { e.preventDefault(); setAnchor({ r: 0, c }); setSel({ r: nRows - 1, c }); focusGrid() }}>{colName(c)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {cells.map((row, r) => (
                <tr key={r}>
                  <th className={r >= range.r1 && r <= range.r2 ? 'hl' : ''}
                    onMouseDown={(e) => { e.preventDefault(); setAnchor({ r, c: 0 }); setSel({ r, c: nCols - 1 }); focusGrid() }}>{r + 1}</th>
                  {row.map((cellRaw, c) => {
                    const active = r === sel.r && c === sel.c
                    const v = sheet.cell(r, c)
                    const isFx = cellRaw.trim().startsWith('=')
                    const spilledFrom = !cellRaw && sheet.spillAnchor(r, c)
                    const cls = [
                      isNumber(v) ? 'num' : '', v instanceof XErr ? 'err' : '', isFx ? 'fx' : '',
                      spilledFrom ? 'spill' : '', sheet.extent.has(`${r},${c}`) ? 'spill-anchor' : '',
                      active ? 'active' : '', inRange(r, c) && (anchor) ? 'in-range' : '',
                      typeof v === 'boolean' ? 'bool' : '',
                    ].filter(Boolean).join(' ')
                    return (
                      <td key={c} data-cell={`${r},${c}`} className={cls}
                        onMouseDown={(e) => onCellDown(r, c, e)} onMouseEnter={() => onCellEnter(r, c)}
                        onDoubleClick={() => startEdit('cell', 'edit', cellRaw)}
                        title={isFx && !showFormulas ? cellRaw : undefined}>
                        {active && editing?.where === 'cell' ? (
                          <input ref={cellInput} autoFocus className="ss-cell-input" value={draft} onChange={(e) => setDraft(e.target.value)}
                            onKeyDown={editorKeys} onBlur={() => { if (editing?.where === 'cell') commit() }} spellCheck={false} aria-label={`Edit ${addr(r, c)}`} />
                        ) : (
                          <span>{showFormulas && isFx ? cellRaw : display(v)}</span>
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="ss-status">
          <span className="grow">{status}</span>
          {nums.length > 0 && (
            <span className="ss-stats">
              <span>Count <strong>{nums.length}</strong></span>
              <span>Sum <strong>{fmt(sum)}</strong></span>
              <span>Average <strong>{fmt(sum / nums.length)}</strong></span>
              <span>Min <strong>{fmt(Math.min(...nums))}</strong></span>
              <span>Max <strong>{fmt(Math.max(...nums))}</strong></span>
            </span>
          )}
          <span className="muted small ss-keys">Type to edit · Enter/F2 edit · ⌘/Ctrl+Z undo · Shift+arrows select</span>
        </div>
      </div>
      <p className="muted small ss-foot"><Plus size={12} /> While typing a formula, click a cell to insert its address (after =, (, a comma or an operator).</p>
    </div>
  )
}
