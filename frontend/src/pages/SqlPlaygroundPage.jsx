import { useEffect, useMemo, useState } from 'react'
import CodeEditor from '../components/CodeEditor'
import { ChevronDown, ChevronRight, Database, History, KeyRound, Loader2, Play, RotateCcw, Sparkles, Table2 } from 'lucide-react'
import { ResultList, useSessionState } from '../components/widgets/SqlRunner'
import { DATASETS } from '../lib/sqlDatasets'
import { SqlSession } from '../lib/sqlClient'
import { HandoffBanner, useHandoff } from '../playground/HandoffBanner'
import EditorSettingsButton from '../components/EditorSettings'

const STORE = 'skillforge.sqlPlayground'
const load = () => { try { return JSON.parse(localStorage.getItem(STORE)) || {} } catch { return {} } }
const save = (v) => { try { localStorage.setItem(STORE, JSON.stringify(v)) } catch { /* not remembered */ } }

const SAMPLES = [
  ['Explore a table', 'SELECT * FROM products ORDER BY price DESC;'],
  ['Revenue by month', `SELECT date_trunc('month', o.ordered_at)::date AS month,
       sum(oi.quantity * oi.unit_price)  AS revenue,
       count(DISTINCT o.id)              AS orders
FROM orders o
JOIN order_items oi ON oi.order_id = o.id
WHERE o.status <> 'cancelled'
GROUP BY 1
ORDER BY 1;`],
  ['Top customers', `SELECT c.name, c.country, sum(oi.quantity * oi.unit_price) AS spent
FROM customers c
JOIN orders o       ON o.customer_id = c.id AND o.status <> 'cancelled'
JOIN order_items oi ON oi.order_id = o.id
GROUP BY c.id
ORDER BY spent DESC
LIMIT 5;`],
  ['Org chart (recursive)', `WITH RECURSIVE chain AS (
  SELECT id, name, title, manager_id, 1 AS depth, name AS path
  FROM employees WHERE manager_id IS NULL
  UNION ALL
  SELECT e.id, e.name, e.title, e.manager_id, c.depth + 1, c.path || ' → ' || e.name
  FROM employees e JOIN chain c ON e.manager_id = c.id
)
SELECT repeat('   ', depth - 1) || name AS employee, title, path FROM chain ORDER BY path;`],
  ['Rank within groups', `SELECT department, name, salary,
       rank() OVER (PARTITION BY department ORDER BY salary DESC) AS rank_in_dept,
       salary - avg(salary) OVER (PARTITION BY department)        AS vs_dept_avg
FROM employees
ORDER BY department, rank_in_dept;`],
  ['JSONB events', `SELECT type, payload->>'device' AS device, payload #>> '{utm,source}' AS source, count(*)
FROM events
GROUP BY 1, 2, 3
ORDER BY 4 DESC;`],
  ['A transaction', `BEGIN;
UPDATE wallets SET balance = balance - 30 WHERE customer_id = 1;
UPDATE wallets SET balance = balance + 30 WHERE customer_id = 3;
SELECT * FROM wallets ORDER BY customer_id;
COMMIT;`],
  ['EXPLAIN a big query', `CREATE TABLE page_views AS
SELECT g AS id, (g % 5000) AS user_id, now() - g * interval '1 minute' AS at
FROM generate_series(1, 200000) AS g;

EXPLAIN ANALYZE SELECT count(*) FROM page_views WHERE user_id = 42;

CREATE INDEX ON page_views (user_id);
EXPLAIN ANALYZE SELECT count(*) FROM page_views WHERE user_id = 42;`],
]

function SchemaTree({ columns, onPick }) {
  const tables = useMemo(() => {
    const t = {}
    for (const c of columns) (t[c.table_name] ||= []).push(c)
    return Object.entries(t)
  }, [columns])
  const [open, setOpen] = useState({})
  if (!tables.length) return <p className="muted small">No tables yet — create one with CREATE TABLE.</p>
  return (
    <ul className="schema-tree">
      {tables.map(([name, cols]) => (
        <li key={name}>
          <button className="schema-table" onClick={() => setOpen((o) => ({ ...o, [name]: !o[name] }))} onDoubleClick={() => onPick(`SELECT * FROM ${name} LIMIT 50;`)}
            title="Click to show columns, double-click to query">
            {open[name] ? <ChevronDown size={14} /> : <ChevronRight size={14} />} <Table2 size={14} /> {name}
            <span className="muted small">{cols.length}</span>
          </button>
          {open[name] && (
            <ul>{cols.map((c) => (
              <li key={c.column_name} className="schema-col">
                {c.column_name === 'id' ? <KeyRound size={11} /> : <span className="dot" />} {c.column_name}
                <span className="muted small">{c.data_type}{c.is_nullable === 'YES' ? '' : ' · not null'}</span>
              </li>
            ))}</ul>
          )}
        </li>
      ))}
    </ul>
  )
}

