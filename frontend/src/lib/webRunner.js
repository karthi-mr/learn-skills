// Talking to the HTML & CSS runner (/api/preview/web-runner, see backend/app/web_runner.py): a sandboxed page that
// shows a learner's HTML + CSS and evaluates checks against it. Used by ```web-run / ```web-challenge lesson blocks,
// the Playground's HTML & CSS tab and the module skills tests.

export const RUNNER_URL = '/api/preview/web-runner'
export const CHECK_WIDTH = 1200          // checks without @width run at a laptop-sized viewport

const CHECK_RE = /^(?:@(\d{3,4})\s+)?(.+?)\s+::\s+(.+)$/
/** `[@width] expression :: message` → { test, message, width } (same syntax as backend/app/content/loader.py) */
export function parseCheck(line) {
  if (line && typeof line === 'object') return line
  const m = CHECK_RE.exec(String(line).trim())
  if (!m) return { test: 'false', message: `Malformed check: ${line}`, width: null }
  return { test: m[2].trim(), message: m[3].trim(), width: m[1] ? Number(m[1]) : null }
}

/** A lesson block: `key: value` header lines, then `--- html`, `--- css`, `--- checks`, `--- solution-html`… parts. */
export function parseBlock(source) {
  const meta = {}
  const parts = {}
  let cur = null
  let buf = []
  for (const line of String(source || '').split('\n')) {
    const sec = /^---\s*([a-z-]+)\s*$/.exec(line)
    if (sec) {
      if (cur) parts[cur] = buf.join('\n').replace(/\s+$/, '')
      cur = sec[1]; buf = []
      continue
    }
    if (cur) buf.push(line)
    else {
      const kv = /^([a-z]+):\s*(.*)$/.exec(line)
      if (kv) meta[kv[1]] = kv[2].trim()
      else if (meta.task !== undefined && line.trim()) meta.task += `\n${line}`
    }
  }
  if (cur) parts[cur] = buf.join('\n').replace(/\s+$/, '')
  return { meta, parts }
}

const isRunnerMsg = (e, frame) => frame && e.source === frame.contentWindow && e.data && e.data.__sfweb === true
let seq = 0

/**
 * Render html + css in a hidden runner and evaluate the checks → Promise<[{ ok, error? }]> (one per check, in order).
 * Checks with an @width run with the viewport at that width; the rest at CHECK_WIDTH.
 */
export function checkWeb({ html, css, checks, timeout = 10000 }) {
  const list = checks.map(parseCheck)
  return new Promise((resolve) => {
    const frame = document.createElement('iframe')
    frame.src = RUNNER_URL
    frame.title = 'Checking your page'
    frame.setAttribute('aria-hidden', 'true')
    frame.tabIndex = -1
    frame.referrerPolicy = 'no-referrer'
    // inside the viewport but invisible: browsers skip layout work for frames placed far off-screen
    Object.assign(frame.style, { position: 'fixed', left: '0', top: '0', width: `${CHECK_WIDTH}px`, height: '900px', border: '0', opacity: '0', pointerEvents: 'none', zIndex: '-1' })
    const results = new Array(list.length).fill(null)
    const groups = new Map()
    list.forEach((c, i) => { const w = c.width || CHECK_WIDTH; if (!groups.has(w)) groups.set(w, []); groups.get(w).push(i) })
    const widths = [...groups.keys()]
    let pending = null
    const finish = () => {
      window.removeEventListener('message', onMessage)
      clearTimeout(timer)
      frame.remove()
      resolve(results.map((r) => r || { ok: false, error: 'The check did not run (timed out).' }))
    }
    const next = () => {
      const w = widths.shift()
      if (w == null) { finish(); return }
      frame.style.width = `${w}px`
      frame.getBoundingClientRect()            // lay out now so the new size reaches the frame sooner
      pending = { id: ++seq, idx: groups.get(w) }
      frame.contentWindow.postMessage({ type: 'check', id: pending.id, width: w, checks: pending.idx.map((i) => list[i].test) }, '*')
    }
    const onMessage = (e) => {
      if (!isRunnerMsg(e, frame)) return
      const msg = e.data
      if (msg.type === 'ready') frame.contentWindow.postMessage({ type: 'render', id: 0, html, css }, '*')
      else if (msg.type === 'rendered') next()
      else if (msg.type === 'checked' && pending && msg.id === pending.id) {
        pending.idx.forEach((i, k) => { results[i] = msg.results[k] || { ok: false } })
        next()
      }
    }
    const timer = setTimeout(finish, timeout)
    window.addEventListener('message', onMessage)
    document.body.appendChild(frame)
  })
}

/** Check results joined with their messages: [{ ok, message, error, width }] and a summary. */
export async function gradeWeb({ html, css, checks }) {
  const list = checks.map(parseCheck)
  const raw = await checkWeb({ html, css, checks: list })
  const items = list.map((c, i) => ({ ok: !!raw[i]?.ok, message: c.message, error: raw[i]?.error || null, width: c.width }))
  return { items, passed: items.filter((x) => x.ok).length, total: items.length, ok: items.every((x) => x.ok) }
}

/** A whole standalone .html file from the two editors (for downloading). */
export function toHtmlFile(html, css) {
  const page = String(html || '')
  const style = `<style>\n${css || ''}\n</style>`
  if (/<\/head>/i.test(page)) return page.replace(/<\/head>/i, `${style}\n</head>`)
  return `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>My page</title>\n${style}\n</head>\n<body>\n${page}\n</body>\n</html>\n`
}

export { isRunnerMsg }
