// Talks to sqlWorker.js. One SqlSession = one private PostgreSQL in a worker. Calls are queued, and a call that
// runs longer than the time limit terminates the worker (the next call starts a fresh one).

const TIME_LIMIT_MS = 10_000

export class SqlSession {
  constructor({ timeLimit = TIME_LIMIT_MS } = {}) {
    this.timeLimit = timeLimit
    this.worker = null
    this.seq = 0
    this.queue = Promise.resolve()
    this.listeners = new Set()
    this.state = 'idle'            // idle → starting → ready
  }

  onState(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn) }
  setState(s) { this.state = s; this.listeners.forEach((fn) => fn(s)) }

  start() {
    if (!this.worker) {
      this.worker = new Worker(new URL('./sqlWorker.js', import.meta.url), { type: 'module' })
      this.setState('starting')
    }
    return this.worker
  }

  stop() {
    this.worker?.terminate()
    this.worker = null
    this.setState('idle')
  }

  call(message) {
    const task = this.queue.then(() => new Promise((resolve) => {
      const worker = this.start()
      const id = ++this.seq
      // the first call also boots PostgreSQL, so it gets extra time
      const limit = this.state === 'ready' ? this.timeLimit : this.timeLimit + 30_000
      const timer = setTimeout(() => {
        worker.removeEventListener('message', onMessage)
        this.stop()
        resolve({ ok: false, timedOut: true, error: { message: `Stopped after ${Math.round(limit / 1000)} s — the query was taking too long. The database was restarted.` } })
      }, limit)
      const onMessage = ({ data }) => {
        if (data.id !== id) return
        clearTimeout(timer)
        worker.removeEventListener('message', onMessage)
        this.setState('ready')
        resolve(data)
      }
      worker.addEventListener('message', onMessage)
      worker.postMessage({ ...message, id })
    }))
    this.queue = task.catch(() => {})
    return task
  }

  run(sql, { dataset = 'shop', fresh = false } = {}) { return this.call({ op: 'run', sql, dataset, fresh }) }
  /** Problems in `sql`, checked against the database without changing it (see sqlEngine.checkScript). */
  async check(sql, dataset = 'shop') { const r = await this.call({ op: 'check', sql, dataset }); return r.ok ? r.problems || [] : [] }
  reset(dataset = 'shop') { return this.call({ op: 'reset', dataset }) }
  /** The step-through visualizer's trace (see sqlEngine.traceScript), on a clean copy of the dataset. */
  async trace(sql, dataset = 'shop') {
    const r = await this.call({ op: 'trace', sql, dataset })
    if (!r.ok) throw new Error(r.error?.message || 'The statements could not run.')
    return r.trace
  }
  schema(dataset = 'shop') { return this.call({ op: 'schema', dataset }) }
}

// Lesson blocks share one database; each run resets it to a clean copy of the dataset first.
let shared = null
export const lessonSession = () => (shared ||= new SqlSession())

// The visualizer has a database of its own, so stepping through never resets the one you're working in.
let visual = null
export const visualizerSession = () => (visual ||= new SqlSession())
