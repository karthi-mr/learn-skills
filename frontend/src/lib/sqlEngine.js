// Shared by the browser worker (sqlWorker.js) and the Node tests (sql.test.mjs): reset a PGlite database to a
// dataset, run a learner's script, turn results into plain display tables, and compare a challenge answer.
import { DATASETS, SESSION_SQL } from './sqlDatasets.js'

const MAX_ROWS = 500

// Postgres type OIDs we format specially
const DATE = 1082
const TIMESTAMP = 1114

// PGlite would read these in the viewer's own time zone; keep PostgreSQL's text (without fractions of a second)
const timestampText = (v) => v.replace(/\.\d+/g, '')
const ROWS = { rowMode: 'array', parsers: { [TIMESTAMP]: timestampText, 1115: timestampText } }   // 1115 = timestamp[]

const pad = (n) => String(n).padStart(2, '0')

function formatDate(d, oid) {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return String(d)
  const ymd = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
  if (oid === DATE) return ymd
  const hms = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`
  return oid === TIMESTAMP ? `${ymd} ${hms}` : `${ymd} ${hms}+00`
}

const JSON_TYPES = new Set([114, 3802])   // json, jsonb

export function formatValue(v, oid) {
  if (v === null || v === undefined) return null
  if (JSON_TYPES.has(oid)) return JSON.stringify(v)
  if (v instanceof Date) return formatDate(v, oid)
  if (Array.isArray(v)) return `{${v.map((x) => (x === null ? 'NULL' : typeof x === 'object' ? JSON.stringify(x) : String(x))).join(',')}}`
  if (typeof v === 'object') return JSON.stringify(v)
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  return String(v)
}

/** Put the database back to a clean copy of the dataset (learner scripts can change anything). */
export async function resetDb(db, dataset = 'shop') {
  try { await db.exec('ROLLBACK') } catch { /* no open transaction */ }
  await db.exec('RESET ROLE; RESET ALL; DISCARD TEMP;')      // temporary tables live outside the schemas dropped below
  const roles = await db.query("SELECT rolname FROM pg_roles WHERE rolname NOT LIKE 'pg\\_%' AND rolname <> current_user")
  let drop = 'DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public; GRANT ALL ON SCHEMA public TO public;'
  for (const { rolname } of roles.rows) {
    const r = `"${rolname.replace(/"/g, '""')}"`
    drop += ` DROP OWNED BY ${r} CASCADE; DROP ROLE ${r};`
  }
  // other schemas a lesson may have created
  const schemas = await db.query("SELECT nspname FROM pg_namespace WHERE nspname NOT IN ('public','information_schema') AND nspname NOT LIKE 'pg\\_%'")
  for (const { nspname } of schemas.rows) drop += ` DROP SCHEMA "${nspname.replace(/"/g, '""')}" CASCADE;`
  await db.exec(drop)
  await db.exec(SESSION_SQL + (DATASETS[dataset]?.sql || ''))
}

/**
 * Split a script into statements like psql does: semicolons outside quotes ('…', "…"), dollar-quoted bodies
 * ($$…$$, $fn$…$fn$) and comments. Returns [{ text, start }] (start = offset in the script).
 */
