// Runs PostgreSQL (PGlite, compiled to WebAssembly) off the main thread, so a slow or endless query can be
// stopped by terminating the worker without freezing the page. Everything stays in this browser tab.
import { PGlite } from '@electric-sql/pglite'
import { checkScript, resetDb, runScript, traceScript } from './sqlEngine.js'

let db = null
let dataset = null

async function ensure(name, fresh = false) {
  if (!db) {
    db = new PGlite()
    await db.waitReady
  }
  if (fresh || dataset !== name) { await resetDb(db, name); dataset = name }
}

self.onmessage = async ({ data }) => {
  const { id, op, sql, dataset: name = 'shop' } = data
  try {
    if (op === 'reset') {
      await ensure(name, true)
      self.postMessage({ id, ok: true })
    } else if (op === 'run') {
      await ensure(name, data.fresh)                  // lesson blocks: every run starts from a clean dataset
      self.postMessage({ id, ok: true, ...(await runScript(db, sql)) })
    } else if (op === 'trace') {
      await ensure(name, true)                        // the step-through always starts from a clean dataset
      self.postMessage({ id, ok: true, trace: await traceScript(db, sql) })
    } else if (op === 'check') {
      await ensure(name)
      self.postMessage({ id, ok: true, problems: await checkScript(db, sql) })
    } else if (op === 'schema') {
      await ensure(name)
      const r = await db.query(`
        SELECT c.table_name, c.column_name, c.data_type, c.is_nullable
        FROM information_schema.columns c
        JOIN information_schema.tables t USING (table_schema, table_name)
        WHERE c.table_schema = 'public'
        ORDER BY c.table_name, c.ordinal_position`)
      self.postMessage({ id, ok: true, columns: r.rows })
    }
  } catch (e) {
    self.postMessage({ id, ok: false, error: { message: e?.message || String(e) } })
  }
}
