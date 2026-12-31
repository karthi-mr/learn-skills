import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import CodeEditor from '../CodeEditor'
import { sqlErrorProblems } from '../../lib/problems'
import EditorSettingsButton from '../EditorSettings'
import { motion } from 'framer-motion'
import { CheckCircle2, Database, Eye, EyeOff, Footprints, Lightbulb, Loader2, Play, RotateCcw, Target, XCircle } from 'lucide-react'
import { highlight } from '../CodeBlock'
import Markdown from '../Markdown'
import { lessonSession } from '../../lib/sqlClient'
import { compareTables, lastTable } from '../../lib/sqlEngine'
import { SHOP_SCHEMA } from '../../lib/sqlDatasets'
import { OpenInPlayground } from '../../playground/HandoffBanner'

const Visualizer = lazy(() => import('./Visualizer'))

/* ---------------------------------------------------------------- shared bits */

export function useSessionState(session) {
  const [state, setState] = useState(session.state)
  useEffect(() => session.onState(setState), [session])
  return state
}

export function ResultTable({ table, compact = false }) {
  if (table.columns.length === 1 && table.columns[0] === 'QUERY PLAN') {
    return <pre className="sql-plan">{table.rows.map((r) => r[0]).join('\n')}</pre>
  }
  return (
    <div className={`sql-table-wrap ${compact ? 'compact' : ''}`}>
      <table className="sql-table">
        <thead><tr>{table.columns.map((c, i) => <th key={i}>{c}</th>)}</tr></thead>
        <tbody>
          {table.rows.map((row, i) => (
            <tr key={i}>{row.map((v, j) => <td key={j} className={v === null ? 'null' : /^-?\d+(\.\d+)?$/.test(v) ? 'num' : ''}>{v === null ? 'NULL' : v}</td>)}</tr>
          ))}
        </tbody>
      </table>
      <div className="sql-rowcount muted small">
        {table.total === 0 ? '(0 rows)' : `${table.total} row${table.total === 1 ? '' : 's'}`}{table.truncated ? ` — showing the first ${table.rows.length}` : ''}
      </div>
    </div>
  )
}

export function SqlError({ error }) {
  return (
    <div className="sql-error">
      <XCircle size={16} />
      <div>
        <strong>ERROR:</strong> {error.message}
        {error.statement && <span className="muted small"> — statement {error.statement}{error.line ? `, line ${error.line}, column ${error.col}` : ''}</span>}
        {error.detail && <div className="small">DETAIL: {error.detail}</div>}
        {error.hint && <div className="small">HINT: {error.hint}</div>}
      </div>
    </div>
  )
}

const status = (r) => {
  if (['INSERT', 'UPDATE', 'DELETE', 'MERGE'].includes(r.command)) return `${r.command} ${r.affected}`
  return r.command || 'OK'
}

export function ResultList({ out }) {
  if (!out) return null
  const tables = out.results.filter((r) => r.columns.length)
  const commands = out.results.filter((r) => !r.columns.length)
  return (
    <motion.div className="sql-out" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
      {commands.length > 0 && (
        <div className="sql-commands">{commands.map((r, i) => <span key={i} className="sql-cmd">✓ {status(r)}</span>)}</div>
      )}
      {tables.map((t, i) => (
        <div key={i}>
          {tables.length > 1 && <div className="muted small sql-result-label">Result {i + 1} · {t.command}</div>}
          <ResultTable table={t} />
        </div>
      ))}
      {out.error && <SqlError error={out.error} />}
      {!out.error && !out.results.length && <div className="muted small">(nothing to run)</div>}
    </motion.div>
  )
}

/** `-- @db none` / `-- @title …` lines at the top of a block configure it; they're hidden from the editor. */
export function parseMeta(source) {
  const lines = source.replace(/\n$/, '').split('\n')
  const meta = { db: 'shop', title: '' }
  while (lines.length && /^--\s*@\w+/.test(lines[0])) {
    const [, k, v = ''] = /^--\s*@(\w+)\s*(.*)$/.exec(lines.shift())
    meta[k] = v.trim()
  }
  return { meta, code: lines.join('\n') }
}