// The PostgreSQL tab of the Playground page.
export default function SqlPlayground({ onShareData }) {
  const session = useMemo(() => new SqlSession({ timeLimit: 15_000 }), [])
  const state = useSessionState(session)
  const { handoff, backup, close } = useHandoff('postgresql', load())
  const saved = useMemo(() => (handoff ? { ...load(), code: handoff.payload.code, ...(handoff.payload.dataset ? { dataset: handoff.payload.dataset } : {}) } : load()), [])   // eslint-disable-line react-hooks/exhaustive-deps
  const [dataset, setDataset] = useState(saved.dataset || 'shop')
  const [code, setCode] = useState(saved.code || SAMPLES[1][1])
  const [history, setHistory] = useState(saved.history || [])
  const [out, setOut] = useState(null)
  const [columns, setColumns] = useState([])
  // live schema → table/column suggestions in the editor (follows CREATE TABLE / DROP as you run them)
  const schema = useMemo(() => {
    const out = {}
    for (const c of columns) (out[c.table_name] ||= []).push(c.column_name)
    return out
  }, [columns])
  const [running, setRunning] = useState(false)

  useEffect(() => () => session.stop(), [session])
  useEffect(() => { save({ dataset, code, history }) }, [dataset, code, history])
  useEffect(() => { onShareData?.(() => ({ code, dataset })) })

  const refreshSchema = async (ds = dataset) => {
    const r = await session.schema(ds)
    if (r.ok) setColumns(r.columns)
  }
  useEffect(() => { refreshSchema(dataset) }, [dataset])   // eslint-disable-line react-hooks/exhaustive-deps

  const run = async () => {
    if (!code.trim()) return
    setRunning(true)
    const r = await session.run(code, { dataset })
    setOut(r.ok ? r : { results: [], error: r.error })
    setHistory((h) => [code, ...h.filter((x) => x !== code)].slice(0, 15))
    setRunning(false)
    if (r.timedOut) setColumns([])
    refreshSchema()
  }
  const reset = async (ds = dataset) => {
    setRunning(true)
    await session.reset(ds)
    setOut(null)
    setRunning(false)
    refreshSchema(ds)
  }

  return (
    <div className="sql-playground-page">
      <HandoffBanner info={handoff} onClose={close} onRestore={backup?.code && backup.code !== handoff?.payload.code ? () => { setCode(backup.code); setOut(null) } : null} />
      <div className="sqlpg-head">
        <div>
          <p className="eyebrow"><Database size={14} /> Real PostgreSQL 18, running in your browser</p>
          <p className="muted">Your own private database with the ShopFlow sample data: changes stay until you reset it, and nothing you run touches anyone else's data.</p>
        </div>
        <div className="row gap-sm wrap">
          <select className="sqlpg-select" value={dataset} onChange={(e) => { setDataset(e.target.value); reset(e.target.value) }} aria-label="Dataset">
            {Object.entries(DATASETS).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}
          </select>
          <button className="btn btn-ghost" onClick={() => reset()} disabled={running} title="Throw away your changes and reload the dataset"><RotateCcw size={16} /> Reset database</button>
        </div>
      </div>

      <div className="sqlpg-grid">
        <aside className="card sqlpg-side">
          <h3><Table2 size={15} /> Tables</h3>
          <SchemaTree columns={columns} onPick={setCode} />
          <h3><Sparkles size={15} /> Try these</h3>
          <ul className="sqlpg-list">{SAMPLES.map(([label, sql]) => <li key={label}><button className="link-btn" onClick={() => setCode(sql)}>{label}</button></li>)}</ul>
          {history.length > 0 && (
            <>
              <h3><History size={15} /> History</h3>
              <ul className="sqlpg-list">{history.map((h, i) => (
                <li key={i}><button className="link-btn sqlpg-hist" onClick={() => setCode(h)} title={h}>{h.replace(/\s+/g, ' ').slice(0, 60)}</button></li>
              ))}</ul>
            </>
          )}
        </aside>
        <section className="sqlpg-main">
          <div className="playground sqlrun">
            <div className="pg-head">
              <span className="pg-badge">query.sql</span>
              <span className="muted small grow">PostgreSQL running in your browser</span>
              <EditorSettingsButton compact />
            </div>
            <div className="pg-editor sqlpg-editor">
              <CodeEditor value={code} onChange={setCode} lang="sql" tabSize={2} onRun={run} schema={schema} minHeight={200}
                placeholder="SELECT * FROM customers;" label="SQL editor" />
            </div>
            <div className="pyrun-bar">
              <button className="btn btn-run" onClick={run} disabled={running}>{running ? <Loader2 size={16} className="spin" /> : <Play size={16} />} Run</button>
              <span className="muted small">{running ? (state === 'starting' ? 'Starting PostgreSQL in your browser…' : 'Running…') : '⌘/Ctrl + Enter · statements run one by one, like psql'}</span>
              {!running && out && <span className={`status ${out.error ? 's-bad' : 's-good'}`}>{out.error ? '✗ error' : '✓ done'} · {out.ms ?? 0} ms</span>}
            </div>
            <ResultList out={out} />
          </div>
        </section>
      </div>
    </div>
  )
}
