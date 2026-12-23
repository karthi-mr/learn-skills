import { useMemo, useState } from 'react'
import CodeEditor from '../CodeEditor'
import EditorSettingsButton from '../EditorSettings'
import { motion } from 'framer-motion'
import { Loader2, Play, RotateCcw, Terminal } from 'lucide-react'
import { api } from '../../api'
import CodeBlock from '../CodeBlock'

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']

function parse(source) {
  const idx = source.indexOf('\n---\n')
  const head = idx === -1 ? 'GET /' : source.slice(0, idx)
  const code = idx === -1 ? source : source.slice(idx + 5)
  const lines = head.split('\n')
  const [method, path] = lines[0].trim().split(/\s+/)
  const headers = []
  const bodyLines = []
  for (const l of lines.slice(1)) {
    if (!bodyLines.length && /^[A-Za-z0-9-]+:\s/.test(l)) headers.push(l)
    else bodyLines.push(l)
  }
  return { method: (method || 'GET').toUpperCase(), path: path || '/', headers: headers.join('\n'), body: bodyLines.join('\n').trim(), code }
}

export default function Playground({ source }) {
  const initial = useMemo(() => parse(source), [source])
  const [code, setCode] = useState(initial.code)
  const [method, setMethod] = useState(initial.method)
  const [path, setPath] = useState(initial.path)
  const [headers, setHeaders] = useState(initial.headers)
  const [body, setBody] = useState(initial.body)
  const [result, setResult] = useState(null)
  const [running, setRunning] = useState(false)
  const [tab, setTab] = useState('body')

  const reset = () => {
    setCode(initial.code); setMethod(initial.method); setPath(initial.path)
    setHeaders(initial.headers); setBody(initial.body); setResult(null)
  }

  const run = async () => {
    setRunning(true)
    setResult(null)
    try {
      const hdrs = {}
      headers.split('\n').filter((l) => l.includes(':')).forEach((l) => {
        const i = l.indexOf(':')
        hdrs[l.slice(0, i).trim()] = l.slice(i + 1).trim()
      })
      let json
      if (body.trim()) {
        try { json = JSON.parse(body) } catch { setResult({ ok: false, error: 'Request body is not valid JSON.' }); setRunning(false); return }
      }
      const res = await api.playground({ code, method, path, json, headers: hdrs })
      setResult(res)
      setTab('body')
    } catch (e) {
      setResult({ ok: false, error: e.message })
    } finally {
      setRunning(false)
    }
  }

  const status = result?.response?.status
  const tone = !status ? '' : status >= 500 ? 'bad' : status >= 400 ? 'warn' : 'good'
  const showBody = !['GET', 'DELETE', 'OPTIONS'].includes(method) || body
  const framework = /\bFlask\s*\(/.test(code) ? 'Flask' : /\bget_wsgi_application\s*\(/.test(code) ? 'Django' : 'FastAPI'

  return (
    <div className="playground">
      <div className="pg-head">
        <span className="pg-badge"><Terminal size={14} /> Live playground</span>
        <span className="muted small">Runs on a real {framework} server — edit anything, then Run</span>
        <button className="icon-btn" onClick={reset} title="Reset"><RotateCcw size={16} /></button>
        <EditorSettingsButton compact />
      </div>
      <div className="pg-editor">
        <CodeEditor value={code} onChange={setCode} lang="python" tabSize={4} onRun={run} label={`${framework} app code`} />
      </div>
      <div className="pg-request">
        <select value={method} onChange={(e) => setMethod(e.target.value)} className={`method-select m-${method.toLowerCase()}`}>
          {METHODS.map((m) => <option key={m}>{m}</option>)}
        </select>
        <input className="pg-path" value={path} onChange={(e) => setPath(e.target.value)} spellCheck={false} onKeyDown={(e) => e.key === 'Enter' && run()} />
        <button className="btn btn-run" onClick={run} disabled={running}>
          {running ? <Loader2 size={16} className="spin" /> : <Play size={16} />} Run
        </button>
      </div>
      <div className="pg-extra">
        <label>
          <span>Headers</span>
          <textarea value={headers} onChange={(e) => setHeaders(e.target.value)} placeholder="X-API-Key: secret" rows={2} spellCheck={false} />
        </label>
        {showBody && (
          <label>
            <span>JSON body</span>
            <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder='{"name": "value"}' rows={2} spellCheck={false} />
          </label>
        )}
      </div>
      {result && (
        <motion.div className="pg-result" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          {result.ok ? (
            <>
              <div className="pg-result-head">
                <span className={`status s-${tone}`}>{status}</span>
                <div className="tabs">
                  <button className={tab === 'body' ? 'on' : ''} onClick={() => setTab('body')}>Body</button>
                  <button className={tab === 'headers' ? 'on' : ''} onClick={() => setTab('headers')}>Headers</button>
                  {result.stdout && <button className={tab === 'stdout' ? 'on' : ''} onClick={() => setTab('stdout')}>Console</button>}
                </div>
              </div>
              {tab === 'body' && (
                <CodeBlock compact lang={result.response.kind === 'json' ? 'json' : 'text'}
                  code={result.response.kind === 'json' ? JSON.stringify(result.response.body, null, 2) : String(result.response.body || '(empty body)')} />
              )}
              {tab === 'headers' && <CodeBlock compact lang="text" code={Object.entries(result.response.headers).map(([k, v]) => `${k}: ${v}`).join('\n')} />}
              {tab === 'stdout' && <CodeBlock compact lang="text" code={result.stdout} />}
            </>
          ) : (
            <div className="pg-error"><strong>Your code raised an error</strong><pre>{result.error}</pre></div>
          )}
        </motion.div>
      )}
    </div>
  )
}