function SqlEditor({ code, setCode, onRun, db = 'shop', error }) {
  return (
    <div className="pg-editor">
      <CodeEditor value={code} onChange={setCode} lang="sql" tabSize={2} onRun={onRun} schema={db === 'none' ? undefined : SHOP_SCHEMA} problems={sqlErrorProblems(error)} />
    </div>
  )
}

const bootText = (state) => (state === 'starting' ? 'Starting PostgreSQL in your browser…' : 'Running…')

/* ---------------------------------------------------------------- ```sql-run */

export default function SqlRunner({ source }) {
  const { meta, code: initial } = useMemo(() => parseMeta(source), [source])
  const session = lessonSession()
  const state = useSessionState(session)
  const [code, setCode] = useState(initial)
  const [out, setOut] = useState(null)
  const [running, setRunning] = useState(false)
  const [viz, setViz] = useState(false)

  const run = async () => {
    setRunning(true)
    const r = await session.run(code, { dataset: meta.db, fresh: true })
    setOut(r.ok ? r : { results: [], error: r.error })
    setRunning(false)
  }

  return (
    <div className="playground sqlrun">
      <div className="pg-head">
        <span className="pg-badge"><Database size={14} /> {meta.title || 'Run SQL'}</span>
        <OpenInPlayground lang="sql" code={code} />
        <span className="muted small">{meta.db === 'none' ? 'Empty database' : 'ShopFlow database'} · edit and press Run (⌘/Ctrl + Enter) · every run starts fresh</span>
        <button className="icon-btn" onClick={() => { setCode(initial); setOut(null) }} title="Reset the code"><RotateCcw size={16} /></button>
        <EditorSettingsButton compact />
      </div>
      <SqlEditor code={code} setCode={setCode} onRun={run} db={meta.db} error={out?.error} />
      <div className="pyrun-bar">
        <button className="btn btn-run" onClick={run} disabled={running}>{running ? <Loader2 size={16} className="spin" /> : <Play size={16} />} Run</button>
        <button type="button" className="btn btn-ghost" onClick={() => setViz((v) => !v)} aria-pressed={viz}
          title="Run the statements one at a time and see each result and the tables it uses">
          <Footprints size={16} /> {viz ? 'Hide steps' : 'Visualize'}
        </button>
        {running && <span className="muted small">{bootText(state)}</span>}
        {!running && out && <span className={`status ${out.error ? 's-bad' : 's-good'}`}>{out.error ? '✗ error' : '✓ done'} · {out.ms ?? 0} ms</span>}
      </div>
      {viz && (
        <Suspense fallback={<div className="viz-loading muted"><Loader2 size={16} className="spin" /> Loading…</div>}>
          <Visualizer key={code} language="sql" code={code} getTrace={(sql) => session.trace(sql, meta.db)} onClose={() => setViz(false)} />
        </Suspense>
      )}
      <ResultList out={out} />
    </div>
  )
}

/* ---------------------------------------------------------------- ```sql-challenge
   title: …            (header lines: title / ordered: true / hint: … / task: … (task may span lines, also as `task: |`))
   ---
   starter SQL
   ---
   reference solution (hidden until asked for)
*/

export function parseChallenge(source) {
  const [head = '', starter = '', solution = ''] = source.replace(/\n$/, '').split(/^---\s*$/m)
  const meta = { title: 'Query challenge', ordered: false, hint: '', task: '', db: 'shop' }
  let last = null
  for (const line of head.split('\n')) {
    const m = /^(title|ordered|hint|task|db):\s*(.*)$/.exec(line)
    if (m) { last = m[1]; meta[last] = m[2].trim() === '|' ? '' : m[2] } else if (last && line.trim()) meta[last] += `\n${line}`
  }
  meta.task = meta.task.trim()
  meta.ordered = String(meta.ordered).trim() === 'true'
  return { ...meta, starter: starter.replace(/^\n/, ''), solution: solution.trim() }
}

