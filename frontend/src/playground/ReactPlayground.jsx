// Playground → React: edit a component on the left, see it render on the right.
// The server bundles the code with esbuild in the sandbox (nothing runs on the server); the preview page is served
// with a CSP `sandbox` header, so it runs in an opaque origin with no network and can't touch this app's storage.
// Console output, errors and the page height come back over postMessage.
// Besides App.jsx there can be more files — components/Button.jsx, hooks.js, styles.css… — in the explorer on the
// left; App.jsx imports them (`import Button from './components/Button'`, `import './styles.css'`).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Atom, ExternalLink, Loader2, Play, RotateCcw, Terminal, Trash2 } from 'lucide-react'
import { api } from '../api'
import CodeEditor from '../components/CodeEditor'
import { confirmDialog } from '../components/Dialog'
import { importLineFor, insertImportLine } from '../lib/autoImport'
import { esbuildProblemCounts, esbuildProblems } from '../lib/problems'
import FileExplorer from './FileExplorer'
import { FileTabs } from './CodeProject'
import { baseName, deleteFolder, dirName, fileLang, maxFiles, renameFolder, starterContent } from './projectFiles'
import EXAMPLES from './react-examples.json'
import { HandoffBanner, useHandoff } from './HandoffBanner'
import SplitPane from '../components/SplitPane'
import EditorSettingsButton from '../components/EditorSettings'
import FocusView, { FocusButton, useFocusShortcut } from './FocusView'

const STORE = 'skillforge.playground.react'
const EXPLORER_KEY = 'skillforge.playground.explorer'          // shared with the code tabs
const AUTO_DELAY = 900
const load = () => { try { return JSON.parse(localStorage.getItem(STORE) || 'null') } catch { return null } }
const readExplorer = () => { try { return localStorage.getItem(EXPLORER_KEY) !== '0' } catch { return true } }
const cleanFiles = (list) => (Array.isArray(list) ? list : [])
  .filter((f) => f && typeof f.name === 'string' && !/^App\.(jsx|tsx)$/.test(f.name))
  .slice(0, maxFiles('jsx')).map((f) => ({ name: f.name, content: String(f.content ?? '') }))
const runKey = (l, src, extra) => `${l}\n${src}\n${JSON.stringify(extra)}`
const isCodeFile = (n) => /\.(jsx|tsx|js|ts)$/.test(n)

