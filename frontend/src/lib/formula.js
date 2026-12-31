// A small spreadsheet formula engine for the Excel & Google Sheets course's live examples.
//
// Supports A1 references and ranges (incl. whole columns like B:B), array constants {1,2;3,4}, the usual
// operators with Excel precedence (comparison < & < +- < */ < ^ < unary minus < %), dynamic arrays that
// "spill", formula cells inside the grid, LET/LAMBDA, and ~100 functions used in the course (math, logic,
// text, dates, lookups, conditional aggregation, dynamic arrays, finance).
//
// Values: number | string | boolean | null (blank) | DateNum (a date serial that displays as a date) |
// XErr (#N/A, #VALUE!, …) | 2-D arrays of those | Lambda.

// ----------------------------------------------------------------------------------------------- values
export class XErr {
  constructor(code, hint = '') { this.code = code; this.hint = hint }
  toString() { return this.code }
}
export class DateNum {
  constructor(v) { this.v = v }
  valueOf() { return this.v }
}
class Lambda {
  constructor(params, body, scope) { this.params = params; this.body = body; this.scope = scope }
}
const E = {
  NA: (h) => new XErr('#N/A', h), VALUE: (h) => new XErr('#VALUE!', h), REF: (h) => new XErr('#REF!', h),
  DIV0: (h) => new XErr('#DIV/0!', h), NAME: (h) => new XErr('#NAME?', h), NUM: (h) => new XErr('#NUM!', h),
  CALC: (h) => new XErr('#CALC!', h), SPILL: (h) => new XErr('#SPILL!', h),
}
const isErr = (v) => v instanceof XErr
const isArr = (v) => Array.isArray(v)
const isDate = (v) => v instanceof DateNum
const isNum = (v) => typeof v === 'number' || isDate(v)

// Excel serial dates (1900 system; correct for dates after 1 March 1900).
const EPOCH = Date.UTC(1899, 11, 30)
export const toSerial = (y, m, d) => Math.round((Date.UTC(y, m - 1, d) - EPOCH) / 86400000)
export function fromSerial(n) {
  const d = new Date(EPOCH + Math.floor(n) * 86400000)
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), dow: d.getUTCDay() }
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

// Parse raw cell text the way a spreadsheet would on typing it.
export function parseLiteral(raw) {
  if (raw == null) return null
  const s = String(raw).trim()
  if (s === '') return null
  if (s.startsWith("'")) return s.slice(1)                         // forced text
  if (/^(true|false)$/i.test(s)) return s.toUpperCase() === 'TRUE'
  const pct = s.match(/^(-?\d+(?:\.\d+)?)%$/)
  if (pct) return Number(pct[1]) / 100
  const money = s.match(/^-?\$?\d{1,3}(,\d{3})+(\.\d+)?$|^-?\$\d+(\.\d+)?$/)
  if (money) return Number(s.replace(/[$,]/g, ''))
  if (/^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(s)) return Number(s)
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (iso) return new DateNum(toSerial(+iso[1], +iso[2], +iso[3]))
  return s
}

