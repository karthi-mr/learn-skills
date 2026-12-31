// Runs every SQL block in the SQL & PostgreSQL course against real PostgreSQL (PGlite):
//  • every ```sql-run block runs without error (unless it says `-- @expect error`),
//  • every ```sql-challenge solution runs and returns a table, and the starter isn't already correct,
//  • every module-test question with `check_sql` has the computed answer as its correct option,
//  • engine helpers (statement splitting, comparison) behave.
// Run: npm run test:sql
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import YAML from 'yaml'
import { checkScript, compareTables, lastTable, resetDb, runScript, splitSql, statementLine, tablesNamed, traceScript } from './sqlEngine.js'

const DIR = new URL('../../../backend/content/topics/sql-postgres/modules/', import.meta.url)
const modules = readdirSync(DIR).filter((f) => f.endsWith('.yaml')).sort()
  .map((f) => ({ file: f, data: YAML.parse(readFileSync(new URL(f, DIR), 'utf8')) }))

const fences = (md, lang) => [...md.matchAll(new RegExp('```' + lang + '\\n([\\s\\S]*?)```', 'g'))].map((m) => m[1])
const meta = (src) => {
  const out = { db: 'shop' }
  for (const line of src.split('\n')) {
    const m = /^--\s*@(\w+)\s*(.*)$/.exec(line)
    if (!m) break
    out[m[1]] = m[2].trim()
  }
  return out
}
const challenge = (src) => {
  const [head, starter = '', solution = ''] = src.split(/^---\s*$/m)
  const ordered = /^ordered:\s*true/m.test(head)
  const db = (/^db:\s*(\w+)/m.exec(head) || [])[1] || 'shop'
  return { head, starter, solution, ordered, db }
}

const db = new PGlite()
const fresh = async (name = 'shop') => { await resetDb(db, name) }

test('engine: statement splitting respects quotes, comments and dollar quoting', () => {
  const parts = splitSql("SELECT ';'; -- a ; comment\nCREATE FUNCTION f() RETURNS int AS $$ SELECT 1; $$ LANGUAGE sql; SELECT 'it''s';")
  assert.equal(parts.length, 3)
})

test('engine: comparison ignores aliases and row order unless ordered', () => {
  const e = { columns: ['a'], rows: [['1'], ['2']] }
  assert.ok(compareTables(e, { columns: ['x'], rows: [['2'], ['1']] }).ok)
  assert.ok(!compareTables(e, { columns: ['x'], rows: [['2'], ['1']] }, true).ok)
  assert.ok(compareTables({ columns: ['p'], rows: [['39']] }, { columns: ['p'], rows: [['39.00']] }).ok)
})

for (const { file, data } of modules) {
  test(`${file}: sql-run blocks`, async () => {
    for (const s of data.sections) {
      for (const [i, src] of fences(s.content, 'sql-run').entries()) {
        const m = meta(src)
        await fresh(m.db)
        const r = await runScript(db, src)
        const where = `${s.slug} block ${i + 1}`
        if (m.expect === 'error') assert.ok(r.error, `${where}: expected an error`)
        else assert.equal(r.error, null, `${where}: ${JSON.stringify(r.error)}\n${src}`)
      }
    }
  })

  test(`${file}: challenges`, async () => {
    for (const s of data.sections) {
      for (const [i, src] of fences(s.content, 'sql-challenge').entries()) {
        const c = challenge(src)
        const where = `${s.slug} challenge ${i + 1}`
        assert.ok(/^title:/m.test(c.head) && /^task:/m.test(c.head), `${where}: needs title and task`)
        await fresh(c.db)
        const exp = await runScript(db, c.solution)
        assert.equal(exp.error, null, `${where} solution: ${JSON.stringify(exp.error)}`)
        const table = lastTable(exp.results)
        assert.ok(table && table.total > 0, `${where}: the solution should return rows`)
        await fresh(c.db)
        const start = await runScript(db, c.starter)
        assert.ok(start.error || !compareTables(table, lastTable(start.results), c.ordered).ok, `${where}: the starter is already correct`)
      }
    }
  })

  if (data.test) {
    test(`${file}: module test answers`, async () => {
      const wrong = []
      for (const [i, q] of data.test.questions.entries()) {
        if (!q.check_sql) continue
        await fresh(q.check_db || 'shop')
        const r = await runScript(db, q.check_sql)
        if (r.error) { wrong.push(`Q${i + 1}: ${r.error.message}`); continue }
        const value = lastTable(r.results).rows[0][0]
        const correct = q.options[q.answer]
        if (!(correct === value || Number(correct) === Number(value))) wrong.push(`Q${i + 1} "${q.q}": computed ${value}, marked answer ${correct}`)
        if (q.options.filter((o) => o === value).length > 1) wrong.push(`Q${i + 1}: the computed value appears in several options`)
      }
      assert.deepEqual(wrong, [])
    })
  }
}

