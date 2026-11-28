// Spreadsheet editing logic for Playground → Spreadsheet, kept free of React so Node tests can run it.
//
// * Rewriting references in formulas the way Excel / Google Sheets do when you fill, copy-paste, insert or delete:
//   relative parts (A1) move, absolute parts ($A$1) stay; references to deleted cells become #REF!.
// * Fill-handle series: 1,2 → 3,4…; dates step by a day (or by the gap between two dates); "Item 1" → "Item 2";
//   Jan → Feb, Monday → Tuesday; anything else (including a single number) is copied, like Excel.
import { colIndex, colName, parseLiteral, toSerial, fromSerial, DateNum } from '../lib/formula.js'

// ------------------------------------------------------------------------------------- reference scanning
// Finds references outside "text" in a formula: A1, $A$1, A1:B5, B:B. Calls back with parsed parts and splices in
// whatever the callback returns. The look-behind/ahead keep function names (LOG10(), numbers (1E5) and names safe.
const RANGE = /(\$?[A-Za-z]{1,3}\$?\d+):(\$?[A-Za-z]{1,3}\$?\d+)(?![\w(.])/y
const COLS = /(\$?)([A-Za-z]{1,3}):(\$?)([A-Za-z]{1,3})(?![\w(.])/y
const CELL_ONLY = /\$?[A-Za-z]{1,3}\$?\d+(?![\w(.:])/y

export function parseRef(text) {
  const m = text.match(/^(\$?)([A-Za-z]{1,3})(\$?)(\d+)$/)
  return { colAbs: !!m[1], col: colIndex(m[2]), rowAbs: !!m[3], row: Number(m[4]) - 1 }
}
export const refText = (r) => `${r.colAbs ? '$' : ''}${colName(r.col)}${r.rowAbs ? '$' : ''}${r.row + 1}`

export function mapRefs(formula, { cell, range, cols }) {
  if (!formula.trimStart().startsWith('=')) return formula
  let out = ''
  let i = 0
  const prevOk = (k) => k === 0 || !/[\w.$#]/.test(formula[k - 1])
  while (i < formula.length) {
    const ch = formula[i]
    if (ch === '"') {                                 // copy a text literal as is ("" is an escaped quote)
      let j = i + 1
      while (j < formula.length) { if (formula[j] === '"') { if (formula[j + 1] === '"') { j += 2; continue } break } j++ }
      out += formula.slice(i, j + 1); i = j + 1; continue
    }
    if (prevOk(i) && /[$A-Za-z]/.test(ch)) {
      RANGE.lastIndex = i
      let m = RANGE.exec(formula)
      if (m) { out += range(parseRef(m[1]), parseRef(m[2])); i = RANGE.lastIndex; continue }
      COLS.lastIndex = i
      m = COLS.exec(formula)
      if (m && cols) { out += cols({ abs: !!m[1], col: colIndex(m[2]) }, { abs: !!m[3], col: colIndex(m[4]) }); i = COLS.lastIndex; continue }
      CELL_ONLY.lastIndex = i
      m = CELL_ONLY.exec(formula)
      if (m) { out += cell(parseRef(m[0])); i = CELL_ONLY.lastIndex; continue }
      const word = formula.slice(i).match(/^[$\w.]+/)[0]  // a function or name: skip it whole
      out += word; i += word.length; continue
    }
    out += ch; i++
  }
  return out
}

// All references in a formula as ranges {r1,c1,r2,c2} (whole columns stop at maxRow) — for highlighting.
export function refsIn(formula, maxRow = 1000) {
  const found = []
  mapRefs(formula, {
    cell: (r) => { found.push({ r1: r.row, c1: r.col, r2: r.row, c2: r.col }); return '' },
    range: (a, b) => { found.push({ r1: Math.min(a.row, b.row), c1: Math.min(a.col, b.col), r2: Math.max(a.row, b.row), c2: Math.max(a.col, b.col) }); return '' },
    cols: (a, b) => { found.push({ r1: 0, c1: Math.min(a.col, b.col), r2: maxRow, c2: Math.max(a.col, b.col) }); return '' },
  })
  return found
}

// ----------------------------------------------------------------------------------- moving a formula
// Copy a formula dr rows down and dc columns right (fill handle, copy/paste): relative parts move.
export function shiftFormula(formula, dr, dc) {
  if (!dr && !dc) return formula
  const move = (r) => {
    const row = r.rowAbs ? r.row : r.row + dr
    const col = r.colAbs ? r.col : r.col + dc
    return row < 0 || col < 0 ? null : { ...r, row, col }
  }
  return mapRefs(formula, {
    cell: (r) => { const m = move(r); return m ? refText(m) : '#REF!' },
    range: (a, b) => { const x = move(a), y = move(b); return x && y ? `${refText(x)}:${refText(y)}` : '#REF!' },
    cols: (a, b) => {
      const x = a.abs ? a.col : a.col + dc, y = b.abs ? b.col : b.col + dc
      return x < 0 || y < 0 ? '#REF!' : `${a.abs ? '$' : ''}${colName(x)}:${b.abs ? '$' : ''}${colName(y)}`
    },
  })
}

// --------------------------------------------------------------------------------- insert / delete
// Rows or columns inserted at `at` (0-based): every reference at or after it moves by `count`, absolute or not.
export function adjustInsert(formula, axis, at, count) {
  const key = axis === 'row' ? 'row' : 'col'
  const bump = (r) => (r[key] >= at ? { ...r, [key]: r[key] + count } : r)
  return mapRefs(formula, {
    cell: (r) => refText(bump(r)),
    range: (a, b) => `${refText(bump(a))}:${refText(bump(b))}`,
    cols: (a, b) => {
      if (axis !== 'col') return `${a.abs ? '$' : ''}${colName(a.col)}:${b.abs ? '$' : ''}${colName(b.col)}`
      const x = a.col >= at ? a.col + count : a.col, y = b.col >= at ? b.col + count : b.col
      return `${a.abs ? '$' : ''}${colName(x)}:${b.abs ? '$' : ''}${colName(y)}`
    },
  })
}

// Rows or columns [at, at+count) deleted: references inside become #REF!, ranges shrink, later ones move back.
export function adjustDelete(formula, axis, at, count) {
  const key = axis === 'row' ? 'row' : 'col'
  const end = at + count - 1
  const gone = (n) => n >= at && n <= end
  const after = (n) => (n > end ? n - count : n)
  const span = (lo, hi) => {                           // returns the new [lo, hi] along the axis, or null if all deleted
    if (gone(lo) && gone(hi)) return null
    const nlo = gone(lo) ? at : after(lo)
    const nhi = gone(hi) ? at - 1 : after(hi)
    return nhi < nlo ? null : [nlo, nhi]
  }
  return mapRefs(formula, {
    cell: (r) => (gone(r[key]) ? '#REF!' : refText({ ...r, [key]: after(r[key]) })),
    range: (a, b) => {
      const [first, last] = a[key] <= b[key] ? [a, b] : [b, a]
      const s = span(first[key], last[key])
      return s ? `${refText({ ...first, [key]: s[0] })}:${refText({ ...last, [key]: s[1] })}` : '#REF!'
    },
    cols: (a, b) => {
      const txt = (x, y) => `${a.abs ? '$' : ''}${colName(x)}:${b.abs ? '$' : ''}${colName(y)}`
      if (axis !== 'col') return txt(a.col, b.col)
      const s = span(Math.min(a.col, b.col), Math.max(a.col, b.col))
      return s ? txt(s[0], s[1]) : '#REF!'
    },
  })
}

// ----------------------------------------------------------------------------------------- fill series
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const LISTS = [MONTHS, MONTHS.map((m) => m.slice(0, 3)), DAYS, DAYS.map((d) => d.slice(0, 3))]
const isoDate = (serial) => { const { y, m, d } = fromSerial(serial); return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` }
const caseLike = (sample, word) => (sample === sample.toUpperCase() ? word.toUpperCase() : sample === sample.toLowerCase() ? word.toLowerCase() : word)
const mod = (n, m) => ((n % m) + m) % m

function listOf(s) {
  for (const list of LISTS) {
    const i = list.findIndex((w) => w.toLowerCase() === s.toLowerCase())
    if (i >= 0) return { list, i }
  }
  return null
}

// What should the cell at position t (0 = first source cell, may be negative) hold, given the source cells?
// Returns { raw } for a value, or { copyFrom: index, offset } when a source cell (e.g. a formula) is copied
// `offset` cells further along.
export function seriesAt(sources, t) {
  const n = sources.length
  const trimmed = sources.map((s) => (s ?? '').trim())
  const copy = () => { const k = mod(t, n); return { copyFrom: k, offset: t - k } }
  if (trimmed.some((s) => s.startsWith('=')) || trimmed.every((s) => s === '')) return copy()
  const lits = trimmed.map(parseLiteral)
  // numbers (2+ cells): continue the straight line through them
  if (n >= 2 && lits.every((v) => typeof v === 'number')) {
    const step = (lits[n - 1] - lits[0]) / (n - 1)
    const v = lits[0] + step * t
    if (trimmed.every((s) => s.endsWith('%'))) return { raw: `${Number((v * 100).toPrecision(12))}%` }   // 10%, 20% → 30%
    return { raw: String(Number(v.toPrecision(12))) }
  }
  // dates: +1 day from one date, or keep the gap between two or more
  if (lits.every((v) => v instanceof DateNum)) {
    const first = lits[0].v
    const step = n >= 2 ? (lits[n - 1].v - first) / (n - 1) : 1
    // whole months (same day of month): step by months instead of days
    const ds = lits.map((d) => fromSerial(d.v))
    if (n >= 2 && ds.every((d) => d.d === ds[0].d)) {
      const months = (ds[1].y - ds[0].y) * 12 + (ds[1].m - ds[0].m)
      if (months && ds.every((d, i) => (d.y - ds[0].y) * 12 + (d.m - ds[0].m) === months * i)) {
        const total = ds[0].m - 1 + months * t
        const y = ds[0].y + Math.floor(total / 12), m = mod(total, 12) + 1
        const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
        return { raw: isoDate(toSerial(y, m, Math.min(ds[0].d, last))) }
      }
    }
    return { raw: isoDate(Math.round(first + step * t)) }
  }
  // month / weekday names
  const named = trimmed.map(listOf)
  if (named.every((x) => x && x.list === named[0].list)) {
    const step = n >= 2 ? mod(named[1].i - named[0].i, named[0].list.length) || 1 : 1
    const word = named[0].list[mod(named[0].i + step * t, named[0].list.length)]
    return { raw: caseLike(trimmed[0], word) }
  }
  // text ending in a number: "Item 1" → "Item 2", "Q1" → "Q2"
  const parts = trimmed.map((s) => s.match(/^(.*?)(\d+)$/))
  if (parts.every((p) => p && p[1] === parts[0][1] && typeof parseLiteral(trimmed[0]) === 'string')) {
    const nums = parts.map((p) => Number(p[2]))
    const step = n >= 2 ? (nums[n - 1] - nums[0]) / (n - 1) : 1
    const v = Math.round(nums[0] + step * t)
    if (v >= 0) return { raw: `${parts[0][1]}${String(v).padStart(parts[0][2].length > 1 && parts[0][2].startsWith('0') ? parts[0][2].length : 1, '0')}` }
  }
  return copy()
}

// Fill along one line of cells (direction 'down' fills a column, 'right' fills a row). `sources` are the raw texts
// of the selected cells along that line; returns the raw text for position t (t < 0 when filling up / left).
export function fillValue(sources, t, direction) {
  const res = seriesAt(sources, t)
  if ('raw' in res) return res.raw
  const src = sources[res.copyFrom] ?? ''
  return direction === 'down' ? shiftFormula(src, res.offset, 0) : shiftFormula(src, 0, res.offset)
}