// -------------------------------------------------------------------------------------------- tokenizer
const OPS2 = ['<=', '>=', '<>']
function tokenize(src) {
  const t = []
  let i = 0
  while (i < src.length) {
    const c = src[i]
    if (/\s/.test(c)) { i++; continue }
    if (c === '"') {
      let j = i + 1, str = ''
      for (;;) {
        if (j >= src.length) throw new SyntaxError('Unclosed text — missing a closing "')
        if (src[j] === '"') { if (src[j + 1] === '"') { str += '"'; j += 2; continue } break }
        str += src[j++]
      }
      t.push({ type: 'str', v: str }); i = j + 1; continue
    }
    if (c === '#') {                                   // error literals, e.g. =#REF!+1 after a referenced row is deleted
      const m = src.slice(i).match(/^#(REF!|N\/A|DIV\/0!|VALUE!|NAME\?|NUM!|CALC!|SPILL!)/i)
      if (m) { t.push({ type: 'err', v: m[0].toUpperCase() }); i += m[0].length; continue }
    }
    const two = src.slice(i, i + 2)
    if (OPS2.includes(two)) { t.push({ type: 'op', v: two }); i += 2; continue }
    if ('+-*/^&=<>%(),;{}:'.includes(c)) { t.push({ type: c === '(' || c === ')' || c === ',' || c === ';' || c === '{' || c === '}' || c === ':' ? c : 'op', v: c }); i++; continue }
    const num = src.slice(i).match(/^\d+(\.\d+)?([eE][-+]?\d+)?|^\.\d+/)
    if (num && !/^\d+[A-Za-z_]/.test(src.slice(i))) { t.push({ type: 'num', v: Number(num[0]) }); i += num[0].length; continue }
    const wholeCol = src.slice(i).match(/^\$([A-Za-z]{1,3})(?=\s*:|[^\w$(]|$)/)       // $A:$A, $B:B, B:$B
    if (wholeCol) { t.push({ type: 'id', v: wholeCol[1] }); i += wholeCol[0].length; continue }
    const ref = src.slice(i).match(/^\$?([A-Za-z]{1,3})\$?(\d+)(?![\w(])/)
    if (ref) { t.push({ type: 'ref', col: colIndex(ref[1]), row: Number(ref[2]) - 1, text: ref[0] }); i += ref[0].length; continue }
    const id = src.slice(i).match(/^[A-Za-z_][A-Za-z0-9_.]*/)
    if (id) { t.push({ type: 'id', v: id[0] }); i += id[0].length; continue }
    throw new SyntaxError(`Unexpected character "${c}"`)
  }
  return t
}
export function colIndex(letters) {
  let n = 0
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}
export const colName = (i) => { let s = ''; i += 1; while (i > 0) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26) } return s }

// ----------------------------------------------------------------------------------------------- parser
// Pratt parser. AST nodes: num, str, bool, ref, range, col (whole column), name, call, lambdaCall, unary, bin, pct, array.
const PREC = { '=': 1, '<>': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4, '^': 5 }
export function parse(src) {
  const text = src.trim().replace(/^=/, '')
  if (!text) throw new SyntaxError('Empty formula')
  const toks = tokenize(text)
  let p = 0
  const peek = () => toks[p]
  const next = () => toks[p++]
  const expect = (type) => { const tk = next(); if (!tk || tk.type !== type) throw new SyntaxError(`Expected "${type}"`); return tk }

  function primary() {
    const tk = next()
    if (!tk) throw new SyntaxError('Formula ends too early')
    if (tk.type === 'num') return { k: 'num', v: tk.v }
    if (tk.type === 'str') return { k: 'str', v: tk.v }
    if (tk.type === 'err') return { k: 'err', code: tk.v }
    if (tk.type === 'op' && (tk.v === '-' || tk.v === '+')) return { k: 'unary', op: tk.v, e: expr(6) }
    if (tk.type === '(') { const e = expr(0); expect(')'); return callSuffix(e) }
    if (tk.type === '{') return arrayConst()
    if (tk.type === 'ref') {
      if (peek()?.type === ':' && toks[p + 1]?.type === 'ref') { next(); const b = next(); return { k: 'range', r1: Math.min(tk.row, b.row), c1: Math.min(tk.col, b.col), r2: Math.max(tk.row, b.row), c2: Math.max(tk.col, b.col) } }
      return { k: 'ref', row: tk.row, col: tk.col }
    }
    if (tk.type === 'id') {
      // whole column like B:B
      if (peek()?.type === ':' && toks[p + 1]?.type === 'id' && /^[A-Za-z]{1,3}$/.test(tk.v) && /^[A-Za-z]{1,3}$/.test(toks[p + 1].v)) {
        next(); const b = next(); return { k: 'col', c1: Math.min(colIndex(tk.v), colIndex(b.v)), c2: Math.max(colIndex(tk.v), colIndex(b.v)) }
      }
      if (peek()?.type === '(') {
        next()
        const args = []
        if (peek()?.type !== ')') {
          for (;;) {
            if (peek()?.type === ',' ) { args.push({ k: 'missing' }); next(); continue }
            if (peek()?.type === ')') { args.push({ k: 'missing' }); break }
            args.push(expr(0))
            if (peek()?.type === ',') { next(); if (peek()?.type === ')') { args.push({ k: 'missing' }); break } continue }
            break
          }
        }
        expect(')')
        return callSuffix({ k: 'call', name: tk.v.toUpperCase(), args })
      }
      const up = tk.v.toUpperCase()
      if (up === 'TRUE' || up === 'FALSE') return { k: 'bool', v: up === 'TRUE' }
      return { k: 'name', v: tk.v }
    }
    throw new SyntaxError(`Unexpected "${tk.v ?? tk.type}"`)
  }
  function callSuffix(e) {                 // LAMBDA(x, x*2)(21)
    while (peek()?.type === '(' ) {
      next()
      const args = []
      if (peek()?.type !== ')') { args.push(expr(0)); while (peek()?.type === ',') { next(); args.push(expr(0)) } }
      expect(')')
      e = { k: 'lambdaCall', fn: e, args }
    }
    return e
  }
  function arrayConst() {
    const rows = [[]]
    for (;;) {
      const tk = peek()
      if (!tk) throw new SyntaxError('Unclosed { array }')
      if (tk.type === '}') { next(); break }
      if (tk.type === ',') { next(); continue }
      if (tk.type === ';') { next(); rows.push([]); continue }
      const neg = tk.type === 'op' && tk.v === '-' ? (next(), -1) : 1
      const v = next()
      if (v.type === 'num') rows[rows.length - 1].push(neg * v.v)
      else if (v.type === 'str') rows[rows.length - 1].push(v.v)
      else if (v.type === 'id' && /^(true|false)$/i.test(v.v)) rows[rows.length - 1].push(v.v.toUpperCase() === 'TRUE')
      else throw new SyntaxError('Array constants may only contain numbers, text and TRUE/FALSE')
    }
    return { k: 'array', v: rows }
  }
  function expr(minPrec) {
    let left = primary()
    for (;;) {
      const tk = peek()
      if (!tk) break
      if (tk.type === 'op' && tk.v === '%') { next(); left = { k: 'pct', e: left }; continue }
      if (tk.type !== 'op' || !(tk.v in PREC)) break
      const prec = PREC[tk.v]
      if (prec <= minPrec && !(tk.v === '^' && prec === minPrec && false)) break
      next()
      left = { k: 'bin', op: tk.v, a: left, b: expr(prec) }
    }
    return left
  }
  const ast = expr(0)
  if (p < toks.length) throw new SyntaxError(`Unexpected "${toks[p].v ?? toks[p].type}"`)
  return ast
}

// ------------------------------------------------------------------------------------------- coercion
function toNum(v) {
  if (isErr(v)) return v
  if (isDate(v)) return v.v
  if (typeof v === 'number') return v
  if (v == null) return 0
  if (typeof v === 'boolean') return v ? 1 : 0
  if (typeof v === 'string') {
    const lit = parseLiteral(v)
    if (typeof lit === 'number') return lit
    if (isDate(lit)) return lit.v
    return E.VALUE(`"${v}" isn't a number`)
  }
  return E.VALUE()
}
function toStr(v) {
  if (v == null) return ''
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'
  if (isDate(v)) return String(v.v)
  if (typeof v === 'number') return fmtNumber(v)
  return String(v)
}
function toBool(v) {
  if (isErr(v)) return v
  if (typeof v === 'boolean') return v
  if (v == null) return false
  if (isNum(v)) return toNum(v) !== 0
  if (typeof v === 'string') { if (/^true$/i.test(v)) return true; if (/^false$/i.test(v)) return false; return E.VALUE(`"${v}" isn't TRUE/FALSE`) }
  return E.VALUE()
}
const scalar = (v) => (isArr(v) ? v[0]?.[0] ?? null : v)
const as2d = (v) => (isArr(v) ? v : [[v]])
const flat = (v) => (isArr(v) ? v.flat() : [v])
const dims = (v) => (isArr(v) ? [v.length, v[0]?.length ?? 0] : [1, 1])

export function fmtNumber(n) {
  if (!Number.isFinite(n)) return '#NUM!'
  if (Number.isInteger(n)) return String(n)
  const r = Number(n.toPrecision(12))
  return String(r)
}

// --------------------------------------------------------------------------------------------- grid
export class Sheet {
  constructor(rows) {                              // rows: 2-D array of raw strings (row 1 first)
    this.raw = rows.map((r) => r.map((c) => (c == null ? '' : String(c))))
    this.cache = new Map()
    this.evaluating = new Set()
  }
  get nRows() { return this.raw.length }
  get nCols() { return Math.max(0, ...this.raw.map((r) => r.length)) }
  cell(row, col) {
    const key = `${row},${col}`
    if (this.cache.has(key)) return this.cache.get(key)
    const raw = this.raw[row]?.[col] ?? ''
    let value
    if (raw.trim().startsWith('=')) {
      if (this.evaluating.has(key)) return E.REF('Circular reference')
      this.evaluating.add(key)
      try { value = scalar(evaluate(raw, this, { row, col })) } catch (e) { value = e instanceof SyntaxError ? E.NAME(e.message) : E.VALUE(String(e.message || e)) }
      this.evaluating.delete(key)
    } else {
      value = parseLiteral(raw)
    }
    this.cache.set(key, value)
    return value
  }
  range(r1, c1, r2, c2) {
    const out = []
    for (let r = r1; r <= r2; r++) {
      const row = []
      for (let c = c1; c <= c2; c++) row.push(this.cell(r, c))
      out.push(row)
    }
    return out
  }
}

// A full worksheet (the Playground's Spreadsheet tab): formula cells that return arrays SPILL into the cells
// below/right of them, like Excel 365 and Google Sheets. A spill that would cover a non-empty cell (or another
// spill) shows #SPILL! instead. Spilled values are real cell values: other formulas and ranges can read them.
export class GridSheet extends Sheet {
  constructor(rows) {
    super(rows)
    this.anchors = []                               // formula cells, row-major
    this.raw.forEach((r, i) => r.forEach((c, j) => { if (c.trim().startsWith('=')) this.anchors.push([i, j]) }))
    this.spilled = new Map()                        // "r,c" → { value, anchor: "r,c" }
    this.extent = new Map()                         // anchor "r,c" → { rows, cols } of its spill
    this.errors = new Map()                         // "r,c" → hint for error values
    this.speculative = 0                            // >0 while running formulas early to find spills
    this.cycles = 0                                 // circular hits so far (results of a speculative run that hit one aren't kept)
  }
  rawAt(row, col) { return this.raw[row]?.[col] ?? '' }
  cell(row, col) {
    const key = `${row},${col}`
    if (this.cache.has(key)) return this.cache.get(key)
    const raw = this.rawAt(row, col)
    if (raw.trim().startsWith('=')) {
      if (this.evaluating.has(key)) { this.cycles++; return E.REF('Circular reference — this formula depends on its own result') }
      const cyclesBefore = this.cycles
      this.evaluating.add(key)
      let full
      try { full = evaluate(raw, this, { row, col }) } catch (e) { full = e instanceof SyntaxError ? E.NAME(e.message) : E.VALUE(String(e.message || e)) }
      this.evaluating.delete(key)
      // run early (to find spills) while another formula was mid-way: if it touched that formula, try again later
      if (this.speculative && this.cycles > cyclesBefore) return isArr(full) ? scalar(full) : full
      let value = full
      if (isArr(full)) {
        const rows = full.length, cols = full[0]?.length || 0
        if (rows === 0 || cols === 0) value = E.CALC('The formula returned an empty array')
        else if (rows === 1 && cols === 1) value = full[0][0]
        else {
          const blocked = []
          for (let i = 0; i < rows; i++) {
            for (let j = 0; j < cols; j++) {
              if (!i && !j) continue
              const k = `${row + i},${col + j}`
              if (this.rawAt(row + i, col + j).trim() !== '' || this.spilled.has(k)) blocked.push(`${colName(col + j)}${row + i + 1}`)
            }
          }
          if (blocked.length) {
            value = E.SPILL(`The result is ${rows}×${cols} but ${blocked.slice(0, 3).join(', ')}${blocked.length > 3 ? '…' : ''} ${blocked.length === 1 ? 'is' : 'are'} not empty — clear ${blocked.length === 1 ? 'it' : 'them'} to let it spill`)
          } else {
            for (let i = 0; i < rows; i++) {
              for (let j = 0; j < cols; j++) {
                if (i || j) this.spilled.set(`${row + i},${col + j}`, { value: full[i][j], anchor: key })
              }
            }
            this.extent.set(key, { rows, cols })
            value = full[0][0]
          }
        }
      }
      if (value instanceof Lambda) value = E.CALC('A LAMBDA needs to be called, e.g. =LAMBDA(x, x*2)(21)')
      if (isErr(value) && value.hint) this.errors.set(key, value.hint)
      this.cache.set(key, value)
      return value
    }
    if (raw.trim() === '') {
      // an empty cell may be covered by a spill: make sure every formula that could spill here has run
      for (const [r, c] of this.anchors) {
        if (r > row || c > col) continue
        const k = `${r},${c}`
        if (!this.cache.has(k) && !this.evaluating.has(k)) { this.speculative++; try { this.cell(r, c) } finally { this.speculative-- } }
      }
      const hit = this.spilled.get(key)
      if (hit) {
        if (isErr(hit.value) && hit.value.hint) this.errors.set(key, hit.value.hint)
        if (!this.evaluating.size) this.cache.set(key, hit.value)
        return hit.value
      }
      if (!this.evaluating.size) this.cache.set(key, null)
      return null
    }
    const value = parseLiteral(raw)
    this.cache.set(key, value)
    return value
  }
  // Evaluate everything once (so spills are known before rendering).
  computeAll() { for (const [r, c] of this.anchors) this.cell(r, c); return this }
  spillAnchor(row, col) { return this.spilled.get(`${row},${col}`)?.anchor || null }
  errorHint(row, col) {
    const v = this.cell(row, col)
    if (!isErr(v)) return ''
    return this.errors.get(`${row},${col}`) || ERROR_HINTS[v.code] || ''
  }
}

// ------------------------------------------------------------------------------------------ evaluator
export function evaluate(formula, sheet, at = null) {
  const ast = typeof formula === 'string' ? parse(formula) : formula
  return ev(ast, { sheet, scope: new Map(), at })
}

function ev(n, ctx) {
  switch (n.k) {
    case 'num': return n.v
    case 'str': return n.v
    case 'bool': return n.v
    case 'missing': return null
    case 'err': return new XErr(n.code, n.code === '#REF!' ? 'This formula refers to a cell that was deleted' : '')
    case 'array': return n.v.map((r) => [...r])
    case 'ref': return ctx.sheet.cell(n.row, n.col)
    case 'range': return ctx.sheet.range(n.r1, n.c1, n.r2, n.c2)
    case 'col': return ctx.sheet.range(0, n.c1, Math.max(0, ctx.sheet.nRows - 1), n.c2)   // whole column, header included like Excel
    case 'name': {
      for (let s = ctx.scope; s; s = s.parent) { if (s.has?.(n.v.toUpperCase())) return s.get(n.v.toUpperCase()) }
      return E.NAME(`Unknown name "${n.v}" — text needs "quotes"`)
    }
    case 'pct': return lift1(ev(n.e, ctx), (x) => { const v = toNum(x); return isErr(v) ? v : v / 100 })
    case 'unary': return lift1(ev(n.e, ctx), (x) => { const v = toNum(x); return isErr(v) ? v : n.op === '-' ? -v : v })
    case 'bin': return binary(n.op, ev(n.a, ctx), ev(n.b, ctx))
    case 'call': return call(n, ctx)
    case 'lambdaCall': {
      const fn = ev(n.fn, ctx)
      if (!(fn instanceof Lambda)) return E.VALUE('Only a LAMBDA can be called like this')
      return applyLambda(fn, n.args.map((a) => ev(a, ctx)))
    }
    default: return E.VALUE()
  }
}
function lift1(v, f) { return isArr(v) ? v.map((r) => r.map(f)) : f(v) }
function broadcast(a, b, f) {
  if (!isArr(a) && !isArr(b)) return f(a, b)
  const [ra, ca] = dims(a), [rb, cb] = dims(b)
  const R = Math.max(ra, rb), C = Math.max(ca, cb)
  const get = (x, rx, cx, i, j) => {
    if (!isArr(x)) return x
    const ii = rx === 1 ? 0 : i, jj = cx === 1 ? 0 : j
    return ii < rx && jj < cx ? x[ii][jj] : E.NA()
  }
  const out = []
  for (let i = 0; i < R; i++) { const row = []; for (let j = 0; j < C; j++) row.push(f(get(a, ra, ca, i, j), get(b, rb, cb, i, j))); out.push(row) }
  return out
}
function compare(x, y) {
  // Excel: numbers < text < booleans; text compares case-insensitively; blank acts as 0 / "".
  const rank = (v) => (v == null ? -1 : isNum(v) ? 0 : typeof v === 'string' ? 1 : 2)
  if (x == null && y != null) x = typeof y === 'string' ? '' : isNum(y) ? 0 : false
  if (y == null && x != null) y = typeof x === 'string' ? '' : isNum(x) ? 0 : false
  if (x == null && y == null) return 0
  const rx = rank(x), ry = rank(y)
  if (rx !== ry) return rx - ry
  if (rx === 0) return toNum(x) - toNum(y)
  if (rx === 1) return x.toLowerCase() < y.toLowerCase() ? -1 : x.toLowerCase() > y.toLowerCase() ? 1 : 0
  return Number(x) - Number(y)
}
function binary(op, a, b) {
  return broadcast(a, b, (x, y) => {
    if (isErr(x)) return x
    if (isErr(y)) return y
    switch (op) {
      case '&': return toStr(x) + toStr(y)
      case '=': return compare(x, y) === 0
      case '<>': return compare(x, y) !== 0
      case '<': return compare(x, y) < 0
      case '>': return compare(x, y) > 0
      case '<=': return compare(x, y) <= 0
      case '>=': return compare(x, y) >= 0
      default: {
        const u = toNum(x), v = toNum(y)
        if (isErr(u)) return u
        if (isErr(v)) return v
        if (op === '+') return isDate(x) !== isDate(y) ? new DateNum(u + v) : u + v
        if (op === '-') return isDate(x) && !isDate(y) ? new DateNum(u - v) : u - v
        if (op === '*') return u * v
        if (op === '/') return v === 0 ? E.DIV0('Division by zero') : u / v
        if (op === '^') return u ** v
        return E.VALUE()
      }
    }
  })
}

function applyLambda(fn, values) {
  if (values.length !== fn.params.length) return E.VALUE(`This LAMBDA expects ${fn.params.length} argument(s)`)
  const scope = new Map(fn.params.map((p, i) => [p, values[i]]))
  scope.parent = fn.scope
  return ev(fn.body, { ...fn.ctx, scope })
}

// ------------------------------------------------------------------------------------------ criteria
function wildcardRegex(pattern) {
  let re = ''
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i]
    if (c === '~' && i + 1 < pattern.length) { re += pattern[++i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); continue }
    re += c === '*' ? '.*' : c === '?' ? '.' : c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }
  return new RegExp(`^${re}$`, 'i')
}
function criterion(c) {
  if (isErr(c)) return () => false
  if (isNum(c)) return (v) => isNum(v) && toNum(v) === toNum(c)
  if (typeof c === 'boolean') return (v) => v === c
  const s = toStr(c)
  const m = s.match(/^(<=|>=|<>|<|>|=)?(.*)$/s)
  const op = m[1] || '='
  const lit = m[2]
  if (lit === '') return op === '<>' ? (v) => v != null && v !== '' : (v) => v == null || v === ''
  const val = parseLiteral(lit)
  if (isNum(val)) {
    const num = toNum(val)
    return (v) => {
      if (!isNum(v)) return op === '<>'
      const x = toNum(v)
      return { '=': x === num, '<>': x !== num, '<': x < num, '>': x > num, '<=': x <= num, '>=': x >= num }[op]
    }
  }
  if (op === '=' || op === '<>') {
    const re = wildcardRegex(lit)
    return (v) => { const hit = v != null && !isNum(v) && re.test(toStr(v)); return op === '=' ? hit : !hit }
  }
  return (v) => typeof v === 'string' && { '<': v.toLowerCase() < lit.toLowerCase(), '>': v.toLowerCase() > lit.toLowerCase(), '<=': v.toLowerCase() <= lit.toLowerCase(), '>=': v.toLowerCase() >= lit.toLowerCase() }[op]
}
function ifsMask(pairs) {                         // [[range, crit], …] → boolean[] over flattened cells
  let mask = null, size = null
  for (const [range, crit] of pairs) {
    const cells = flat(range)
    if (size != null && cells.length !== size) return E.VALUE('All criteria ranges must be the same size')
    size = cells.length
    const test = criterion(scalar(crit))
    const m = cells.map((v) => test(v))
    mask = mask ? mask.map((x, i) => x && m[i]) : m
  }
  return mask
}

