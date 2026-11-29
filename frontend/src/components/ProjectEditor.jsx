// Write a module project in the browser instead of uploading it: the starter code opens in an editor (one tab per
// file), "Run" executes a single-file program, "Check my code" runs the real grader without saving (practice), "Paste
// code" replaces a file with code from elsewhere, and "Submit for grading" saves a submission like an upload does.
// Work in progress is kept in this browser.
import { useEffect, useMemo, useRef, useState } from 'react'
import { ClipboardPaste, FilePlus2, FlaskConical, Loader2, Play, RotateCcw, ShieldCheck, Terminal, X } from 'lucide-react'
import { api } from '../api'
import CodeEditor from './CodeEditor'
import EditorSettingsButton from './EditorSettings'
import { confirmDialog } from './Dialog'

const storeKey = (t, m) => `skillforge.projectcode.${t}.${m}`
const extOf = (path) => (path.match(/\.([a-z0-9]+)$/i) || [null, ''])[1].toLowerCase()
const LANG = { py: 'python', sh: 'bash', js: 'javascript', mjs: 'javascript', jsx: 'jsx', ts: 'typescript', tsx: 'tsx', sql: 'sql', html: 'html', css: 'css' }
const RUNNERS = {
  py: (code, stdin) => api.runPython(code, stdin),
  sh: (code, stdin) => api.runShell(code, stdin),
  js: (code, stdin) => api.runJavaScript(code, stdin),
  ts: (code, stdin) => api.runTypeScript(code, stdin),
}
const COMMENT = { py: '#', sh: '#', yml: '#', yaml: '#', js: '//', jsx: '//', ts: '//', tsx: '//' }

function startFiles(data) {
  const files = {}
  const c = COMMENT[extOf(data.entrypoint)] || '#'
  files[data.entrypoint] = data.starter ?? `${c} ${data.title}\n${c} Write your solution here — see the Brief tab for what it must do.\n`
  for (const [path, content] of Object.entries(data.starter_files || {})) files[path] = content
  return files
}
function load(key) {
  try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v && typeof v === 'object' && Object.keys(v).length ? v : null } catch { return null }
}