const solvedKey = (c) => {
  let h = 0
  for (const ch of c.title + c.solution) h = (h * 31 + ch.charCodeAt(0)) | 0
  return `skillforge.sqlChallenge.${h}`
}
const readSolved = (k) => { try { return localStorage.getItem(k) === '1' } catch { return false } }

export function SqlChallenge({ source }) {
  const c = useMemo(() => parseChallenge(source), [source])
  const session = lessonSession()
  const state = useSessionState(session)
  const [code, setCode] = useState(c.starter)
  const [out, setOut] = useState(null)
  const [verdict, setVerdict] = useState(null)
  const [expected, setExpected] = useState(null)
  const [tries, setTries] = useState(0)
  const [running, setRunning] = useState(false)
  const [showSolution, setShowSolution] = useState(false)
  const [showExpected, setShowExpected] = useState(false)
  const [solved, setSolved] = useState(() => readSolved(solvedKey(c)))

  const check = async () => {
    setRunning(true)
    const exp = expected || await session.run(c.solution, { dataset: c.db, fresh: true })
    if (!expected) setExpected(exp)
    const mine = await session.run(code, { dataset: c.db, fresh: true })
    const result = mine.ok ? mine : { results: [], error: mine.error }
    setOut(result)
    const v = result.error ? { ok: false, message: 'Your query has an error — fix it and check again.' }
      : compareTables(lastTable(exp.results), lastTable(result.results), c.ordered)
    setVerdict(v)
    setTries((t) => t + 1)
    if (v.ok) { setSolved(true); try { localStorage.setItem(solvedKey(c), '1') } catch { /* not remembered */ } }
    setRunning(false)
  }

  const expTable = expected && lastTable(expected.results)
  return (
    <div className={`playground sqlrun sql-challenge ${solved ? 'solved' : ''}`}>
      <div className="pg-head">
        <span className="pg-badge"><Target size={14} /> Challenge</span>
        <strong className="grow">{c.title}</strong>
        {solved && <span className="sql-solved"><CheckCircle2 size={15} /> Solved</span>}
        <button className="icon-btn" onClick={() => { setCode(c.starter); setOut(null); setVerdict(null) }} title="Reset the code"><RotateCcw size={16} /></button>
        <EditorSettingsButton compact />
      </div>
      <div className="sql-task"><Markdown>{c.task}</Markdown>{c.ordered && <div className="muted small">Row order matters for this one.</div>}</div>
      <SqlEditor code={code} setCode={setCode} onRun={check} db={c.db} error={out?.error} />
      <div className="pyrun-bar">
        <button className="btn btn-run" onClick={check} disabled={running}>{running ? <Loader2 size={16} className="spin" /> : <Play size={16} />} Check answer</button>
        {running && <span className="muted small">{bootText(state)}</span>}
        {!running && verdict && <span className={`status ${verdict.ok ? 's-good' : 's-bad'}`}>{verdict.ok ? '✓ ' : '✗ '}{verdict.message}</span>}
      </div>
      {!running && verdict && !verdict.ok && (
        <div className="sql-help row gap-sm wrap">
          {c.hint && tries >= 1 && <span className="sql-hint"><Lightbulb size={14} /> <Markdown className="inline-md">{c.hint}</Markdown></span>}
          {expTable && <button className="link-btn small" onClick={() => setShowExpected((s) => !s)}>{showExpected ? <EyeOff size={13} /> : <Eye size={13} />} {showExpected ? 'Hide' : 'Show'} the expected result</button>}
          {tries >= 2 && <button className="link-btn small" onClick={() => setShowSolution((s) => !s)}>{showSolution ? 'Hide' : 'Show'} a solution</button>}
        </div>
      )}
      {showExpected && expTable && !verdict?.ok && <div className="sql-expected"><div className="muted small">Expected result</div><ResultTable table={expTable} compact /></div>}
      {showSolution && <pre className="sql-solution" dangerouslySetInnerHTML={{ __html: highlight(c.solution, 'sql') }} />}
      <ResultList out={out} />
    </div>
  )
}
