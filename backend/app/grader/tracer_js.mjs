// Runs inside the sandbox (copied in as .tracer.mjs): the step-through visualizer for JavaScript and TypeScript.
//
// The main thread runs the learner's program; a worker thread attaches Node's inspector to it
// (Session.connectToMainThread) and steps through it one statement at a time. At every stop in the learner's own
// files it records the call stack, each frame's variables, the arrays/objects/Maps/Sets they point to and the output
// so far — the same step format as the Python tracer (tracer_runtime.py), so the same visualizer shows both.
//
// argv: MARKER MAX_STEPS ENTRY MAIN [SOURCE_MAP]
//   ENTRY is the file Node runs (main.mjs, or out.mjs for TypeScript); MAIN is the learner's main file (main.mjs or
//   main.ts); SOURCE_MAP (TypeScript) maps out.mjs back to the .ts lines. ENTRY starts with `debugger;` on line 1.
// The steps go to stdout as one JSON line after MARKER; the learner's own console output is captured, not shown.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import fs from 'node:fs'
import path from 'node:path'
import util from 'node:util'
import inspector from 'node:inspector'
import { pathToFileURL } from 'node:url'

const MAX_ITEMS = 40       // items shown per array/object/Map/Set
const MAX_OBJECTS = 60     // heap objects per step
const MAX_TEXT = 80        // characters of a string or a description
const short = (s) => (s.length <= MAX_TEXT ? s : `${s.slice(0, MAX_TEXT - 1)}…`)
const errText = (e) => (e && typeof e === 'object' ? `${e.name || 'Error'}: ${e.message}` : `Error: ${String(e)}`)

if (isMainThread) await runProgram()
else await stepThrough()

