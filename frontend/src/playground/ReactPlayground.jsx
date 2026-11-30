// Playground → React: edit a component on the left, see it render on the right.
// The server bundles the code with esbuild in the sandbox (nothing runs on the server); the preview page is served
// with a CSP `sandbox` header, so it runs in an opaque origin with no network and can't touch this app's storage.
// Console output, errors and the page height come back over postMessage.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Atom, ExternalLink, Loader2, Play, RotateCcw, Terminal, Trash2 } from 'lucide-react'
import { api } from '../api'
import CodeEditor from '../components/CodeEditor'
import { esbuildProblems } from '../lib/problems'
import EXAMPLES from './react-examples.json'
import { HandoffBanner, useHandoff } from './HandoffBanner'
import SplitPane from '../components/SplitPane'
import EditorSettingsButton from '../components/EditorSettings'
import FocusView, { FocusButton, useFocusShortcut } from './FocusView'

const STORE = 'skillforge.playground.react'
const AUTO_DELAY = 900
const load = () => { try { return JSON.parse(localStorage.getItem(STORE) || 'null') } catch { return null } }

export default function ReactPlayground({ onShareData }) {
  const { handoff, backup, close } = useHandoff('react', load())
  const saved = handoff ? { ...(load() || {}), ...handoff.payload } : load()
  const [lang, setLang] = useState(saved?.lang || EXAMPLES[0].lang)
  const [code, setCode] = useState(saved?.code || EXAMPLES[0].code)
  const [auto, setAuto] = useState(saved?.auto ?? true)
  const [previewId, setPreviewId] = useState(null)
  const [error, setError] = useState('')
  const [logs, setLogs] = useState([])
  const [height, setHeight] = useState(360)
  const [running, setRunning] = useState(false)
  const [compiledAt, setCompiledAt] = useState(null)
  const frameRef = useRef(null)
  const [focus, setFocus] = useState(false)
  const anchor = useRef(null)
  useFocusShortcut(anchor, focus, () => setFocus((f) => !f))
  const lastRun = useRef('')

  useEffect(() => { try { localStorage.setItem(STORE, JSON.stringify({ lang, code, auto })) } catch { /* not remembered */ } }, [lang, code, auto])
  useEffect(() => { onShareData?.(() => ({ code, lang })) })

  useEffect(() => {
    const onMessage = (e) => {
      if (!frameRef.current || e.source !== frameRef.current.contentWindow) return
      const msg = e.data
      if (!msg || msg.__skillforge !== true) return
      if (msg.type === 'size') {
        const h = Number(msg.args?.[0])
        if (Number.isFinite(h)) setHeight(Math.min(Math.max(h + 4, 200), 900))
        return
      }
      setLogs((prev) => [...prev, { type: msg.type, text: (msg.args || []).join(' ') }].slice(-200))
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  const run = useCallback(async (src = code, l = lang) => {
    lastRun.current = `${l}\n${src}`
    setRunning(true)
    try {
      const res = await api.runReact(src, l)
      if (lastRun.current !== `${l}\n${src}`) return        // a newer run started meanwhile
      if (res.ok) {
        setLogs([])
        setError('')
        setPreviewId(res.preview_id)
        setCompiledAt(Date.now())
      } else {
        setError(res.error)                                 // keep the last good preview on screen
      }
    } catch (e) {
      setError(e.status === 429 ? 'Too many runs in a minute — wait a moment, then press Run.' : e.message)
    } finally {
      setRunning(false)
    }
  }, [code, lang])

  // first render, then auto-run after a pause in typing
  useEffect(() => { run() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!auto || lastRun.current === `${lang}\n${code}`) return undefined
    const id = setTimeout(() => run(), AUTO_DELAY)
    return () => clearTimeout(id)
  }, [code, lang, auto, run])

  const loadExample = (ex) => {
    setLang(ex.lang); setCode(ex.code); setError('')
    run(ex.code, ex.lang)
  }

  const runButton = (
    <button className="btn btn-run" onClick={() => run()} disabled={running}>
      {running ? <Loader2 size={16} className="spin" /> : <Play size={16} />} Run
    </button>
  )
  const status = (
    <>
      {!running && error && <span className="status s-bad">✗ compile error</span>}
      {!running && !error && compiledAt && <span className="status s-good">✓ compiled</span>}
    </>
  )
  const langSwitch = (
    <div className="rx-seg" role="group" aria-label="Language">
      {['jsx', 'tsx'].map((l) => (
        <button key={l} type="button" aria-pressed={lang === l} className={lang === l ? 'on' : ''} onClick={() => setLang(l)}>{l.toUpperCase()}</button>
      ))}
    </div>
  )
  const editor = <CodeEditor value={code} onChange={setCode} lang={lang} tabSize={2} onRun={() => run()} minHeight={420} label="React component code" problems={esbuildProblems(error)} />
  const preview = (
    <>
      {error && <pre className="pyrun-out err reactrun-err rx-error">{error}</pre>}
      <div className={`rx-frame ${error ? 'stale' : ''}`}>
        {previewId
          ? <iframe key={previewId} ref={frameRef} title="React preview" src={`/api/preview/${previewId}`} referrerPolicy="no-referrer" style={{ height }} />
          : <div className="rx-empty muted small">{running ? 'Compiling…' : 'Press Run to see your component.'}</div>}
      </div>
    </>
  )
  const consoleLog = (
    <>
      {logs.length === 0 && <pre className="log muted">console.log output and runtime errors show up here</pre>}
      {logs.map((l, i) => <pre key={i} className={`log log-${l.type}`}>{l.text}</pre>)}
    </>
  )
  const clearLogs = logs.length > 0 && <button type="button" className="link-btn small" onClick={() => setLogs([])}><Trash2 size={12} /> clear</button>

  if (focus) {
    return (
      <div className="pg-lang rx" ref={anchor}>
        <div className="pgf-placeholder card">
          <span className="muted">Focus view is on.</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFocus(false)}>Leave focus view</button>
        </div>
        <FocusView anchor={anchor} onClose={() => setFocus(false)} label="React focus view" kind="react" defaultShare={0.45}
          head={(
            <>
              <span className="pg-badge"><Atom size={14} /> App.{lang}</span>
              {langSwitch}
              {runButton}
              <label className="rx-auto small"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Auto-run</label>
              <span className="pgf-status">{running ? <span className="muted small"><Loader2 size={13} className="spin" /> compiling…</span> : status}</span>
              <span className="grow" />
              <span className="muted small pgf-hint">⌘/Ctrl + Enter runs · Esc leaves</span>
              <EditorSettingsButton compact />
              <FocusButton on onToggle={() => setFocus(false)} />
            </>
          )}
          editor={editor}
          dock={(
            <>
              <section className="pgf-pane pgf-out pgf-preview" aria-label="Preview">
                <div className="pgf-label">Preview <span className="grow" />
                  {previewId && <a className="link-btn small" href={`/api/preview/${previewId}`} target="_blank" rel="noreferrer noopener"><ExternalLink size={12} /> new tab</a>}
                </div>
                <div className="pgf-scroll pgf-frame-box">{preview}</div>
              </section>
              <section className="pgf-pane pgf-in" aria-label="Console">
                <div className="pgf-label"><Terminal size={13} /> Console <span className="grow" />{clearLogs}</div>
                <div className="pgf-scroll reactrun-console">{consoleLog}</div>
              </section>
            </>
          )} />
      </div>
    )
  }

  return (
    <div className="pg-lang rx" ref={anchor}>
      <HandoffBanner info={handoff} onClose={close} onRestore={backup?.code && backup.code !== handoff?.payload.code ? () => { setLang(backup.lang || 'jsx'); setCode(backup.code); run(backup.code, backup.lang || 'jsx') } : null} />
      <p className="muted small pg-note">
        React 19 with react-router-dom, react-hook-form + zod, zustand and @tanstack/react-query · your file must
        <code> export default</code> a component · the preview is isolated with no network access · your code is saved in this browser
      </p>
      <div className="pg-examples">
        <span className="muted small">Examples:</span>
        {EXAMPLES.map((ex) => <button key={ex.id} type="button" className="chip-btn" onClick={() => loadExample(ex)}>{ex.label}</button>)}
      </div>
      <SplitPane id="react-playground" stackBelow={860} className="rx-grid" label="Resize the code and preview"
        left={(
        <div className="playground pyrun rx-editor">
          <div className="pg-head">
            <span className="pg-badge"><Atom size={14} /> App.{lang}</span>
            {langSwitch}
            <button className="icon-btn" onClick={() => loadExample(EXAMPLES[0])} title="Reset to the first example" aria-label="Reset to the first example"><RotateCcw size={16} /></button>
            <EditorSettingsButton compact />
            <FocusButton on={false} onToggle={() => setFocus(true)} />
          </div>
          <div className="pg-editor">{editor}</div>
          <div className="pyrun-bar">
            {runButton}
            <label className="rx-auto small"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Auto-run as I type</label>
            {status}
          </div>
        </div>

        )}
        right={(
        <div className="rx-side">
          <div className="rx-preview-head">
            <strong>Preview</strong>
            {running && <span className="muted small"><Loader2 size={13} className="spin" /> compiling…</span>}
            <span className="grow" />
            {previewId && (
              <a className="icon-btn" href={`/api/preview/${previewId}`} target="_blank" rel="noreferrer noopener" title="Open the preview in a new tab" aria-label="Open the preview in a new tab"><ExternalLink size={15} /></a>
            )}
          </div>
          {preview}
          <div className="reactrun-console rx-console">
            <div className="reactrun-console-head">
              <Terminal size={13} /> Console <span className="grow" />
              {clearLogs}
            </div>
            {consoleLog}
          </div>
        </div>
        )} />
    </div>
  )
}