test('engine: checking as you type finds errors without changing anything', async () => {
  await fresh()
  const one = async (sql) => (await checkScript(db, sql))[0]
  assert.deepEqual(await checkScript(db, 'SELECT name FROM customers;'), [])
  assert.match((await one('SELECT nam FROM customers;')).message, /column "nam" does not exist/)
  assert.deepEqual(await one('SELECT * FORM customers;').then((p) => [p.line, p.col]), [1, 10])
  assert.match((await one("SELECT 1;\nSELECT upper('a', 'b');")).message, /upper\(unknown, unknown\) does not exist/)
  assert.equal((await one('SELECT 1;\nSELECT upper(1, 2);')).line, 2)
  // later statements see the tables made before them; CREATE TABLE … AS is checked without copying rows
  assert.equal((await one('CREATE TABLE t (id int);\nINSERT INTO t VALUES (1);\nSELECT x FROM t;')).line, 3)
  assert.deepEqual(await checkScript(db, 'CREATE TABLE t2 AS SELECT * FROM customers;\nSELECT name FROM t2;'), [])
  assert.deepEqual(await checkScript(db, 'CREATE TABLE t3 AS (SELECT id FROM customers);\nSELECT id FROM t3;'), [])
  assert.deepEqual(await checkScript(db, 'CREATE MATERIALIZED VIEW v AS WITH c AS (SELECT 1 AS n) SELECT n FROM c;\nSELECT 1;'), [])
  // AS inside a column definition isn't CREATE TABLE … AS
  assert.deepEqual(await checkScript(db, 'CREATE TABLE t4 (id int GENERATED ALWAYS AS IDENTITY, a int, b int GENERATED ALWAYS AS (a * 2) STORED);\nSELECT b FROM t4;'), [])
  assert.deepEqual(await checkScript(db, 'DELETE FROM customers; DROP TABLE orders CASCADE;'), [])
  assert.deepEqual(await checkScript(db, 'DO $$ BEGIN END $$; SELECT nope FROM nowhere;'), [], 'stops at what it cannot check')
  const left = await db.query("SELECT (SELECT count(*) FROM customers) AS n, to_regclass('t') AS t, to_regclass('orders') AS o")
  assert.ok(Number(left.rows[0].n) > 0 && left.rows[0].t === null && left.rows[0].o === 'orders', 'nothing changed')
  // inside your own open transaction: your work stays
  await runScript(db, 'BEGIN; CREATE TABLE mine (a int);')
  assert.match((await one('SELECT b FROM mine;')).message, /column "b"/)
  assert.equal((await db.query("SELECT to_regclass('mine') AS r")).rows[0].r, 'mine')
  await runScript(db, 'ROLLBACK;')
})

test('visualizer: one step per statement with its result and the tables it names', async () => {
  await fresh()
  const sql = `-- a scratch table\nCREATE TABLE pets (id int PRIMARY KEY, name text);\nINSERT INTO pets VALUES (1, 'Rex'), (2, 'Tom');\n\nUPDATE pets SET name = 'Max' WHERE id = 2;\nSELECT name FROM pets ORDER BY id;\nSELECT * FROM nope;\nSELECT 1;`
  const t = await traceScript(db, sql)
  assert.equal(t.entry, 'query.sql')
  assert.deepEqual(t.steps.map((s) => s.line), [2, 3, 5, 6, 7])          // stops at the failing statement
  const vars = (s) => Object.fromEntries(s.frames[0].vars)
  assert.equal(vars(t.steps[1])['rows changed'].p, '2')
  const pets = t.steps[2].heap[vars(t.steps[2]).pets.r]
  assert.deepEqual(pets.columns, ['id', 'name'])
  assert.deepEqual(pets.rows, [['1', 'Rex'], ['2', 'Max']])
  assert.match(pets.type, /table pets · 2 rows/)
  const result = t.steps[3].heap[vars(t.steps[3]).result.r]
  assert.deepEqual(result.rows, [['Rex'], ['Max']])
  assert.match(t.steps[4].exc, /nope/)
  assert.equal(vars(t.steps[0]).pets.r, vars(t.steps[3]).pets.r)       // the same table keeps its number
})

test('visualizer: statement lines and the tables a statement names', () => {
  assert.equal(statementLine('SELECT 1;\n\n-- note\nSELECT 2;', 9), 4)
  // names inside strings and comments don't count; a column like customer_id isn't the table customers
  assert.deepEqual(tablesNamed(`SELECT * FROM "orders" o -- products\nJOIN customers c ON c.id = o.customer_id WHERE note = 'products'`, ['orders', 'customers', 'products', 'customer']), ['orders', 'customers'])
})

test('engine: a timestamp without time zone is shown as PostgreSQL sends it, whatever the machine time zone', async () => {
  const before = process.env.TZ
  try {
    for (const tz of ['UTC', 'Asia/Kolkata', 'America/New_York']) {
      process.env.TZ = tz
      await fresh()
      const r = await runScript(db, "SELECT ordered_at AT TIME ZONE 'Asia/Kolkata', date '2025-01-31' + interval '1 month', ordered_at, ordered_at::date FROM orders WHERE id = 8")
      assert.deepEqual(lastTable(r.results).rows[0], ['2025-02-21 02:40:00', '2025-02-28 00:00:00', '2025-02-20 21:10:00+00', '2025-02-20'], tz)
    }
  } finally {
    if (before === undefined) delete process.env.TZ
    else process.env.TZ = before
  }
})

test('the PostgreSQL version we name is the version that runs', async () => {
  const major = /PostgreSQL (\d+)/.exec((await db.query('SELECT version() AS v')).rows[0].v)[1]
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
  assert.match(read('../pages/SqlPlaygroundPage.jsx'), new RegExp(`Real PostgreSQL ${major},`))
  assert.match(read('../../../README.md'), new RegExp(`real PostgreSQL ${major} compiled`))
  assert.match(read('../../../backend/content/topics/sql-postgres/topic.yaml'), new RegExp(`PostgreSQL ${major} that runs`))
})

test('a reset also removes temporary tables, so a script that makes one can run twice', async () => {
  for (let run = 0; run < 2; run++) {
    await fresh()
    await db.exec('CREATE TEMP TABLE staging (id int); INSERT INTO staging VALUES (1)')
  }
  await fresh()
  await assert.rejects(db.query('SELECT * FROM staging'), /does not exist/)
})