// --------------------------------------------------------------------------------------------- helpers
function numbersFrom(args, { countText = false } = {}) {
  const out = []
  for (const a of args) {
    if (isArr(a)) { for (const v of a.flat()) { if (isErr(v)) return v; if (isNum(v)) out.push(toNum(v)) } }
    else if (isErr(a)) return a
    else if (a == null) continue
    else { const n = toNum(a); if (isErr(n)) { if (countText) continue; return n } out.push(n) }
  }
  return out
}
const mean = (ns) => ns.reduce((s, x) => s + x, 0) / ns.length
const squaredDeviations = (ns) => { const m = mean(ns); return ns.reduce((s, x) => s + (x - m) ** 2, 0) }
function percentile(ns, p) {                      // the "inclusive" method: 0 = smallest, 1 = largest, straight lines between
  if (!ns.length || p < 0 || p > 1) return E.NUM(ns.length ? 'Must be from 0 to 1 (quartiles: 0 to 4)' : 'No numbers')
  const s = [...ns].sort((a, b) => a - b), at = p * (s.length - 1), i = Math.floor(at)
  return i + 1 < s.length ? s[i] + (at - i) * (s[i + 1] - s[i]) : s[i]
}
function kth(arr, k, order) {                     // LARGE and SMALL; k may be a list: LARGE(A1:A9, {1,2,3})
  const ns = numbersFrom([arr])
  if (isErr(ns)) return ns
  const s = [...ns].sort(order)
  return lift1(k, (v) => { const n = toNum(v); return isErr(n) ? n : n >= 1 && n <= s.length ? s[Math.floor(n) - 1] : E.NUM(`k must be between 1 and ${s.length}`) })
}
const roundTo = (x, d) => { const f = 10 ** d; return Math.round((x + Math.sign(x) * Number.EPSILON) * f) / f }
function datePart(v) { const n = toNum(v); return isErr(n) ? n : fromSerial(n) }
function eomonth(serial, months) { const { y, m } = fromSerial(serial); const t = new Date(Date.UTC(y, m - 1 + months + 1, 0)); return toSerial(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()) }
function edate(serial, months) {
  const { y, m, d } = fromSerial(serial)
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate()
  const t = new Date(Date.UTC(y, m - 1 + months, Math.min(d, last)))
  return toSerial(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())
}
const isWeekend = (serial) => { const dow = fromSerial(serial).dow; return dow === 0 || dow === 6 }