// ---- the main thread: the learner's program, its captured output, and the value encoder the worker calls ----
async function runProgram() {
  const [MARKER, MAX, ENTRY, MAIN, MAP = ''] = process.argv.slice(2)
  let out = ''
  const line = (args) => `${util.formatWithOptions({ colors: false }, ...args)}\n`
  for (const k of ['log', 'info', 'debug', 'warn', 'error', 'trace']) console[k] = (...a) => { out += line(a) }
  process.stdout.write = (chunk) => { out += String(chunk); return true }
  process.stderr.write = (chunk) => { out += String(chunk); return true }

  const numbers = new WeakMap()   // object → 1, 2, 3… in order of first appearance, the same in every step
  let next = 1
  let heap = {}
  let order = []
  const inspect = (v) => { try { return util.inspect(v, { depth: 0, breakLength: Infinity }) } catch { return '<object>' } }
  const typeName = (v) => { try { return (v.constructor && v.constructor.name) || 'Object' } catch { return 'Object' } }
  const get = (obj, k) => { try { return obj[k] } catch (e) { return `<${errText(e)}>` } }
  const enc = (v) => {
    if (v === null) return { p: 'null' }
    const t = typeof v
    if (t === 'undefined') return { p: 'undefined' }
    if (t === 'string') return { p: short(JSON.stringify(v)), s: 1 }
    if (t === 'number' || t === 'boolean') return { p: Object.is(v, -0) ? '-0' : String(v) }
    if (t === 'bigint') return { p: `${v}n` }
    if (t === 'symbol') return { p: short(v.toString()) }
    if (t === 'function') {
      let src = ''
      try { src = Function.prototype.toString.call(v) } catch { /* a proxy */ }
      return { p: `${/^class[\s{]/.test(src) ? 'class' : 'function'} ${v.name || '(anonymous)'}`, f: 1 }
    }
    if (!numbers.has(v)) numbers.set(v, next++)
    const id = numbers.get(v)
    if (!(id in heap)) {
      if (order.length >= MAX_OBJECTS) return { p: short(inspect(v)) }
      heap[id] = null                                   // placeholder: cycles point here instead of recursing
      order.push(id)
      heap[id] = describe(v)
    }
    return { r: id }
  }
  const describe = (v) => {
    const more = (n) => Math.max(0, n - MAX_ITEMS)
    if (Array.isArray(v)) return { type: 'Array', items: Array.from(v.slice(0, MAX_ITEMS), enc), more: more(v.length) }
    if (v instanceof Map) return { type: 'Map', pairs: [...v.entries()].slice(0, MAX_ITEMS).map(([k, x]) => [enc(k), enc(x)]), more: more(v.size) }
    if (v instanceof Set) return { type: 'Set', items: [...v].slice(0, MAX_ITEMS).map(enc), more: more(v.size) }
    if (ArrayBuffer.isView(v) || v instanceof Date || v instanceof RegExp || v instanceof Error || v instanceof Promise
        || v instanceof WeakMap || v instanceof WeakSet) {
      return { type: typeName(v), text: short(inspect(v)) }
    }
    const keys = Object.keys(v)
    return { type: typeName(v), pairs: keys.slice(0, MAX_ITEMS).map((k) => [{ p: k, s: 0 }, enc(get(v, k))]), obj: 1, more: more(keys.length) }
  }
  Object.defineProperty(globalThis, '__vizSnap', {
    value: (vals) => {
      heap = {}; order = []
      const encoded = vals.map(enc)
      return { vals: encoded, heap: order.map((id) => [String(id), heap[id]]), out: out.length }
    },
  })
  Object.defineProperty(globalThis, '__vizOut', { value: () => out })

  let error = null
  process.on('uncaughtException', (e) => { error ??= errText(e) })
  process.on('unhandledRejection', (e) => { error ??= errText(e) })
  const worker = new Worker(new URL(import.meta.url), {
    workerData: { MARKER, MAX: Number(MAX), MAIN, MAP, ROOT: process.cwd() },
    resourceLimits: { codeRangeSizeMb: 64 },      // the default reserves 512 MB on Intel and AMD: over the sandbox's memory limit
  })
  worker.on('error', (e) => { fs.writeSync(2, `visualizer: ${errText(e)}\n`); process.exit(1) })
  await new Promise((resolve) => worker.once('message', resolve))           // the debugger is attached
  worker.unref()                                                             // so the program's own work decides when it's done
  // when nothing is left to run (timers and promises included), the worker writes the steps and ends the process
  process.once('beforeExit', () => {
    worker.postMessage({ error, out })
    setTimeout(() => {}, 5000)                                               // stay alive while it writes
  })
  // process.exit() skips beforeExit: hand over here and wait (blocked) for the worker to end the process
  const realExit = process.exit.bind(process)
  process.exit = (code) => {
    if (code) error ??= `The program called process.exit(${code}).`
    worker.postMessage({ error, out })
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5000)
    realExit(code)
  }
  try {
    await import(pathToFileURL(path.resolve(ENTRY)).href)
  } catch (e) {
    error ??= errText(e)
  }
}

