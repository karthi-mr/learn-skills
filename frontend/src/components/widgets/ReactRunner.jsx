import { useEffect, useRef, useState } from 'react'
import CodeEditor from '../CodeEditor'
import { esbuildProblems } from '../../lib/problems'
import EditorSettingsButton from '../EditorSettings'
import { motion } from 'framer-motion'
import { Atom, Loader2, Play, RotateCcw, Terminal } from 'lucide-react'
import { api } from '../../api'
import { OpenInPlayground } from '../../playground/HandoffBanner'

/**
 * ```jsx-run / ```tsx-run lesson widget.
 * The server compiles the snippet (esbuild, sandboxed) and returns a short-lived preview id; the
 * preview page is served with a CSP `sandbox` directive, so it runs in an opaque origin (it can't
 * read this app's storage or login token) with no network access. It reports console output,
 * errors and its height via postMessage.
 */
export default function ReactRunner({ source, lang = 'jsx' }) {
  const [code, setCode] = useState(source)
  const [previewId, setPreviewId] = useState(null)
  const [compileError, setCompileError] = useState('')
  const [logs, setLogs] = useState([])
  const [height, setHeight] = useState(120)
  const [running, setRunning] = useState(false)
  const frameRef = useRef(null)

  useEffect(() => {
    const onMessage = (e) => {
      if (!frameRef.current || e.source !== frameRef.current.contentWindow) return
      const msg = e.data
      if (!msg || msg.__skillforge !== true) return
      if (msg.type === 'size') {
        const h = Number(msg.args?.[0])
        if (Number.isFinite(h)) setHeight(Math.min(Math.max(h, 60), 640))
        return
      }
      setLogs((prev) => [...prev, { type: msg.type, text: (msg.args || []).join(' ') }].slice(-100))
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  const run = async () => {
    setRunning(true)
    setLogs([])
    setCompileError('')
    try {
      const res = await api.runReact(code, lang)
      if (res.ok) {
        setPreviewId(res.preview_id)
      } else {
        setPreviewId(null)
        setCompileError(res.error)
      }
    } catch (e) {
      setCompileError(e.message)
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="playground pyrun reactrun">
      <div className="pg-head">
        <span className="pg-badge"><Atom size={14} /> Run React{lang === 'tsx' ? ' (TypeScript)' : ''}</span>
        <OpenInPlayground lang={lang} code={code} />
        <span className="muted small">Edit the component and press Run (⌘/Ctrl + Enter)</span>
        <button className="icon-btn" onClick={() => { setCode(source); setPreviewId(null); setLogs([]); setCompileError('') }} title="Reset">
          <RotateCcw size={16} />
        </button>
        <EditorSettingsButton compact />
      </div>
      <div className="pg-editor">
        <CodeEditor value={code} onChange={setCode} lang={lang} tabSize={2} onRun={run} problems={esbuildProblems(compileError)} />
      </div>
      <div className="pyrun-bar">
        <button className="btn btn-run" onClick={run} disabled={running}>
          {running ? <Loader2 size={16} className="spin" /> : <Play size={16} />} Run
        </button>
        {previewId && !compileError && <span className="status s-good">✓ compiled · live preview below</span>}
        {compileError && <span className="status s-bad">✗ compile error</span>}
      </div>
      {compileError && <pre className="pyrun-out err reactrun-err">{compileError}</pre>}
      {previewId && (
        <motion.div className="reactrun-preview" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
          <iframe
            key={previewId}
            ref={frameRef}
            title="React preview"
            src={`/api/preview/${previewId}`}
            // Isolation comes from the preview's own response header `Content-Security-Policy: …
            // sandbox allow-scripts`: the page gets an opaque origin (no access to this app's storage,
            // cookies or DOM) and connect-src 'none' (no network). An iframe `sandbox` attribute
            // without allow-same-origin stops nonce'd scripts from running in Chromium, so it's omitted.
            referrerPolicy="no-referrer"
            style={{ height }}
          />
          {logs.length > 0 && (
            <div className="reactrun-console">
              <div className="reactrun-console-head"><Terminal size={13} /> Console</div>
              {logs.map((l, i) => <pre key={i} className={`log log-${l.type}`}>{l.text}</pre>)}
            </div>
          )}
        </motion.div>
      )}
    </div>
  )
}