export function formatText(value, fmt) {
  const n = toNum(value)
  if (isErr(n)) return toStr(value)
  if (/[ymd]/i.test(fmt) && !/[#0]/.test(fmt)) {
    const { y, m, d, dow } = fromSerial(n)
    return fmt.replace(/yyyy|yy|mmmm|mmm|mm|m|dddd|ddd|dd|d/gi, (tok) => {
      switch (tok.toLowerCase()) {
        case 'yyyy': return String(y)
        case 'yy': return String(y).slice(2)
        case 'mmmm': return MONTHS[m - 1]
        case 'mmm': return MONTHS[m - 1].slice(0, 3)
        case 'mm': return String(m).padStart(2, '0')
        case 'm': return String(m)
        case 'dddd': return DAYS[dow]
        case 'ddd': return DAYS[dow].slice(0, 3)
        case 'dd': return String(d).padStart(2, '0')
        default: return String(d)
      }
    })
  }
  const pct = fmt.includes('%')
  const run = fmt.match(/[#0,]*\.?0*,*/g).find((s) => /[#0]/.test(s)) || '0'
  const core = run.replace(/,+$/, '')                 // each comma at the end divides by 1,000: 0,"k" shows 1234567 as 1235k
  const x = (pct ? n * 100 : n) / 1000 ** (run.length - core.length)
  const decimals = core.includes('.') ? core.split('.')[1].length : 0
  const grouped = core.includes(',')
  let body = Math.abs(roundTo(x, decimals)).toFixed(decimals)
  if (grouped) { const [i, f] = body.split('.'); body = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (f ? `.${f}` : '') }
  const start = fmt.indexOf(run)
  const prefix = fmt.slice(0, start).replace(/"/g, '')
  const suffix = fmt.slice(start + run.length).replace(/"/g, '')
  return (x < 0 ? '-' : '') + prefix + body + suffix
}

// search_mode: 1 first to last (default), -1 last to first; 2 / -2 are binary searches, which find the same item in sorted data
function lookupWithSearch(value, vector, mode, search) {
  const from = argNum(search, 1)
  if (isErr(from)) return from
  if (![1, -1, 2, -2].includes(from)) return E.VALUE('search_mode must be 1, -1, 2 or -2')
  if (from !== -1) return lookupIndex(value, vector, mode)
  const i = lookupIndex(value, [...vector].reverse(), mode)
  return i < 0 ? i : vector.length - 1 - i
}
function lookupIndex(value, vector, mode) {       // mode 0 exact, -1 exact-or-next-smaller, 1 exact-or-next-larger
  const v = scalar(value)
  let best = -1
  for (let i = 0; i < vector.length; i++) {
    const c = vector[i]
    if (c == null || isErr(c)) continue
    if (typeof v === 'string' && typeof c === 'string' && /[*?]/.test(v) && mode === 2) { if (wildcardRegex(v).test(c)) return i; continue }
    const cmp = compare(c, v)
    if (cmp === 0 && (typeof c === typeof v || (isNum(c) && isNum(v)))) return i
    if (mode === -1 && cmp < 0 && (best < 0 || compare(c, vector[best]) > 0)) best = i
    if (mode === 1 && cmp > 0 && (best < 0 || compare(c, vector[best]) < 0)) best = i
  }
  return best
}

// --------------------------------------------------------------------------------------------- functions
const LAZY = new Set(['IF', 'IFS', 'IFERROR', 'IFNA', 'SWITCH', 'LET', 'LAMBDA', 'AND', 'OR', 'CHOOSE', 'ISFORMULA', 'FORMULATEXT'])
const LIFT = new Set(['ABS', 'INT', 'ROUND', 'ROUNDUP', 'ROUNDDOWN', 'MROUND', 'SQRT', 'POWER', 'MOD', 'LEN', 'UPPER', 'LOWER', 'PROPER', 'TRIM',
  'LEFT', 'RIGHT', 'MID', 'FIND', 'SEARCH', 'SUBSTITUTE', 'VALUE', 'TEXT', 'YEAR', 'MONTH', 'DAY', 'WEEKDAY', 'ISNUMBER', 'ISTEXT', 'ISBLANK', 'ISERROR', 'ISNA', 'NOT', 'REPT', 'EOMONTH', 'EDATE'])

function call(n, ctx) {
  const name = n.name
  if (LAZY.has(name)) return lazyCall(name, n.args, ctx)
  const fn = FN[name]
  if (!fn) {                                                     // a LAMBDA named by LET: =LET(f, LAMBDA(x, x*2), f(3))
    for (let s = ctx.scope; s; s = s.parent) {
      const own = s.get?.(name)
      if (own instanceof Lambda) return applyLambda(own, n.args.map((a) => ev(a, ctx)))
    }
    return E.NAME(`Unknown function ${name}()`)
  }
  const args = n.args.map((a) => ev(a, ctx))
  if (LIFT.has(name) && args.some(isArr)) {
    const [R, C] = args.filter(isArr).reduce(([r, c], a) => { const [ra, ca] = dims(a); return [Math.max(r, ra), Math.max(c, ca)] }, [1, 1])
    const out = []
    for (let i = 0; i < R; i++) {
      const row = []
      for (let j = 0; j < C; j++) row.push(fn(...args.map((a) => (isArr(a) ? (a[a.length === 1 ? 0 : i]?.[a[0].length === 1 ? 0 : j] ?? E.NA()) : a))))
      out.push(row)
    }
    return out
  }
  return fn(...args)
}

function lazyCall(name, args, ctx) {
  const val = (i) => (args[i] ? ev(args[i], ctx) : null)
  switch (name) {
    case 'IF': {
      const c = val(0)
      if (isArr(c)) {
        const t = args[1] ? ev(args[1], ctx) : true, f = args[2] ? ev(args[2], ctx) : false
        return broadcast(broadcast(c, t, (cc, tt) => [cc, tt]), f, ([cc, tt], ff) => { const b = toBool(cc); return isErr(b) ? b : b ? tt : ff })
      }
      const b = toBool(scalar(c))
      if (isErr(b)) return b
      return b ? (args[1] ? val(1) : true) : (args[2] && args[2].k !== 'missing' ? val(2) : false)
    }
    case 'IFS': {
      for (let i = 0; i + 1 < args.length; i += 2) { const b = toBool(scalar(val(i))); if (isErr(b)) return b; if (b) return val(i + 1) }
      return E.NA('No IFS condition was TRUE — add TRUE as a final catch-all')
    }
    case 'IFERROR': { const v = val(0); return isArr(v) ? v.map((r) => r.map((x) => (isErr(x) ? scalar(val(1)) : x))) : isErr(v) ? val(1) : v }
    case 'IFNA': { const v = val(0); return isErr(v) && v.code === '#N/A' ? val(1) : v }
    case 'SWITCH': {
      const v = scalar(val(0))
      for (let i = 1; i + 1 < args.length; i += 2) if (compare(v, scalar(val(i))) === 0) return val(i + 1)
      return args.length % 2 === 0 ? val(args.length - 1) : E.NA('No SWITCH value matched')
    }
    case 'AND': case 'OR': {
      const vals = args.map((a) => ev(a, ctx)).flatMap(flat).filter((v) => v != null)
      if (!vals.length) return E.VALUE()
      const bools = vals.map(toBool)
      const bad = bools.find(isErr); if (bad) return bad
      return name === 'AND' ? bools.every(Boolean) : bools.some(Boolean)
    }
    case 'CHOOSE': { const i = toNum(scalar(val(0))); if (isErr(i)) return i; return i >= 1 && i < args.length ? val(Math.floor(i)) : E.VALUE('Index out of range') }
    case 'LET': {
      if (args.length < 3 || args.length % 2 === 0) return E.VALUE('LET needs name, value pairs and a final calculation')
      const scope = new Map(); scope.parent = ctx.scope
      const inner = { ...ctx, scope }
      for (let i = 0; i + 1 < args.length; i += 2) {
        if (args[i].k !== 'name') return E.VALUE('LET names must be plain names like total')
        scope.set(args[i].v.toUpperCase(), ev(args[i + 1], inner))
      }
      return ev(args[args.length - 1], inner)
    }
    case 'ISFORMULA': case 'FORMULATEXT': {                        // look at the cell's text, not its value
      if (args[0]?.k !== 'ref') return E.VALUE(`${name} needs a cell, e.g. ${name}(A2)`)
      const raw = (ctx.sheet.raw[args[0].row]?.[args[0].col] ?? '').trim()
      if (name === 'ISFORMULA') return raw.startsWith('=')
      return raw.startsWith('=') ? raw : E.NA('That cell has no formula')
    }
    case 'LAMBDA': {
      const params = args.slice(0, -1)
      if (params.some((p) => p.k !== 'name')) return E.VALUE('LAMBDA parameters must be names')
      const fn = new Lambda(params.map((p) => p.v.toUpperCase()), args[args.length - 1], ctx.scope)
      fn.ctx = ctx
      return fn
    }
    default: return E.NAME()
  }
}

const num1 = (f) => (x, ...rest) => { const v = toNum(scalar(x)); return isErr(v) ? v : f(v, ...rest) }
const txt1 = (f) => (x, ...rest) => (isErr(x) ? x : f(toStr(scalar(x)), ...rest))
function argNum(v, dflt) { if (v == null) return dflt; const n = toNum(scalar(v)); return n }
const anyErr = (...vs) => vs.find(isErr)

function aggregateIfs(kind, sumRange, pairs) {
  const mask = ifsMask(pairs)
  if (isErr(mask)) return mask
  const vals = sumRange ? flat(sumRange) : null
  if (vals && vals.length !== mask.length) return E.VALUE('The sum/average range must be the same size as the criteria range')
  let sum = 0, count = 0
  mask.forEach((hit, i) => {
    if (!hit) return
    if (kind === 'count') { count++; return }
    const v = vals[i]
    if (isNum(v)) { sum += toNum(v); count++ }
  })
  if (kind === 'count') return count
  if (kind === 'sum') return sum
  if (kind === 'max' || kind === 'min') {
    const hits = mask.map((hit, i) => (hit && isNum(vals[i]) ? toNum(vals[i]) : null)).filter((x) => x != null)
    return hits.length ? (kind === 'max' ? Math.max(...hits) : Math.min(...hits)) : 0
  }
  return count ? sum / count : E.DIV0('No cells matched the criteria')
}

const FN = {
  // math & statistics
  SUM: (...a) => { const ns = numbersFrom(a); return isErr(ns) ? ns : ns.reduce((s, x) => s + x, 0) },
  AVERAGE: (...a) => { const ns = numbersFrom(a); return isErr(ns) ? ns : ns.length ? ns.reduce((s, x) => s + x, 0) / ns.length : E.DIV0('No numbers to average') },
  MIN: (...a) => { const ns = numbersFrom(a); return isErr(ns) ? ns : ns.length ? Math.min(...ns) : 0 },
  MAX: (...a) => { const ns = numbersFrom(a); return isErr(ns) ? ns : ns.length ? Math.max(...ns) : 0 },
  MEDIAN: (...a) => { const ns = numbersFrom(a); if (isErr(ns)) return ns; if (!ns.length) return E.NUM(); const s = [...ns].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 },
  COUNT: (...a) => { return a.flatMap(flat).filter(isNum).length },
  COUNTA: (...a) => { return a.flatMap(flat).filter((v) => v != null && v !== '').length },
  COUNTBLANK: (r) => flat(r).filter((v) => v == null || v === '').length,
  PRODUCT: (...a) => { const ns = numbersFrom(a); return isErr(ns) ? ns : ns.reduce((s, x) => s * x, 1) },
  SUMPRODUCT: (...a) => {
   
    const arrs = a.map(flat)
    if (arrs.some((x) => x.length !== arrs[0].length)) return E.VALUE('SUMPRODUCT arrays must be the same size')
    let s = 0
    for (let i = 0; i < arrs[0].length; i++) s += arrs.reduce((p, arr) => p * (isNum(arr[i]) || typeof arr[i] === 'boolean' ? toNum(arr[i]) : 0), 1)
    return s
  },
  ROUND: (x, d) => { const v = toNum(scalar(x)), n = argNum(d, 0); return anyErr(v, n) || roundTo(v, n) },
  ROUNDUP: (x, d) => { const v = toNum(scalar(x)), n = argNum(d, 0); if (anyErr(v, n)) return anyErr(v, n); const f = 10 ** n; return Math.sign(v) * Math.ceil(Math.abs(v) * f - 1e-9) / f },
  ROUNDDOWN: (x, d) => { const v = toNum(scalar(x)), n = argNum(d, 0); if (anyErr(v, n)) return anyErr(v, n); const f = 10 ** n; return Math.sign(v) * Math.floor(Math.abs(v) * f + 1e-9) / f },
  MROUND: (x, m) => { const v = toNum(scalar(x)), k = toNum(scalar(m)); if (anyErr(v, k)) return anyErr(v, k); if (k === 0) return 0; return roundTo(Math.round(v / k) * k, 10) },
  INT: num1(Math.floor),
  ABS: num1(Math.abs),
  SQRT: num1((v) => (v < 0 ? E.NUM() : Math.sqrt(v))),
  POWER: (x, y) => { const a = toNum(scalar(x)), b = toNum(scalar(y)); return anyErr(a, b) || a ** b },
  MOD: (x, y) => { const a = toNum(scalar(x)), b = toNum(scalar(y)); if (anyErr(a, b)) return anyErr(a, b); return b === 0 ? E.DIV0() : a - b * Math.floor(a / b) },
  // logic & info
  NOT: (x) => { const b = toBool(scalar(x)); return isErr(b) ? b : !b },
  TRUE: () => true,
  FALSE: () => false,
  ISNUMBER: (x) => isNum(scalar(x)),
  ISTEXT: (x) => typeof scalar(x) === 'string',
  ISBLANK: (x) => scalar(x) == null,
  ISERROR: (x) => isErr(scalar(x)),
  ISNA: (x) => isErr(scalar(x)) && scalar(x).code === '#N/A',
  NA: () => E.NA(),
  // text
  LEN: txt1((s) => s.length),
  UPPER: txt1((s) => s.toUpperCase()),
  LOWER: txt1((s) => s.toLowerCase()),
  PROPER: txt1((s) => s.toLowerCase().replace(/(^|[^a-z])([a-z])/g, (_, p, c) => p + c.toUpperCase())),
  TRIM: txt1((s) => s.trim().replace(/ {2,}/g, ' ')),
  // eslint-disable-next-line no-control-regex -- CLEAN removes exactly these control characters
  CLEAN: txt1((s) => s.replace(/[\x00-\x1f]/g, '')),
  LEFT: (x, n) => { if (isErr(x)) return x; const k = argNum(n, 1); return isErr(k) ? k : toStr(scalar(x)).slice(0, k) },
  RIGHT: (x, n) => { if (isErr(x)) return x; const k = argNum(n, 1); return isErr(k) ? k : k === 0 ? '' : toStr(scalar(x)).slice(-k) },
  MID: (x, start, n) => { if (isErr(x)) return x; const s0 = toNum(scalar(start)), k = toNum(scalar(n)); return anyErr(s0, k) || (s0 < 1 ? E.VALUE() : toStr(scalar(x)).substr(s0 - 1, k)) },
  FIND: (needle, hay, start) => { const st = argNum(start, 1); const i = toStr(scalar(hay)).indexOf(toStr(scalar(needle)), st - 1); return i < 0 ? E.VALUE(`"${toStr(scalar(needle))}" not found`) : i + 1 },
  SEARCH: (needle, hay, start) => {
    const st = argNum(start, 1), h = toStr(scalar(hay)), nd = toStr(scalar(needle))
    const re = new RegExp(wildcardRegex(nd).source.slice(1, -1), 'i')
    const m = re.exec(h.slice(st - 1))
    return m ? m.index + st : E.VALUE(`"${nd}" not found`)
  },
  SUBSTITUTE: (x, oldT, newT, nth) => {
    const s = toStr(scalar(x)), o = toStr(scalar(oldT)), nw = toStr(scalar(newT))
    if (!o) return s
    if (nth == null) return s.split(o).join(nw)
    let k = toNum(scalar(nth)), idx = -1
    while (k-- > 0) { idx = s.indexOf(o, idx + 1); if (idx < 0) return s }
    return s.slice(0, idx) + nw + s.slice(idx + o.length)
  },
  REPT: (x, n) => toStr(scalar(x)).repeat(Math.max(0, toNum(scalar(n)) | 0)),
  CONCAT: (...a) => { const vs = a.flatMap(flat); return anyErr(...vs) || vs.map(toStr).join('') },
  CONCATENATE: (...a) => { const vs = a.flatMap(flat); return anyErr(...vs) || vs.map(toStr).join('') },
  TEXTJOIN: (delim, ignoreEmpty, ...a) => { let vs = a.flatMap(flat); const e = anyErr(...vs); if (e) return e; if (toBool(scalar(ignoreEmpty)) === true) vs = vs.filter((v) => v != null && v !== ''); return vs.map(toStr).join(toStr(scalar(delim))) },
  TEXT: (x, fmt) => (isErr(x) ? x : formatText(scalar(x), toStr(scalar(fmt)))),
  VALUE: (x) => { const v = scalar(x); if (isNum(v)) return toNum(v); const n = toNum(toStr(v)); return n },
  SPLIT: (x, delim, byEach, removeEmpty) => {                      // Google Sheets: every character of the delimiter splits
    if (isErr(scalar(x))) return scalar(x)
    const d = toStr(scalar(delim))
    if (!d) return E.VALUE('SPLIT needs a delimiter')
    const each = byEach == null || toBool(scalar(byEach)) === true, drop = removeEmpty == null || toBool(scalar(removeEmpty)) === true
    const parts = toStr(scalar(x)).split(each ? new RegExp(`[${d.replace(/[\\\]^-]/g, '\\$&')}]`) : d)
    const out = (drop ? parts.filter((s) => s !== '') : parts).map((s) => parseLiteral(s) ?? '')
    return out.length ? [out] : E.VALUE('Nothing to split')
  },
  CHAR: num1((n) => (n >= 1 && n <= 255 ? String.fromCharCode(Math.floor(n)) : E.VALUE('CHAR needs a number from 1 to 255'))),
  ARRAYFORMULA: (x) => x,                                          // formulas already work on whole ranges here
  TEXTSPLIT: (x, colDelim, rowDelim) => {
    const s = toStr(scalar(x)), cd = toStr(scalar(colDelim)), rd = rowDelim == null ? null : toStr(scalar(rowDelim))
    const rows = rd ? s.split(rd) : [s]
    const out = rows.map((r) => r.split(cd).map((v) => parseLiteral(v) ?? ''))
    const w = Math.max(...out.map((r) => r.length))
    return out.map((r) => [...r, ...Array(w - r.length).fill(E.NA())])
  },
  // dates
  NOW: () => { const d = new Date(); return new DateNum(toSerial(d.getFullYear(), d.getMonth() + 1, d.getDate()) + (d.getHours() * 60 + d.getMinutes()) / 1440) },
  TODAY: () => { const d = new Date(); return new DateNum(toSerial(d.getFullYear(), d.getMonth() + 1, d.getDate())) },
  DATE: (y, m, d) => { const a = toNum(scalar(y)), b = toNum(scalar(m)), c = toNum(scalar(d)); if (anyErr(a, b, c)) return anyErr(a, b, c); const t = new Date(Date.UTC(a, b - 1, c)); return new DateNum(toSerial(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())) },
  YEAR: (x) => { const p = datePart(scalar(x)); return isErr(p) ? p : p.y },
  MONTH: (x) => { const p = datePart(scalar(x)); return isErr(p) ? p : p.m },
  DAY: (x) => { const p = datePart(scalar(x)); return isErr(p) ? p : p.d },
  WEEKDAY: (x, type) => { const p = datePart(scalar(x)); if (isErr(p)) return p; const t = argNum(type, 1); return t === 2 ? ((p.dow + 6) % 7) + 1 : t === 3 ? (p.dow + 6) % 7 : p.dow + 1 },
  EOMONTH: (x, m) => { const s = toNum(scalar(x)), k = toNum(scalar(m)); return anyErr(s, k) || new DateNum(eomonth(s, Math.trunc(k))) },
  EDATE: (x, m) => { const s = toNum(scalar(x)), k = toNum(scalar(m)); return anyErr(s, k) || new DateNum(edate(s, Math.trunc(k))) },
  DAYS: (end, start) => { const a = toNum(scalar(end)), b = toNum(scalar(start)); return anyErr(a, b) || a - b },
  NETWORKDAYS: (start, end, holidays) => {
    let a = toNum(scalar(start)), b = toNum(scalar(end)); if (anyErr(a, b)) return anyErr(a, b)
    const hol = new Set(holidays == null ? [] : flat(holidays).filter(isNum).map(toNum))
    const sign = a <= b ? 1 : -1; if (sign < 0) [a, b] = [b, a]
    let n = 0
    for (let s = Math.floor(a); s <= b; s++) if (!isWeekend(s) && !hol.has(s)) n++
    return sign * n
  },
  WORKDAY: (start, days, holidays) => {
    let s = toNum(scalar(start)), k = toNum(scalar(days)); if (anyErr(s, k)) return anyErr(s, k)
    const hol = new Set(holidays == null ? [] : flat(holidays).filter(isNum).map(toNum))
    const step = k >= 0 ? 1 : -1
    while (k !== 0) { s += step; if (!isWeekend(s) && !hol.has(s)) k -= step }
    return new DateNum(s)
  },
  DATEDIF: (start, end, unit) => {
    const a = toNum(scalar(start)), b = toNum(scalar(end)); if (anyErr(a, b)) return anyErr(a, b)
    if (b < a) return E.NUM('End date is before start date')
    const p = fromSerial(a), q = fromSerial(b), u = toStr(scalar(unit)).toUpperCase()
    let months = (q.y - p.y) * 12 + (q.m - p.m); if (q.d < p.d) months--
    if (u === 'Y') return Math.floor(months / 12)
    if (u === 'M') return months
    if (u === 'D') return b - a
    return E.NUM('Unit must be "y", "m" or "d"')
  },
  // conditional aggregation
  SUMIF: (range, crit, sumRange) => aggregateIfs('sum', sumRange ?? range, [[range, crit]]),
  COUNTIF: (range, crit) => aggregateIfs('count', null, [[range, crit]]),
  AVERAGEIF: (range, crit, avgRange) => aggregateIfs('avg', avgRange ?? range, [[range, crit]]),
  SUMIFS: (sumRange, ...rest) => { return pairsOrErr(rest, (p) => aggregateIfs('sum', sumRange, p)) },
  COUNTIFS: (...rest) => { return pairsOrErr(rest, (p) => aggregateIfs('count', null, p)) },
  AVERAGEIFS: (avgRange, ...rest) => { return pairsOrErr(rest, (p) => aggregateIfs('avg', avgRange, p)) },
  MAXIFS: (maxRange, ...rest) => { return pairsOrErr(rest, (p) => aggregateIfs('max', maxRange, p)) },
  MINIFS: (minRange, ...rest) => { return pairsOrErr(rest, (p) => aggregateIfs('min', minRange, p)) },
  LARGE: (arr, k) => kth(arr, k, (a, b) => b - a),
  SMALL: (arr, k) => kth(arr, k, (a, b) => a - b),
  'RANK.EQ': (x, ref, order) => {                                  // ties share the best rank; the next rank is skipped
    const ns = numbersFrom([ref]), o = argNum(order, 0)
    return anyErr(ns, o) || lift1(x, (v) => {
      const n = toNum(v)
      if (isErr(n)) return n
      return ns.includes(n) ? 1 + ns.filter((y) => (o === 0 ? y > n : y < n)).length : E.NA(`${toStr(v)} isn't in the list`)
    })
  },
  RANK: (...a) => FN['RANK.EQ'](...a),
  'PERCENTILE.INC': (arr, k) => { const ns = numbersFrom([arr]); return isErr(ns) ? ns : lift1(k, (v) => { const p = toNum(v); return isErr(p) ? p : percentile(ns, p) }) },
  'QUARTILE.INC': (arr, q) => { const ns = numbersFrom([arr]); return isErr(ns) ? ns : lift1(q, (v) => { const n = toNum(v); return isErr(n) ? n : percentile(ns, Math.trunc(n) / 4) }) },
  'STDEV.S': (...a) => { const ns = numbersFrom(a); return isErr(ns) ? ns : ns.length > 1 ? Math.sqrt(squaredDeviations(ns) / (ns.length - 1)) : E.DIV0('STDEV.S needs at least two numbers') },
  'STDEV.P': (...a) => { const ns = numbersFrom(a); return isErr(ns) ? ns : ns.length ? Math.sqrt(squaredDeviations(ns) / ns.length) : E.DIV0('No numbers') },
  CORREL: (xs, ys) => {
    const X = flat(xs), Y = flat(ys), bad = anyErr(...X, ...Y)
    if (bad) return bad
    if (X.length !== Y.length) return E.NA('CORREL needs two ranges of the same size')
    const pairs = X.map((x, i) => [x, Y[i]]).filter((p) => p.every(isNum)).map((p) => p.map(toNum))   // a pair with a blank or text is skipped
    const x = pairs.map((p) => p[0]), y = pairs.map((p) => p[1])
    if (x.every((v) => v === x[0]) || y.every((v) => v === y[0])) return E.DIV0('CORREL needs values that differ')
    const mx = mean(x), my = mean(y)
    return pairs.reduce((s, [a, b]) => s + (a - mx) * (b - my), 0) / Math.sqrt(squaredDeviations(x) * squaredDeviations(y))
  },
  // lookups
  VLOOKUP: (v, table, col, approx) => hvlookup(v, table, col, approx, false),
  HLOOKUP: (v, table, row, approx) => hvlookup(v, table, row, approx, true),
  XLOOKUP: (v, lookArr, retArr, notFound, matchMode, searchMode) => {
    if (isErr(scalar(v))) return scalar(v)
    const L = as2d(lookArr), R = as2d(retArr)
    const vertical = L.length >= L[0].length
    const vec = vertical ? L.map((r) => r[0]) : L[0]
    const mode = argNum(matchMode, 0)
    const i = lookupWithSearch(v, vec, mode, searchMode)
    if (isErr(i)) return i
    if (i < 0) return notFound != null ? notFound : E.NA(`${toStr(scalar(v))} wasn't found`)
    if (vertical) { if (i >= R.length) return E.VALUE('Return array is shorter than the lookup array'); return R[0].length === 1 ? R[i][0] : [R[i]] }
    if (i >= R[0].length) return E.VALUE('Return array is shorter than the lookup array')
    return R.length === 1 ? R[0][i] : R.map((r) => [r[i]])
  },
  XMATCH: (v, arr, matchMode, searchMode) => {
    const A = as2d(arr); const vec = A.length >= A[0].length ? A.map((r) => r[0]) : A[0]
    const i = lookupWithSearch(v, vec, argNum(matchMode, 0), searchMode)
    if (isErr(i)) return i
    return i < 0 ? E.NA(`${toStr(scalar(v))} wasn't found`) : i + 1
  },
  MATCH: (v, arr, type) => {
    const A = as2d(arr); const vec = A.length >= A[0].length ? A.map((r) => r[0]) : A[0]
    const t = argNum(type, 1)
    const i = lookupIndex(v, vec, t === 0 ? 2 : t === 1 ? -1 : 1)
    return i < 0 ? E.NA(`${toStr(scalar(v))} wasn't found`) : i + 1
  },
  INDEX: (arr, row, col) => {
    const A = as2d(arr)
    let r = argNum(row, 1), c = argNum(col, 1)
    if (anyErr(r, c)) return anyErr(r, c)
    if (A.length === 1 && col == null) { c = r; r = 1 }           // INDEX(row_vector, n)
    if (r === 0) return A.map((x) => [x[c - 1]])
    if (c === 0) return [A[r - 1]]
    if (r < 1 || c < 1 || r > A.length || c > A[0].length) return E.REF('Index outside the range')
    return A[r - 1][c - 1]
  },
  ROWS: (a) => dims(a)[0],
  COLUMNS: (a) => dims(a)[1],
  TRANSPOSE: (a) => { const A = as2d(a); return A[0].map((_, j) => A.map((r) => r[j])) },
  // dynamic arrays
  FILTER: (arr, include, ifEmpty) => {
    const A = as2d(arr), I = as2d(include)
    const byRow = I.length === A.length && I[0].length === 1
    const byCol = !byRow && I.length === 1 && I[0].length === A[0].length
    if (!byRow && !byCol) return E.VALUE('FILTER condition must match the rows (or columns) of the array')
    const keep = (byRow ? I.map((r) => r[0]) : I[0]).map((x) => { const b = toBool(x); return isErr(b) ? false : b })
    const out = byRow ? A.filter((_, i) => keep[i]) : A.map((r) => r.filter((_, j) => keep[j]))
    if (!out.length || !out[0].length) return ifEmpty != null ? ifEmpty : E.CALC('Nothing matched (empty result)')
    return out
  },
  SORT: (arr, index, order, byCol) => {
    const A = as2d(arr).map((r) => [...r])
    const k = argNum(index, 1) - 1, o = argNum(order, 1)
    if (typeof scalar(order) === 'boolean' || (o !== 1 && o !== -1)) return E.VALUE('This sheet uses Excel\'s order: 1 = ascending, -1 = descending (TRUE/FALSE is Google Sheets)')
    if (toBool(scalar(byCol)) === true) return FN.TRANSPOSE(FN.SORT(FN.TRANSPOSE(A), index, order))
    return A.sort((x, y) => o * compare(x[k], y[k]))
  },
  SORTBY: (arr, ...rest) => {
   
    const A = as2d(arr)
    const keys = []
    for (let i = 0; i < rest.length; i += 2) keys.push([flat(rest[i]), argNum(rest[i + 1], 1)])
    if (keys.some(([k]) => k.length !== A.length)) return E.VALUE('SORTBY arrays must have one value per row')
    const idx = A.map((_, i) => i).sort((x, y) => { for (const [k, o] of keys) { const c = compare(k[x], k[y]); if (c) return o * c } return x - y })
    return idx.map((i) => A[i])
  },
  UNIQUE: (arr, byCol, exactlyOnce) => {
    const cols = toBool(scalar(byCol)), once = toBool(scalar(exactlyOnce))
    if (anyErr(cols, once)) return anyErr(cols, once)
    if (cols) { const u = FN.UNIQUE(FN.TRANSPOSE(as2d(arr)), false, once); return isErr(u) ? u : FN.TRANSPOSE(u) }
    const groups = new Map()
    for (const r of as2d(arr)) {
      const key = JSON.stringify(r.map((v) => (typeof v === 'string' ? v.toLowerCase() : isDate(v) ? v.v : v)))
      const g = groups.get(key)
      if (g) g.n++
      else groups.set(key, { r, n: 1 })
    }
    const out = [...groups.values()].filter((g) => !once || g.n === 1).map((g) => g.r)
    return out.length ? out : E.CALC('No value appears exactly once')
  },
  SEQUENCE: (rows, cols, start, step) => {
    const R = argNum(rows, 1), C = argNum(cols, 1), s = argNum(start, 1), st = argNum(step, 1)
    if (anyErr(R, C, s, st)) return anyErr(R, C, s, st)
    if (R * C > 10000) return E.NUM('SEQUENCE too large for this playground')
    return Array.from({ length: R }, (_, i) => Array.from({ length: C }, (__, j) => s + st * (i * C + j)))
  },
  TAKE: (arr, rows, cols) => { let A = as2d(arr); const r = argNum(rows, A.length), c = argNum(cols, A[0].length); A = r >= 0 ? A.slice(0, r) : A.slice(r); return A.map((x) => (c >= 0 ? x.slice(0, c) : x.slice(c))) },
  CHOOSECOLS: (arr, ...cs) => {
    const A = as2d(arr), cols = []
    for (const c of cs.flatMap(flat)) { const n = toNum(c); if (isErr(n)) return n; const i = n < 0 ? A[0].length + n : n - 1; if (i < 0 || i >= A[0].length) return E.VALUE(`Column ${n} is outside the array`); cols.push(i) }
    return A.map((r) => cols.map((i) => r[i]))
  },
  VSTACK: (...a) => { return a.flatMap(as2d) },
  HSTACK: (...a) => {
    const parts = a.map(as2d); const rows = Math.max(...parts.map((p) => p.length))
    return Array.from({ length: rows }, (_, i) => parts.flatMap((p) => (p[i] ? p[i] : Array(p[0].length).fill(E.NA('HSTACK pads shorter arrays with #N/A')))))
  },
  DROP: (arr, rows, cols) => {
    let A = as2d(arr); const r = argNum(rows, 0), c = argNum(cols, 0)
    if (anyErr(r, c)) return anyErr(r, c)
    A = r >= 0 ? A.slice(r) : A.slice(0, r)
    A = A.map((x) => (c >= 0 ? x.slice(c) : x.slice(0, c)))
    return A.length && A[0].length ? A : E.CALC('DROP removed everything')
  },
  CHOOSEROWS: (arr, ...rs) => {
    const A = as2d(arr)
    const out = []
    for (const r of rs.flatMap(flat)) { const n = toNum(r); if (isErr(n)) return n; const i = n < 0 ? A.length + n : n - 1; if (i < 0 || i >= A.length) return E.VALUE(`Row ${n} is outside the array`); out.push(A[i]) }
    return out
  },
  MAP: (...a) => {
    const fn = a[a.length - 1], arrs = a.slice(0, -1).map(as2d)
    if (!(fn instanceof Lambda) || !arrs.length) return E.VALUE('MAP needs a LAMBDA')
    const R = Math.max(...arrs.map((x) => x.length)), C = Math.max(...arrs.map((x) => x[0].length))
    return Array.from({ length: R }, (_, i) => Array.from({ length: C }, (__, j) => scalar(applyLambda(fn, arrs.map((x) => {
      const v = x[i]?.[j]
      return v === undefined ? E.NA() : v
    })))))
  },
  BYROW: (arr, fn) => (fn instanceof Lambda ? as2d(arr).map((r) => [scalar(applyLambda(fn, [[r]]))]) : E.VALUE('BYROW needs a LAMBDA')),
  BYCOL: (arr, fn) => (fn instanceof Lambda ? [as2d(arr)[0].map((_, j) => scalar(applyLambda(fn, [as2d(arr).map((r) => [r[j]])])))] : E.VALUE('BYCOL needs a LAMBDA')),
  // finance
  PMT: (rate, nper, pv, fv, type) => {
    const r = toNum(scalar(rate)), n = toNum(scalar(nper)), p = toNum(scalar(pv)), f = argNum(fv, 0), t = argNum(type, 0)
    if (anyErr(r, n, p, f, t)) return anyErr(r, n, p, f, t)
    if (r === 0) return -(p + f) / n
    const k = (1 + r) ** n
    return -(r * (p * k + f)) / ((1 + r * t) * (k - 1))
  },
  FV: (rate, nper, pmt, pv, type) => {
    const r = toNum(scalar(rate)), n = toNum(scalar(nper)), m = toNum(scalar(pmt)), p = argNum(pv, 0), t = argNum(type, 0)
    if (anyErr(r, n, m, p, t)) return anyErr(r, n, m, p, t)
    if (r === 0) return -(p + m * n)
    const k = (1 + r) ** n
    return -(p * k + m * (1 + r * t) * (k - 1) / r)
  },
  IRR: (vals) => {
    const ns = numbersFrom([vals])
    if (isErr(ns)) return ns
    if (!ns.some((v) => v > 0) || !ns.some((v) => v < 0)) return E.NUM('IRR needs at least one negative and one positive cash flow')
    const npv = (r) => ns.reduce((s, v, i) => s + v / (1 + r) ** i, 0)
    let lo = -0.99, hi = 10
    if (npv(lo) * npv(hi) > 0) return E.NUM('No rate found')
    for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (npv(lo) * npv(mid) <= 0) hi = mid; else lo = mid }
    return (lo + hi) / 2
  },
  NPV: (rate, ...vals) => { const r = toNum(scalar(rate)); const ns = numbersFrom(vals); if (anyErr(r) || isErr(ns)) return anyErr(r) || ns; return ns.reduce((s, v, i) => s + v / (1 + r) ** (i + 1), 0) },
}
function pairsOrErr(rest, f) {
  if (rest.length % 2) return E.VALUE('Criteria must come in range, criterion pairs')
  const pairs = []
  for (let i = 0; i < rest.length; i += 2) pairs.push([rest[i], rest[i + 1]])
  return f(pairs)
}
function hvlookup(v, table, idx, approx, horizontal) {
  if (isErr(scalar(v))) return scalar(v)
  let T = as2d(table)
  if (horizontal) T = T[0].map((_, j) => T.map((r) => r[j]))
  const k = toNum(scalar(idx))
  if (isErr(k)) return k
  if (k < 1) return E.VALUE('Column index must be at least 1')
  if (k > T[0].length) return E.REF(`The table only has ${T[0].length} column(s)`)
  const exact = approx != null && toBool(scalar(approx)) === false
  const vec = T.map((r) => r[0])
  let i
  if (exact) i = lookupIndex(v, vec, 2)
  else { i = -1; for (let j = 0; j < vec.length; j++) { if (vec[j] == null) continue; if (compare(vec[j], scalar(v)) <= 0) i = j; else break } }
  return i < 0 ? E.NA(`${toStr(scalar(v))} wasn't found`) : T[i][k - 1]
}

export const FUNCTIONS = Object.keys(FN).concat([...LAZY]).sort()

// -------------------------------------------------------------------------------------------- display
export function display(v) {
  if (v instanceof Lambda) return 'LAMBDA(…) — call it, e.g. =LAMBDA(x, x*2)(21)'
  if (isErr(v)) return v.code
  if (isDate(v)) return formatText(v, 'yyyy-mm-dd')
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'
  if (typeof v === 'number') return fmtNumber(v)
  if (v == null) return ''
  return String(v)
}

// Evaluate a formula against a sheet; never throws. Returns {kind:'scalar'|'array'|'error', …}.
export function run(formula, sheet) {
  try {
    const v = evaluate(formula, sheet)
    if (isArr(v)) {
      if (v.length === 1 && v[0].length === 1) return run1(v[0][0])
      return { kind: 'array', rows: v.map((r) => r.map((x) => ({ text: display(x), error: isErr(x) }))), size: `${v.length}×${v[0].length}` }
    }
    return run1(v)
  } catch (e) {
    return { kind: 'error', text: '#NAME?', hint: e instanceof SyntaxError ? e.message : String(e.message || e) }
  }
}
function run1(v) {
  if (isErr(v)) return { kind: 'error', text: v.code, hint: v.hint || ERROR_HINTS[v.code] || '' }
  return { kind: 'scalar', text: display(v), type: isDate(v) ? 'date' : typeof v }
}
const ERROR_HINTS = {
  '#N/A': 'A lookup or match found nothing.',
  '#VALUE!': 'An argument has the wrong type (e.g. text where a number is needed).',
  '#REF!': 'A reference points outside the data (e.g. column index too large).',
  '#DIV/0!': 'Division by zero or an average of no numbers.',
  '#NAME?': 'Unknown function or name — check spelling and put text in "quotes".',
  '#NUM!': 'Invalid numeric value.',
  '#CALC!': 'The calculation produced an empty result.',
}
