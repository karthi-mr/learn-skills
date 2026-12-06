// Opening what you build in a real browser tab:
// - a FastAPI app (a project or the Playground's Python tab) runs as a live server behind its own URL —
//   /api/preview/app/<token>/ — and opens at /docs (useLiveApp + LiveAppPanel);
// - anything that only needs a page (a React preview, an HTML & CSS page) is opened with openInNewTab.
import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, Globe, Loader2, RefreshCw, Square, X } from 'lucide-react'

// code that builds a web app (FastAPI / Starlette)
const WEB_APP = /\b(FastAPI|Starlette)\s*\(/
export const buildsWebApp = (sources) => sources.some((c) => WEB_APP.test(c || ''))
export const fullUrl = (path) => new URL(path, window.location.origin).href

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
  const [app, setApp] = useState(null)                  // {running, url, docs, redoc, routes, log, error}
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  const { start, status, stop } = api

  useEffect(() => {                                     // still running from earlier (another tab, a reload)?
    if (!enabled) return undefined
    let live = true
    status().then((s) => { if (live && s.running) setApp(s) }).catch(() => {})
    return () => { live = false }
  }, [enabled]) // eslint-disable-line react-hooks/exhaustive-deps -- once per page / when it starts building an app

  // (Re)start with the latest code and open it in a new tab — at /docs when the app has one
  const open = useCallback(async () => {
    setStarting(true); setError('')
    try {
      await openInNewTab(async () => {
        const res = await start()
        setApp(res)
        return res.running ? res.url.replace(/\/$/, '') + (res.docs ?? '/') : null
      }, 'Starting your app…')
    } catch (e) { setError(e.message) } finally { setStarting(false) }
  }, [start])
  const refresh = useCallback(async () => {
    try { const s = await status(); setApp((a) => (s.running ? s : { ...a, running: false, stopped: true })) } catch (e) { setError(e.message) }
  }, [status])
  const halt = useCallback(async () => {
    try { await stop(); setApp(null) } catch (e) { setError(e.message) }
  }, [stop])
  return { app, starting, error, open, refresh, stop: halt, close: () => setApp(null) }
}

export function OpenAppButton({ live, disabled, className = 'btn btn-ghost', icon = 16 }) {
  return (
    <button type="button" className={className} onClick={live.open} disabled={disabled || live.starting}
      title={live.app?.running ? 'Restart the app with your latest code and open it in a new tab' : 'Run your app as a live server and open it in a new browser tab (at /docs)'}>
      {live.starting ? <Loader2 size={icon} className="spin" /> : <Globe size={icon} />} {live.starting ? 'Starting…' : live.app?.running ? 'Restart & open app' : 'Open app'}
    </button>
  )
}

// The live app: its URL (open it, copy it), /docs and /redoc, its GET routes, and what it printed.
export function LiveAppPanel({ live }) {
  const { app } = live
  if (!app) return null
  if (!app.running) {
    return (
      <div className="pe-run pe-app">
        <div className="pe-run-head"><Globe size={14} /> {app.error ? 'Your app didn\'t start' : 'Your app stopped'}
          <span className="grow" /><button type="button" className="icon-btn" onClick={live.close} aria-label="Close"><X size={13} /></button></div>
        {app.error ? <pre className="pyrun-out err">{app.error}</pre>
          : <p className="muted small">It stops after 15 idle minutes or when you open another app. Press <b>Open app</b> to start it again.</p>}
        {app.log && <pre className="pyrun-out">{app.log}</pre>}
      </div>
    )
  }
  const base = app.url.replace(/\/$/, '')
  const link = (path) => fullUrl(base + path)
  const hidden = ['/docs', '/redoc', '/openapi.json', '/docs/oauth2-redirect']
  const gets = (app.routes || []).filter((r) => r.methods.includes('GET') && !r.path.includes('{') && !hidden.includes(r.path))
  return (
    <div className="pe-run pe-app">
      <div className="pe-run-head"><span className="pe-app-dot" aria-hidden /> Your app is running
        <span className="grow" />
        <button type="button" className="btn btn-ghost btn-xs" onClick={live.refresh} title="Show the latest of what your app printed"><RefreshCw size={13} /> Refresh log</button>
        <button type="button" className="btn btn-ghost btn-xs" onClick={live.stop} title="Stop the app"><Square size={12} /> Stop</button>
      </div>
      <div className="pe-app-url">
        <a href={link(app.docs || '/')} target="_blank" rel="noopener noreferrer"><code>{link(app.docs || '/')}</code></a>
        <button type="button" className="btn btn-ghost btn-xs" onClick={() => navigator.clipboard?.writeText(link('/'))} title="Copy the app's base URL (for curl, Postman or a frontend)">Copy URL</button>
      </div>
      <div className="pe-app-links">
        {app.docs && <a className="chip" href={link(app.docs)} target="_blank" rel="noopener noreferrer"><ExternalLink size={12} /> API docs ({app.docs})</a>}
        {app.redoc && <a className="chip" href={link(app.redoc)} target="_blank" rel="noopener noreferrer"><ExternalLink size={12} /> ReDoc</a>}
        {gets.slice(0, 12).map((r) => <a key={r.path} className="chip" href={link(r.path)} target="_blank" rel="noopener noreferrer"><code>GET {r.path}</code></a>)}
      </div>
      <p className="muted small">Changed your code? Press <b>Restart &amp; open app</b> (data kept in memory starts over). A tab you already have open keeps working — just refresh it.</p>
      {app.log ? <pre className="pyrun-out">{app.log}</pre> : <pre className="pyrun-out muted">(nothing printed yet — print() and logging output from your app appears here; press Refresh log)</pre>}
    </div>
  )
}