export function splitSql(sql) {
  const out = []
  let start = 0
  let i = 0
  const push = (end) => {
    const text = sql.slice(start, end)
    if (text.replace(/--[^\n]*|\/\*[\s\S]*?\*\//g, '').trim()) out.push({ text, start })
  }
  while (i < sql.length) {
    const c = sql[i]
    const next = sql[i + 1]
    if (c === '-' && next === '-') { const nl = sql.indexOf('\n', i); i = nl < 0 ? sql.length : nl; continue }
    if (c === '/' && next === '*') { const e = sql.indexOf('*/', i + 2); i = e < 0 ? sql.length : e + 2; continue }
    if (c === "'" || c === '"') {
      let j = i + 1
      while (j < sql.length) {
        if (sql[j] === c && sql[j + 1] === c) { j += 2; continue }   // '' escape
        if (sql[j] === c) break
        j++
      }
      i = j + 1
      continue
    }
    if (c === '$') {
      const m = /^\$[A-Za-z_]*\$/.exec(sql.slice(i))
      if (m) { const e = sql.indexOf(m[0], i + m[0].length); i = e < 0 ? sql.length : e + m[0].length; continue }
    }
    if (c === ';') { push(i + 1); start = i + 1 }
    i++
  }
  push(sql.length)
  return out
}

const commandOf = (text) => {
  const words = text.replace(/--[^\n]*|\/\*[\s\S]*?\*\//g, ' ').trim().split(/\s+/)
  const w = (words[0] || '').toUpperCase().replace(/[^A-Z]/g, '')
  if (['CREATE', 'DROP', 'ALTER'].includes(w)) {
    const what = words.slice(1, 3).join(' ').toUpperCase().replace(/^(OR REPLACE|UNIQUE|TEMP|TEMPORARY|MATERIALIZED)\s+/, '')
    return `${w} ${what.split(/\s+/)[0]}`
  }
  return w
}

/**
 * Run a script statement by statement on one session (so BEGIN … COMMIT works across statements).
 * Stops at the first error. Returns { results, error, ms }; each result is a display table or a command status.
 */
export async function runScript(db, sql) {
  const t0 = Date.now()
  const results = []
  const statements = splitSql(sql)
  for (let n = 0; n < statements.length; n++) {
    const { text, start } = statements[n]
    try {
      const out = await db.exec(text, ROWS)
      const r = out[out.length - 1] || { fields: [], rows: [] }
      const columns = r.fields.map((f) => f.name)
      const command = commandOf(text)
      if (!columns.length) {
        results.push({ command, columns: [], rows: [], affected: r.affectedRows ?? 0 })
        continue
      }
      const rows = r.rows.slice(0, MAX_ROWS).map((row) => row.map((v, i) => formatValue(v, r.fields[i].dataTypeID)))
      results.push({ command, columns, rows, total: r.rows.length, truncated: r.rows.length > MAX_ROWS })
    } catch (e) {
      const error = describeError(e, sql, start)
      error.statement = n + 1
      return { results, error, ms: Date.now() - t0 }
    }
  }
  return { results, error: null, ms: Date.now() - t0 }
}

export function describeError(e, sql, offset = 0) {
  const out = { message: e?.message || String(e) }
  if (e?.code) out.code = e.code
  if (e?.hint) out.hint = e.hint
  if (e?.detail) out.detail = e.detail
  const pos = Number(e?.position)
  if (pos > 0 && sql) {
    const abs = offset + pos - 1                       // index of the failing character in the whole script
    const before = sql.slice(0, abs)
    out.line = before.split('\n').length
    out.col = abs - before.lastIndexOf('\n')
  }
  return out
}

// ---------------------------------------------------------------------------- checking as you type
// Like VS Code with a database connected: every statement is checked against the real database, without running it.
// Queries (SELECT, INSERT, UPDATE, DELETE…) are planned with EXPLAIN — PostgreSQL parses them and looks up every
// table, column and function, but runs nothing. Schema changes (CREATE TABLE, ALTER, DROP…) run, so the statements
// after them see the new tables — inside a transaction that is always rolled back, so nothing changes. Stops at the
// first error, like a run; a statement it can't check safely (DO, CALL, COPY…) ends the check, so nothing after it
// is reported wrongly.
const PLANNED = new Set(['SELECT', 'WITH', 'INSERT', 'UPDATE', 'DELETE', 'VALUES', 'TABLE', 'MERGE'])
const SCHEMA = new Set(['CREATE', 'ALTER', 'DROP', 'TRUNCATE', 'COMMENT'])
const SKIPPED = new Set(['BEGIN', 'START', 'COMMIT', 'END', 'ROLLBACK', 'ABORT', 'SAVEPOINT', 'RELEASE', 'SHOW', 'EXPLAIN', 'ANALYZE', 'VACUUM', 'CHECKPOINT', 'LISTEN', 'NOTIFY', 'UNLISTEN', 'DISCARD', 'DEALLOCATE'])
const bare = (text) => text.replace(/--[^\n]*|\/\*[\s\S]*?\*\//g, ' ').trim()
const SAVEPOINT = 'sf_check_as_you_type'

/** Problems in `sql` ([{ line, col, message, code, hint }], at most one) — nothing in the database changes. */
export async function checkScript(db, sql) {
  const statements = splitSql(sql)
  if (!statements.length) return []
  let inBlock = true                                   // the session may be inside your own BEGIN … (not committed yet)
  try { await db.exec(`SAVEPOINT ${SAVEPOINT}`) } catch (e) {
    if (e?.code !== '25P01') return []                 // your transaction failed earlier: nothing can be checked now
    inBlock = false
    await db.exec('BEGIN')
  }
  try {
    for (const { text, start } of statements) {
      const plain = bare(text)
      const word = (plain.split(/\s+/)[0] || '').toUpperCase().replace(/[^A-Z]/g, '')
      if (SKIPPED.has(word)) continue
      let sent = text
      let offset = start
      if (word === 'SET' || word === 'RESET') {
        if (/^\s*(SET|RESET)\s+(SESSION\s+)?(search_path|role|session_authorization)\b/i.test(plain)) break   // changes what names mean
        continue
      }
      if (PLANNED.has(word)) {
        if (word === 'SELECT' && /^select\b[\s\S]*?\binto\s+(?!strict\b)/i.test(plain) && !/\binsert\s+into\b/i.test(plain)) break   // SELECT … INTO new_table
        sent = `EXPLAIN ${text}`
        offset = start - 'EXPLAIN '.length
      } else if (SCHEMA.has(word)) {
        // CREATE TABLE … AS SELECT / CREATE MATERIALIZED VIEW: create it empty — the query is checked, not run
        // (a query must follow AS: GENERATED ALWAYS AS IDENTITY and AS (price * 2) STORED are ordinary columns)
        if (/^create\s+(?:(?:global\s+|local\s+)?(?:temp|temporary|unlogged)\s+)?(?:table|materialized\s+view)\b[\s\S]*?\bas\s*[\s(]\s*(?:select|with|values|table)\b/i.test(plain)) {
          sent = `${text.replace(/;\s*$/, '').replace(/\bwith\s+(no\s+)?data\s*$/i, '')}\nWITH NO DATA`
        }
      } else break                                     // DO, CALL, COPY, PREPARE, GRANT…: stop here
      try {
        await db.exec(sent)
      } catch (e) {
        const err = describeError(e, sql, offset)
        if (!err.line) {                               // no position: the statement's first line
          const lead = text.length - text.trimStart().length
          const at = start + lead
          err.line = sql.slice(0, at).split('\n').length
          err.col = at - sql.lastIndexOf('\n', at - 1)
        }
        return [{ line: err.line, col: err.col, message: err.message, code: err.code, hint: err.hint }]
      }
    }
    return []
  } finally {
    try {
      if (inBlock) { await db.exec(`ROLLBACK TO SAVEPOINT ${SAVEPOINT}`); await db.exec(`RELEASE SAVEPOINT ${SAVEPOINT}`) } else await db.exec('ROLLBACK')
    } catch { /* already ended */ }
  }
}

/** The last result that returned rows: what a challenge answer is judged on. */
export const lastTable = (results) => [...results].reverse().find((r) => r.columns.length) || null

// numbers compare by value, so 39 and 39.00 are equal
const norm = (v) => (v !== null && /^-?\d+(\.\d+)?$/.test(v) ? String(Number(v)) : v)
const key = (row) => JSON.stringify(row.map(norm))

/** Compare a learner's table with the expected one. Column names are ignored (aliases are fine). */
export function compareTables(expected, actual, ordered = false) {
  if (!actual) return { ok: false, message: 'Your query didn’t return a table — end with a SELECT (or RETURNING).' }
  if (actual.columns.length !== expected.columns.length) {
    return { ok: false, message: `Expected ${expected.columns.length} column${expected.columns.length === 1 ? '' : 's'} (${expected.columns.join(', ')}), you returned ${actual.columns.length}.` }
  }
  if (actual.rows.length !== expected.rows.length) {
    return { ok: false, message: `Expected ${expected.rows.length} row${expected.rows.length === 1 ? '' : 's'}, you returned ${actual.rows.length}.` }
  }
  const a = actual.rows.map(key)
  const e = expected.rows.map(key)
  if (ordered) {
    if (a.every((k, i) => k === e[i])) return { ok: true, message: 'Correct! 🎉' }
    if ([...a].sort().join('\n') === [...e].sort().join('\n')) return { ok: false, message: 'Right rows, wrong order — check your ORDER BY.' }
  } else if ([...a].sort().join('\n') === [...e].sort().join('\n')) {
    return { ok: true, message: 'Correct! 🎉' }
  }
  const missing = e.filter((k) => !a.includes(k)).length
  return { ok: false, message: `Same shape, different values — ${missing} expected row${missing === 1 ? ' is' : 's are'} missing from your result.` }
}

const TRACE_ROWS = 10      // rows shown per table / result in the step-through
const TRACE_TABLES = 4     // tables shown per statement (the ones it names)
const TRACE_STEPS = 100
const quoteIdent = (name) => `"${name.replace(/"/g, '""')}"`
const rowsOf = (r) => r.rows.map((row) => row.map((v, i) => (v == null ? null : formatValue(v, r.fields[i].dataTypeID))))

/** The line a statement starts on (after leading blank lines and comments). */
export function statementLine(sql, start) {
  const lead = /^(?:\s|--[^\n]*|\/\*[\s\S]*?\*\/)*/.exec(sql.slice(start))[0].length
  return sql.slice(0, start + lead).split('\n').length
}

/** The tables of the public schema that a statement names (as a word, quoted or not). */
export function tablesNamed(text, tables) {
  const plain = text.replace(/--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'/g, ' ').toLowerCase()
  return tables.filter((t) => new RegExp(`(^|[^a-z0-9_"])"?${t.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"?($|[^a-z0-9_"])`).test(plain))
}

/**
 * The step-through visualizer for SQL: run the script one statement at a time and, after each, record its result
 * (rows, or how many rows it changed) and the tables it names as they are now — in the visualizer's step format.
 */
export async function traceScript(db, sql) {
  const steps = []
  const numbers = new Map()             // table / result → 1, 2, 3… (the same in every step)
  const idFor = (name) => { if (!numbers.has(name)) numbers.set(name, numbers.size + 1); return numbers.get(name) }
  const statements = splitSql(sql)
  for (let n = 0; n < statements.length && n < TRACE_STEPS; n++) {
    const { text, start } = statements[n]
    const line = statementLine(sql, start)
    const frame = { name: `Statement ${n + 1} of ${statements.length}`, plain: 1, line, vars: [] }
    const step = { event: 'line', line, file: 'query.sql', frames: [frame], heap: {}, out: 0 }
    steps.push(step)
    let r
    try {
      const out = await db.exec(text, ROWS)
      r = out[out.length - 1] || { fields: [], rows: [] }
    } catch (e) {
      step.exc = describeError(e, sql, start).message
      return { steps, stdout: '', error: null, stopped: null, entry: 'query.sql' }
    }
    const command = commandOf(text)
    frame.vars.push(['command', { p: command }])
    if (r.fields.length) {
      const id = idFor('(result)')
      step.heap[id] = { type: `result · ${r.rows.length} row${r.rows.length === 1 ? '' : 's'}`, columns: r.fields.map((f) => f.name),
        rows: rowsOf({ ...r, rows: r.rows.slice(0, TRACE_ROWS) }), more: Math.max(0, r.rows.length - TRACE_ROWS) }
      frame.vars.push(['result', { r: id }])
    } else if (r.affectedRows != null && /^(INSERT|UPDATE|DELETE|MERGE)$/.test(command)) {
      frame.vars.push(['rows changed', { p: String(r.affectedRows) }])
    }
    let tables = []
    try {
      tables = (await db.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1")).rows.map((t) => t.table_name)
    } catch { /* an aborted transaction: no tables to show */ }
    for (const name of tablesNamed(text, tables).slice(0, TRACE_TABLES)) {
      try {
        const q = quoteIdent(name)
        const count = Number((await db.query(`SELECT count(*) AS n FROM ${q}`)).rows[0].n)
        let rows
        try { rows = await db.query(`SELECT * FROM ${q} ORDER BY 1 LIMIT ${TRACE_ROWS}`, [], ROWS) } catch { rows = await db.query(`SELECT * FROM ${q} LIMIT ${TRACE_ROWS}`, [], ROWS) }
        const id = idFor(name)
        step.heap[id] = { type: `table ${name} · ${count} row${count === 1 ? '' : 's'}`, columns: rows.fields.map((f) => f.name), rows: rowsOf(rows), more: Math.max(0, count - TRACE_ROWS) }
        frame.vars.push([name, { r: id }])
      } catch { /* dropped by this statement */ }
    }
  }
  const stopped = statements.length > TRACE_STEPS ? `Stopped after ${TRACE_STEPS} statements — the visualizer is for short scripts.` : null
  return { steps, stdout: '', error: null, stopped, entry: 'query.sql' }
}