export default function ProjectEditor({ data, topic, module, onSubmit, renderCheck }) {
  const key = storeKey(topic, module)
  const starter = useMemo(() => startFiles(data), [data])
  const [files, setFiles] = useState(() => {
    const saved = load(key)
    return saved && saved[data.entrypoint] != null ? saved : starter
  })
  const [active, setActive] = useState(data.entrypoint)
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')
  const [nameErr, setNameErr] = useState('')
  const [pasting, setPasting] = useState(false)
  const [busy, setBusy] = useState(null)              // 'run' | 'check' | 'submit'
  const [run, setRun] = useState(null)
  const [check, setCheck] = useState(null)
  const [error, setError] = useState('')
  const outRef = useRef(null)

  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(files)) } catch { /* not remembered */ } }, [key, files])
  useEffect(() => { if (!(active in files)) setActive(data.entrypoint) }, [files, active, data.entrypoint])

  const paths = Object.keys(files).sort((a, b) => (a === data.entrypoint ? -1 : b === data.entrypoint ? 1 : a.localeCompare(b)))
  const ext = extOf(active)
  const runner = RUNNERS[ext]
  const canRun = !!runner && paths.length === 1
  const setActiveCode = (code) => setFiles((f) => ({ ...f, [active]: code }))

  const addFile = () => {
    const name = newName.trim().replace(/^\.?\/+/, '')
    if (!/^[A-Za-z0-9_][A-Za-z0-9_.-]*(\/[A-Za-z0-9_][A-Za-z0-9_.-]*)*$/.test(name) || name.split('/').includes('..')) { setNameErr('Use a path like utils.py or tests/test_app.py'); return }
    if (files[name] != null) { setNameErr('That file already exists'); return }
    setFiles((f) => ({ ...f, [name]: '' })); setActive(name); setAdding(false); setNewName(''); setNameErr('')
  }
  const removeFile = async (path) => {
    if (files[path]?.trim() && !await confirmDialog({ title: `Delete ${path}?`, message: 'Its code is removed from this editor.', confirmLabel: 'Delete file', danger: true })) return
    setFiles((f) => { const n = { ...f }; delete n[path]; return n })
  }
  const reset = async () => {
    if (!await confirmDialog({ title: 'Start again from the starter code?', message: 'Every file goes back to how the project starts — your changes in this editor are lost.', confirmLabel: 'Reset to starter', danger: true })) return
    setFiles(starter); setActive(data.entrypoint); setRun(null); setCheck(null)
  }

  const doRun = async () => {
    setBusy('run'); setError(''); setRun(null)
    try { setRun(await runner(files[active], '')) } catch (e) { setError(e.message) } finally { setBusy(null) }
    setTimeout(() => outRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50)
  }
  const doCheck = async () => {
    setBusy('check'); setError(''); setCheck(null)
    try { setCheck(await api.checkProjectCode(topic, module, files)) } catch (e) { setError(e.message) } finally { setBusy(null) }
    setTimeout(() => outRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50)
  }
  const doSubmit = async (which = files) => {
    try { localStorage.setItem(key, JSON.stringify(which)) } catch { /* not remembered */ }
    setBusy('submit'); setError('')
    try { await onSubmit(which) } catch (e) { setError(e.message) } finally { setBusy(null) }
  }

  return (
    <div className="proj-editor">
      <div className="pe-head">
        <div className="pe-tabs" role="tablist" aria-label="Project files">
          {paths.map((p) => (
            <div key={p} className={`pe-tab ${p === active ? 'on' : ''}`}>
              <button type="button" role="tab" aria-selected={p === active} onClick={() => setActive(p)}>{p}{p === data.entrypoint && <span className="pe-main">main</span>}</button>
              {p !== data.entrypoint && <button type="button" className="pe-x" onClick={() => removeFile(p)} aria-label={`Delete ${p}`} title={`Delete ${p}`}><X size={12} /></button>}
            </div>
          ))}
          {adding ? (
            <span className="pe-new">
              <input autoFocus value={newName} onChange={(e) => { setNewName(e.target.value); setNameErr('') }} placeholder="tests/test_app.py" aria-label="New file path"
                onKeyDown={(e) => { if (e.key === 'Enter') addFile(); if (e.key === 'Escape') { setAdding(false); setNameErr('') } }} />
              <button type="button" className="btn btn-ghost btn-xs" onClick={addFile}>Add</button>
            </span>
          ) : (
            <button type="button" className="btn btn-ghost btn-xs" onClick={() => setAdding(true)} title="Add another file to the project"><FilePlus2 size={13} /> File</button>
          )}
        </div>
        <span className="grow" />
        <button type="button" className="btn btn-ghost btn-xs" onClick={() => setPasting(true)} title="Paste code from your own editor"><ClipboardPaste size={13} /> Paste code</button>
        <button type="button" className="btn btn-ghost btn-xs" onClick={reset} title="Go back to the starter code"><RotateCcw size={13} /> Reset</button>
        <EditorSettingsButton compact />
      </div>
      {nameErr && <p className="form-error small">{nameErr}</p>}

      <div className="pg-editor pe-code">
        <CodeEditor key={active} value={files[active] ?? ''} onChange={setActiveCode} lang={LANG[ext] || 'text'} tabSize={ext === 'py' ? 4 : 2}
          minHeight={380} label={`${active} code`} onRun={canRun ? doRun : doCheck} />
      </div>

      <div className="pe-actions">
        {canRun && (
          <button type="button" className="btn btn-ghost" onClick={doRun} disabled={!!busy} title="Run this file and see its output (⌘/Ctrl + Enter)">
            {busy === 'run' ? <Loader2 size={16} className="spin" /> : <Play size={16} />} Run
          </button>
        )}
        <button type="button" className="btn btn-ghost" onClick={doCheck} disabled={!!busy} title="Run every grading check — nothing is saved">
          {busy === 'check' ? <Loader2 size={16} className="spin" /> : <ShieldCheck size={16} />} Check my code
        </button>
        <button type="button" className="btn btn-primary" onClick={() => doSubmit()} disabled={!!busy}>
          {busy === 'submit' ? <Loader2 size={16} className="spin" /> : <FlaskConical size={16} />} Submit for grading
        </button>
        <span className="muted small pe-note">
          {busy === 'check' || busy === 'submit' ? 'Running the hidden tests — this can take 10–30 seconds…' : 'Your code is saved in this browser as you type. Check is practice; Submit records a score.'}
        </span>
      </div>
      {error && <div className="form-error">{error}</div>}

      <div ref={outRef}>
        {run && (
          <div className="pe-run">
            <div className="pe-run-head"><Terminal size={14} /> Output <span className="muted small">{run.exit_code === 0 ? '✓ finished' : `exit code ${run.exit_code}`}{run.duration_ms != null ? ` · ${run.duration_ms} ms` : ''}</span>
              <span className="grow" /><button type="button" className="icon-btn" onClick={() => setRun(null)} aria-label="Close the output"><X size={13} /></button></div>
            {run.stdout && <pre className="pyrun-out">{run.stdout}</pre>}
            {run.stderr && <pre className="pyrun-out err">{run.stderr}</pre>}
            {!run.stdout && !run.stderr && <pre className="pyrun-out muted">(no output — print something to see it here; the grader tests your functions directly)</pre>}
          </div>
        )}
        {check && renderCheck(check, () => setCheck(null))}
      </div>

      {pasting && <PasteDialog paths={paths} active={active} onClose={() => setPasting(false)}
        onApply={(path, code, submitNow) => {
          const next = { ...files, [path]: code }
          try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* not remembered */ }   // keep it even if submitting swaps the editor out
          setFiles(next); setActive(path); setPasting(false)
          if (submitNow) doSubmit(next)
        }} />}
    </div>
  )
}

function PasteDialog({ paths, active, onClose, onApply }) {
  const [path, setPath] = useState(active)
  const [code, setCode] = useState('')
  const area = useRef(null)
  useEffect(() => {
    area.current?.focus()
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    window.addEventListener('keydown', esc, true)
    return () => window.removeEventListener('keydown', esc, true)
  }, [onClose])
  return (
    <div className="dlg-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="dlg-card pe-paste" role="dialog" aria-modal="true" aria-labelledby="pe-paste-title">
        <h2 id="pe-paste-title">Paste your code</h2>
        <p className="muted small">Paste the whole file from your own editor. It replaces what's in the chosen file.</p>
        {paths.length > 1 && (
          <label className="pe-paste-file">File
            <select value={path} onChange={(e) => setPath(e.target.value)}>{paths.map((p) => <option key={p} value={p}>{p}</option>)}</select>
          </label>
        )}
        <textarea ref={area} value={code} onChange={(e) => setCode(e.target.value)} rows={16} spellCheck={false} placeholder={`Paste the code for ${path} here…`} aria-label={`Code for ${path}`} />
        <div className="dlg-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-ghost" disabled={!code.trim()} onClick={() => onApply(path, code, false)}>Replace {path}</button>
          <button type="button" className="btn btn-primary" disabled={!code.trim()} onClick={() => onApply(path, code, true)}><FlaskConical size={15} /> Replace &amp; submit</button>
        </div>
      </div>
    </div>
  )
}
