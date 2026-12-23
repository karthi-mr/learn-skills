// Opening what you build in a real browser tab:
// - a FastAPI app (a project or the Playground's Python tab) runs as a live server behind its own URL —
//   /api/preview/app/<token>/ — and opens at its Scalar API reference, /scalar (Swagger UI stays at /docs)
//   (useLiveApp + LiveAppPanel);
// - anything that only needs a page (a React preview, an HTML & CSS page) is opened with openInNewTab.
import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, Globe, Loader2, Play, RefreshCw, RotateCw, Square, X } from 'lucide-react'

// code that builds a web app (FastAPI / Starlette / Flask / Django)
const WEB_APP = /\b(FastAPI|Starlette|Flask|get_wsgi_application)\s*\(/
export const buildsWebApp = (sources) => sources.some((c) => WEB_APP.test(c || ''))
export const fullUrl = (path) => new URL(path, window.location.origin).href
// where an app opens: its Scalar API reference, else Swagger UI, else its home page
const docsPath = (app) => app.scalar || app.docs || '/'

// Open a tab now (so the browser doesn't block it as a popup), then send it to the URL `getUrl` resolves to — or close
// it when that fails. Returns what getUrl returned.
export async function openInNewTab(getUrl, waiting = 'Loading…') {
  const tab = window.open('', '_blank')
  if (tab) {
    tab.opener = null
    try { tab.document.title = waiting; tab.document.body.innerHTML = `<p style="font:15px system-ui;margin:2rem;color:#555">${waiting}</p>` } catch { /* not ours to write */ }
  }
  try {
    const url = await getUrl()
    if (!url) { tab?.close(); return null }
    if (tab) tab.location.href = fullUrl(url); else window.open(fullUrl(url), '_blank', 'noopener')
    return url
  } catch (e) {
    tab?.close()
    throw e
  }
}

// A live app's state and actions. `api` = { start: () => Promise, status: () => Promise, stop: () => Promise }.
export function useLiveApp(api, enabled) {
  const [app, setApp] = useState(null)                  // {running, url, scalar, docs, redoc, routes, log, error}
  const [starting, setStarting] = useState(false)       // Open app, starting it first
  const [restarting, setRestarting] = useState(false)  // Run / Restart
  const [restarted, setRestarted] = useState('')        // "Started ✓" / "Restarted ✓" for a moment
  const [error, setError] = useState('')
  const { start, status, stop } = api

  useEffect(() => {                                     // still running from earlier (another tab, a reload)?
    if (!enabled) return undefined
    let live = true
    status().then((s) => { if (live && s.running) setApp(s) }).catch(() => {})
    return () => { live = false }
  }, [enabled]) // eslint-disable-line react-hooks/exhaustive-deps -- once per page / when it starts building an app

  // Open the app in a new tab — at its API reference (Scalar, else Swagger UI). A running app is opened as it is (no
  // restart, its data kept); one that isn't running (never started, stopped when idle) is started first.
  const open = useCallback(async () => {
    setStarting(true); setError('')
    try {
      await openInNewTab(async () => {
        let res = app?.running ? await status().catch(() => null) : null
        if (!res?.running) res = await start()
        setApp(res)
        return res.running ? res.url.replace(/\/$/, '') + docsPath(res) : null
      }, 'Opening your app…')
    } catch (e) { setError(e.message) } finally { setStarting(false) }
  }, [app, start, status])
  // Run (start the app) or Restart it with the latest code, here — no new tab (an open tab keeps its URL: refresh it
  // to see the new code). The panel below the editor shows its URL, API reference and log.
  const restart = useCallback(async () => {
    const was = Boolean(app?.running)
    setRestarting(true); setRestarted(''); setError('')
    try {
      const res = await start()
      setApp(res)
      if (res.running) { setRestarted(was ? 'Restarted ✓' : 'Running ✓'); setTimeout(() => setRestarted(''), 2500) }
    } catch (e) { setError(e.message) } finally { setRestarting(false) }
  }, [app, start])
  const refresh = useCallback(async () => {
    try { const s = await status(); setApp((a) => (s.running ? s : { ...a, running: false, stopped: true })) } catch (e) { setError(e.message) }
  }, [status])
  const halt = useCallback(async () => {
    try { await stop(); setApp(null) } catch (e) { setError(e.message) }
  }, [stop])
  return { app, starting, restarting, restarted, error, open, restart, refresh, stop: halt, close: () => setApp(null) }
}

// "Run" (starts your app here, no tab — "Restart" once it's running: your latest code) and "Open app" (opens it in a
// new tab; starts it only if it isn't running)
export function OpenAppButton({ live, disabled, className = 'btn btn-ghost', runClassName = 'btn btn-run', icon = 16 }) {
  const busy = disabled || live.starting || live.restarting
  const running = Boolean(live.app?.running)
  return (
    <>
      <button type="button" className={running ? className : runClassName} onClick={live.restart} disabled={busy}
        title={running ? 'Restart your app with your latest code (data kept in memory starts over). A tab you have open keeps working — refresh it.'
          : 'Start your app as a live server (⌘/Ctrl + Enter) — its URL, API reference and log show below'}>
        {live.restarting ? <Loader2 size={icon} className="spin" /> : running ? <RotateCw size={icon} /> : <Play size={icon} />}{' '}
        {live.restarting ? (running ? 'Restarting…' : 'Starting…') : live.restarted || (running ? 'Restart' : 'Run')}
      </button>
      <button type="button" className={className} onClick={live.open} disabled={busy}
        title={live.app?.running ? 'Open your running app in a new tab (it isn\'t restarted)' : 'Run your app as a live server and open its API reference in a new browser tab'}>
        {live.starting ? <Loader2 size={icon} className="spin" /> : <Globe size={icon} />} {live.starting ? 'Opening…' : 'Open app'}
      </button>
    </>
  )
}

// The live app: its URL (open it, copy it), its API reference (Scalar), Swagger UI and ReDoc, its GET routes, and
// what it printed.
export function LiveAppPanel({ live }) {
  const { app } = live
  if (!app) return null
  if (!app.running) {
    return (
      <div className="pe-run pe-app">
        <div className="pe-run-head"><Globe size={14} /> {app.error ? 'Your app didn\'t start' : 'Your app stopped'}
          <span className="grow" /><button type="button" className="icon-btn" onClick={live.close} aria-label="Close"><X size={13} /></button></div>
        {app.error ? <pre className="pyrun-out err">{app.error}</pre>
          : <p className="muted small">It stops after 15 idle minutes or when you open another app. Press <b>Run</b> to start it again.</p>}
        {app.log && <pre className="pyrun-out">{app.log}</pre>}
      </div>
    )
  }
  const base = app.url.replace(/\/$/, '')
  const link = (path) => fullUrl(base + path)
  const hidden = ['/docs', '/redoc', '/openapi.json', '/docs/oauth2-redirect', '/scalar', '/_docs/scalar']
  const gets = (app.routes || []).filter((r) => r.methods.includes('GET') && !r.path.includes('{') && !r.path.includes('<') && !hidden.includes(r.path))
  return (
    <div className="pe-run pe-app">
      <div className="pe-run-head"><span className="pe-app-dot" aria-hidden /> Your app is running
        <span className="grow" />
        <button type="button" className="btn btn-ghost btn-xs" onClick={live.refresh} title="Show the latest of what your app printed"><RefreshCw size={13} /> Refresh log</button>
        <button type="button" className="btn btn-ghost btn-xs" onClick={live.stop} title="Stop the app"><Square size={12} /> Stop</button>
      </div>
      <div className="pe-app-url">
        <a href={link(docsPath(app))} target="_blank" rel="noopener noreferrer"><code>{link(docsPath(app))}</code></a>
        <button type="button" className="btn btn-ghost btn-xs" onClick={() => navigator.clipboard?.writeText(link('/'))} title="Copy the app's base URL (for curl, Postman or a frontend)">Copy URL</button>
      </div>
      <div className="pe-app-links">
        {app.scalar && <a className="chip" href={link(app.scalar)} target="_blank" rel="noopener noreferrer"><ExternalLink size={12} /> API reference ({app.scalar})</a>}
        {app.docs && <a className="chip" href={link(app.docs)} target="_blank" rel="noopener noreferrer"><ExternalLink size={12} /> Swagger UI ({app.docs})</a>}
        {app.redoc && <a className="chip" href={link(app.redoc)} target="_blank" rel="noopener noreferrer"><ExternalLink size={12} /> ReDoc</a>}
        {gets.slice(0, 12).map((r) => <a key={r.path} className="chip" href={link(r.path)} target="_blank" rel="noopener noreferrer"><code>GET {r.path}</code></a>)}
      </div>
      <p className="muted small">Changed your code? Press <b>Restart</b> to run the new code (data kept in memory starts over), then refresh the app's tab — or press <b>Open app</b> for a new one.</p>
      {app.log ? <pre className="pyrun-out">{app.log}</pre> : <pre className="pyrun-out muted">(nothing printed yet — print() and logging output from your app appears here; press Refresh log)</pre>}
    </div>
  )
}