// ---- the worker: steps through the main thread and records what it sees ----
async function stepThrough() {
  const { MARKER, MAX, MAIN, MAP, ROOT } = workerData
  const session = new inspector.Session()
  session.connectToMainThread()
  const post = (method, params = {}) => new Promise((resolve, reject) => session.post(method, params, (e, r) => (e ? reject(e) : resolve(r))))

  const roots = [...new Set([ROOT, fs.realpathSync(ROOT)])].map((r) => `${pathToFileURL(r).href}/`)
  const own = (url) => {                         // the learner's file (main.mjs, utils.js, lib/a.js), or null
    const root = roots.find((r) => url.startsWith(r))
    if (!root) return null
    const rel = decodeURIComponent(url.slice(root.length))
    return rel.split('/').some((p) => p.startsWith('.') || p === 'node_modules') ? null : rel
  }
  const map = MAP ? readMap(path.join(ROOT, MAP)) : null
  const scripts = new Map()                      // scriptId → url
  session.on('Debugger.scriptParsed', ({ params }) => scripts.set(params.scriptId, params.url))
  // where a stop is, in the learner's terms: {file, line} or null (not their code)
  const where = (cf) => {
    const file = own(cf.url || scripts.get(cf.location.scriptId) || '')
    if (!file) return null
    if (map && file === 'out.mjs') return map(cf.location.lineNumber, cf.location.columnNumber)
    return { file, line: cf.location.lineNumber + 1 }
  }

  const steps = []
  let last = null
  const cols = new Set()                         // the stops already seen on the current line
  let stops = 0
  let done = false
  let queue = Promise.resolve()
  const write = (payload) => {                   // all of it: a pipe takes 64 KB at a time, and the process ends right after
    const buf = Buffer.from(`${MARKER}${JSON.stringify(payload)}\n`)
    for (let off = 0; off < buf.length;) {
      try { off += fs.writeSync(1, buf, off) } catch (e) { if (e.code !== 'EAGAIN') throw e }
    }
  }
  const finish = async (stopped) => {
    done = true
    let out = ''
    try { out = (await post('Runtime.evaluate', { expression: 'globalThis.__vizOut()', returnByValue: true })).result.value || '' } catch { /* gone */ }
    write({ steps, stdout: out.slice(-20000), error: null, stopped })
    process.kill(process.pid, 'SIGKILL')         // the program is paused mid-way: end it here
  }
  const arg = (v) => (v.objectId ? { objectId: v.objectId } : v.unserializableValue ? { unserializableValue: v.unserializableValue } : { value: v.value })

  const snapshot = async (frames, top, isReturn, loc) => {
    const metas = []
    const args = []
    for (const { cf, loc: at } of frames) {
      const topLevel = !cf.scopeChain.some((s) => s.type === 'local')
      const kinds = topLevel ? ['block', 'module', 'script'] : ['local', 'block', 'closure']
      const names = []
      const seen = new Set()
      for (const scope of cf.scopeChain) {
        if (!kinds.includes(scope.type)) continue
        const { result } = await post('Runtime.getProperties', { objectId: scope.object.objectId, ownProperties: true })
        for (const p of result) {
          if (!p.value || seen.has(p.name) || p.name.startsWith('__viz') || p.name === 'this') continue
          // let/const/class before their line runs (V8 reports them as undefined): hidden, like Python's unassigned names
          if (scope.type !== 'local' && scope.type !== 'closure' && p.value.type === 'undefined') continue
          seen.add(p.name)
          names.push(p.name)
          args.push(arg(p.value))
        }
      }
      const name = topLevel ? (at.file === MAIN ? 'Global frame' : `module ${at.file}`) : (cf.functionName || '(anonymous)')
      metas.push({ name, file: at.file, line: at.line, names })
    }
    if (isReturn) args.push(arg(top.returnValue))
    let snap = { vals: [], heap: [], out: 0 }
    try {
      const r = await post('Runtime.callFunctionOn', {
        objectId: frames[0].cf.scopeChain[0].object.objectId,
        functionDeclaration: 'function (...v) { return globalThis.__vizSnap(v) }',
        arguments: args, returnByValue: true, silent: true,
      })
      if (r.result && r.result.value) snap = r.result.value
    } catch { /* the values couldn't be read: show the line anyway */ }
    let i = 0
    const out = {
      event: isReturn ? 'return' : 'line', line: loc.line, file: loc.file,
      frames: metas.map((m) => ({ name: m.name, file: m.file, line: m.line, vars: m.names.map((n) => [n, snap.vals[i++] || { p: '?' }]) })),
      heap: Object.fromEntries(snap.heap), out: snap.out,
    }
    if (isReturn) out.ret = snap.vals[i] || { p: 'undefined' }
    return out
  }

  const onPause = async (p) => {
    if (done) return
    stops += 1
    const frames = []
    for (const cf of [...p.callFrames].reverse()) {
      const loc = where(cf)
      if (loc) frames.push({ cf, loc })
    }
    const top = p.callFrames[0]
    const loc = where(top)
    const topLevel = !top.scopeChain.some((sc) => sc.type === 'local')
    if (loc && frames.length && top.returnValue && topLevel) {
      // a file's end: one last step on its last line with every value as it ends up (like Python's), not a blank line
      const prev = [...steps].reverse().find((s) => s.file === loc.file && s.frames.length === frames.length)
      if (prev) {
        const end = await snapshot(frames, top, false, { file: loc.file, line: prev.line })
        end.event = 'return'
        steps.push(end)
        last = `${loc.file}:end`
        if (steps.length >= MAX) return finish(`Stopped after ${MAX} steps — the visualizer is for short programs.`)
      }
    } else if (loc && frames.length) {
      const isReturn = Boolean(top.returnValue)
      const key = `${loc.file}:${loc.line}:${frames.length}:${isReturn}`
      const col = `${top.location.scriptId}:${top.location.columnNumber}`
      // one step per line (a line has several stops), and a new one when the same spot runs again (a one-line loop)
      if (key !== last || cols.has(col)) {
        last = key
        cols.clear()
        steps.push(await snapshot(frames, top, isReturn, loc))
        if (steps.length >= MAX) return finish(`Stopped after ${MAX} steps — the visualizer is for short programs.`)
      }
      cols.add(col)
    }
    if (stops > MAX * 50) return finish('Stopped: the program ran a long time without reaching a new line.')
    await post('Debugger.stepInto')
  }
  session.on('Debugger.paused', ({ params }) => {
    queue = queue.then(() => onPause(params)).catch((e) => {
      fs.writeSync(2, `visualizer: ${errText(e)}\n`)
      post('Debugger.resume').catch(() => {})
    })
  })
  parentPort.on('message', async ({ error, out }) => {
    await queue
    if (!done) write({ steps, stdout: out.slice(-20000), error, stopped: null })
    done = true
    process.kill(process.pid, 'SIGKILL')          // written: end here (a normal exit can wait on the attached inspector)
  })

  await post('Debugger.enable')
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // step only through the learner's files: Node's internals, packages and this file run at full speed
  await post('Debugger.setBlackboxPatterns', {
    patterns: [`^(?!${roots.map(esc).join('|')})`, '/node_modules/', '/\\.tracer\\.mjs$'],
  })
  parentPort.postMessage('ready')
}