export default function ReactPlayground({ onShareData }) {
  const { handoff, backup, close } = useHandoff('react', load())
  const saved = handoff ? { ...(load() || {}), ...handoff.payload } : load()
  const [lang, setLang] = useState(saved?.lang || EXAMPLES[0].lang)
  const [code, setCode] = useState(saved?.code || EXAMPLES[0].code)
  const [extra, setExtra] = useState(() => cleanFiles(saved?.files))      // the files besides App.jsx
  const [folders, setFolders] = useState(() => (Array.isArray(saved?.folders) ? saved.folders.filter((d) => typeof d === 'string') : []))
  const [openTabs, setOpenTabs] = useState([])                         // open files besides App.jsx
  const [active, setActive] = useState(null)                           // null = App.jsx
  const [showExplorer, setShowExplorer] = useState(readExplorer)
  const [note, setNote] = useState('')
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

  const mainName = `App.${lang}`
  useEffect(() => { try { localStorage.setItem(STORE, JSON.stringify({ lang, code, auto, files: extra, folders })) } catch { /* not remembered */ } }, [lang, code, auto, extra, folders])
  useEffect(() => { try { localStorage.setItem(EXPLORER_KEY, showExplorer ? '1' : '0') } catch { /* not remembered */ } }, [showExplorer])
  useEffect(() => { onShareData?.(() => ({ code, lang, files: extra, folders })) })
  useEffect(() => { if (!note) return undefined; const t = setTimeout(() => setNote(''), 4000); return () => clearTimeout(t) }, [note])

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

  const run = useCallback(async (src = code, l = lang, ex = extra) => {
    const key = runKey(l, src, ex)
    lastRun.current = key
    setRunning(true)
    try {
      const res = await api.runReact(src, l, ex)
      if (lastRun.current !== key) return                   // a newer run started meanwhile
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
  }, [code, lang, extra])

  // first render, then auto-run after a pause in typing
  useEffect(() => { run() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!auto || lastRun.current === runKey(lang, code, extra)) return undefined
    const id = setTimeout(() => run(), AUTO_DELAY)
    return () => clearTimeout(id)
  }, [code, lang, extra, auto, run])

  const loadExample = async (ex) => {
    const exFiles = cleanFiles(ex.files)
    if (ex.files) {                                     // a multi-file example replaces the other files too
      const mine = extra.filter((f) => f.content.trim() && f.content !== starterContent(lang, f.name))
      if (mine.length && !(await confirmDialog({ title: `Open “${ex.label}”?`, message: `It replaces ${mainName} and your other files (${mine.map((f) => f.name).join(', ')}).`, confirmLabel: 'Open example' }))) return
      setExtra(exFiles); setFolders([]); setOpenTabs(exFiles.filter((f) => isCodeFile(f.name)).slice(0, 3).map((f) => f.name))
    }
    setLang(ex.lang); setCode(ex.code); setError(''); setActive(null)
    run(ex.code, ex.lang, ex.files ? exFiles : extra)
  }

  // ---- files: the explorer and the open tabs ----
  const files = useMemo(() => [{ name: mainName, content: code }, ...extra], [mainName, code, extra])
  const contentOf = (name) => (name === mainName ? code : extra.find((f) => f.name === name)?.content ?? '')
  const setContent = (name, v) => { if (name === mainName) setCode(v); else setExtra((fs) => fs.map((f) => (f.name === name ? { ...f, content: v } : f))) }
  const current = active && extra.some((f) => f.name === active) ? active : mainName
  const openFile = (name) => { if (name !== mainName) setOpenTabs((t) => (t.includes(name) ? t : [...t, name])); setActive(name === mainName ? null : name) }
  const closeTab = (name) => {
    setOpenTabs((t) => {
      const i = t.indexOf(name)
      const next = t.filter((n) => n !== name)
      if (current === name) setActive(next[Math.min(i, next.length - 1)] || null)
      return next
    })
  }
  const keepFolder = (path) => { const d = dirName(path); if (d) setFolders((fs) => (fs.includes(d) ? fs : [...fs, d])) }
  const addFile = (name) => { setExtra((fs) => [...fs, { name, content: starterContent(lang, name) }]); openFile(name) }
  const addFolder = (path) => setFolders((fs) => [...fs, path])
  const renameFile = (from, to) => {
    setExtra((fs) => fs.map((f) => (f.name === from ? { ...f, name: to } : f)))
    setOpenTabs((t) => t.map((n) => (n === from ? to : n)))
    if (active === from) setActive(to)
    keepFolder(from)
    setNote(`Renamed — update the import of ${baseName(from)} in the files that use it`)
  }
  const moveFolder = (from, to) => {
    const next = renameFolder(extra, folders, from, to)
    const move = (p) => (p === from ? to : p.startsWith(`${from}/`) ? to + p.slice(from.length) : p)
    setExtra(next.files); setFolders(next.folders)
    setOpenTabs((t) => t.map(move)); setActive((a) => (a ? move(a) : a))
    keepFolder(from)
  }
  const deleteFile = async (name) => {
    const f = extra.find((x) => x.name === name)
    if (f?.content.trim() && f.content !== starterContent(lang, name) && !(await confirmDialog({ title: `Delete ${name}?`, message: 'Its code is removed from the React tab.', confirmLabel: 'Delete', danger: true }))) return
    setExtra((fs) => fs.filter((x) => x.name !== name)); closeTab(name); keepFolder(name)
  }
  const removeFolder = async (path) => {
    const gone = extra.filter((f) => f.name.startsWith(`${path}/`))
    if (gone.some((f) => f.content.trim() && f.content !== starterContent(lang, f.name))
      && !(await confirmDialog({ title: `Delete ${path}/?`, message: `The folder and its ${gone.length} file${gone.length === 1 ? '' : 's'} are removed.`, confirmLabel: 'Delete', danger: true }))) return
    const next = deleteFolder(extra, folders, path)
    setExtra(next.files); setFolders(next.folders)
    setOpenTabs((t) => t.filter((n) => !next.removed.includes(n)))
    if (next.removed.includes(active)) setActive(null)
    keepFolder(path)
  }
  const importInto = (path, name) => {                // the import line goes into the file you're editing (or App.jsx)
    const target = isCodeFile(current) ? current : mainName
    const line = importLineFor(lang, target, path, name)
    const src = contentOf(target)
    const change = line && insertImportLine(lang, src, line)
    openFile(target)
    if (!change) { setNote(`${baseName(target)} already has it`); return }
    setContent(target, src.slice(0, change.from) + change.insert + src.slice(change.to))
    setNote(`Added to ${baseName(target)}: ${line}`)
  }
  const counts = useMemo(() => esbuildProblemCounts(error), [error])
  const switchLang = (l) => {
    if (l === lang) return
    setLang(l)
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
        <button key={l} type="button" aria-pressed={lang === l} className={lang === l ? 'on' : ''} onClick={() => switchLang(l)}>{l.toUpperCase()}</button>
      ))}
    </div>
  )
  const editorFor = (minHeight) => (
    <div className={`pg-ide ${showExplorer ? 'with-fx' : ''}`}>
      {showExplorer && (
        <FileExplorer lang={lang} files={files} folders={folders} mainName={mainName} current={current} problemsByFile={counts}
          onOpen={openFile} onCreateFile={addFile} onCreateFolder={addFolder} onRenameFile={renameFile} onRenameFolder={moveFolder}
          onDeleteFile={deleteFile} onDeleteFolder={removeFolder} onImport={importInto} onHide={() => setShowExplorer(false)}
          note={`${extra.length}/${maxFiles(lang)} files · App imports them: ./components/Button`} />
      )}
      <div className="pg-ide-main">
        <FileTabs files={[files[0], ...openTabs.map((n) => extra.find((f) => f.name === n)).filter(Boolean)]} mainName={mainName} active={current}
          onSelect={openFile} onClose={closeTab} problemsByFile={counts} explorerShown={showExplorer} onShowExplorer={() => setShowExplorer(true)} />
        {files.map((f) => (
          <div key={f.name} className="pg-file-editor" hidden={f.name !== current}>
            <CodeEditor value={f.content} onChange={(v) => setContent(f.name, v)} lang={f.name === mainName ? lang : fileLang(lang, f.name)} tabSize={2} onRun={() => run()}
              minHeight={minHeight} label={`${f.name} — React code`} problems={esbuildProblems(error, f.name === mainName ? null : f.name)} files={files} fileName={f.name} />
          </div>
        ))}
        {note && <div className="pg-note-line small" role="status">{note}</div>}
      </div>
    </div>
  )
  const editor = editorFor(420)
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
              <span className="pg-badge"><Atom size={14} /> {current}</span>
              {langSwitch}
              {runButton}
              <label className="rx-auto small"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Auto-run</label>
              <span className="pgf-status">{running ? <span className="muted small"><Loader2 size={13} className="spin" /> compiling…</span> : status}</span>
              <span className="grow" />
              <span className="muted small pgf-hint">⌘/Ctrl + Enter runs · ⌘/Ctrl + Shift + F leaves</span>
              <EditorSettingsButton compact />
              <FocusButton on onToggle={() => setFocus(false)} />
            </>
          )}
          editor={editorFor(300)}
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
        React 19 with react-router-dom, react-hook-form + zod, zustand and @tanstack/react-query · <code>App.{lang}</code> must
        <code> export default</code> a component · add components, hooks and CSS files in the explorer and import them · the
        preview is isolated with no network access · your code is saved in this browser
      </p>
      <div className="pg-examples">
        <span className="muted small">Examples:</span>
        {EXAMPLES.map((ex) => <button key={ex.id} type="button" className="chip-btn" onClick={() => loadExample(ex)}>{ex.label}</button>)}
      </div>
      <SplitPane id="react-playground" stackBelow={860} className="rx-grid" label="Resize the code and preview"
        left={(
        <div className="playground pyrun rx-editor">
          <div className="pg-head">
            <span className="pg-badge"><Atom size={14} /> {current}</span>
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
