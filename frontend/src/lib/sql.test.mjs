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
import { compareTables, lastTable, resetDb, runScript, splitSql } from './sqlEngine.js'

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