// A source map (TypeScript → out.mjs) as a function: generated line/column → {file, line} in the .ts source.
function readMap(file) {
  let data
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return () => null }
  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  const lines = []
  let src = 0
  let ol = 0
  let oc = 0
  for (const text of data.mappings.split(';')) {
    const segs = []
    let gc = 0
    for (const seg of text.split(',')) {
      if (!seg) continue
      const vals = []
      let v = 0
      let shift = 0
      for (const ch of seg) {
        let d = B64.indexOf(ch)
        const more = d & 32
        d &= 31
        v += d << shift
        if (more) shift += 5
        else { vals.push(v & 1 ? -(v >>> 1) : v >>> 1); v = 0; shift = 0 }
      }
      gc += vals[0]
      if (vals.length >= 4) { src += vals[1]; ol += vals[2]; oc += vals[3]; segs.push([gc, src, ol]) }
    }
    lines.push(segs)
  }
  const sources = (data.sources || []).map((s) => path.posix.normalize(s.replace(/^(\.\/)+/, '')))
  return (line0, col) => {
    const segs = lines[line0]
    if (!segs || !segs.length) return null
    let best = segs[0]
    for (const s of segs) if (s[0] <= col) best = s
    const file = sources[best[1]]
    if (!file || file.startsWith('..') || file.includes('node_modules')) return null
    return { file, line: best[2] + 1 }
  }
}
