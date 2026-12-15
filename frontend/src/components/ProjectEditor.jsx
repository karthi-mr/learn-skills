// Write a module project in the browser instead of uploading it. Like the Playground's code tabs: a file explorer
// (new file / new folder, rename, drag onto a folder to move, delete) next to the editor, with a tab for each open
// file. "Run" executes a single-file program, "Check my code" runs the real grader without saving (practice), "Paste
// code" replaces a file with code from elsewhere, and "Submit for grading" saves a submission like an upload does.
// Web-app projects (FastAPI) also get "Run" (starts the app here) and "Open app": the files run as a live server and open in a new browser tab at
// their own URL — /scalar (the API reference it opens at), /docs (Swagger UI), /redoc and every route — with the app's printed output shown here. React
// projects (.jsx / .tsx) get "Preview": the files built and opened in a new tab.
// Work in progress (files and empty folders) is kept in this browser.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ClipboardPaste, Eye, FlaskConical, Footprints, Loader2, Play, RotateCcw, ShieldCheck, Terminal, X } from 'lucide-react'
import { api } from '../api'
import { storeKey } from '../lib/savedProject'
import CodeEditor from './CodeEditor'
import EditorSettingsButton from './EditorSettings'
import { confirmDialog } from './Dialog'
import FileExplorer from '../playground/FileExplorer'
import { LiveAppPanel, OpenAppButton, buildsWebApp, openInNewTab, useLiveApp } from './LiveApp'
import { FileTabs } from '../playground/CodeProject'
import { deleteFolder, dirName, maxFiles, renameFolder } from '../playground/projectFiles'


const Visualizer = lazy(() => import('./widgets/Visualizer'))
const EXPLORER_KEY = 'skillforge.project.explorer'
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
  files[data.entrypoint] = data.starter ?? `${c} ${data.title}\n${c} Write your solution here — see the Brief for what it must do.\n`
  for (const [path, content] of Object.entries(data.starter_files || {})) files[path] = content
  return files
}
function load(key) {
  try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v && typeof v === 'object' && Object.keys(v).length ? v : null } catch { return null }
}
function loadList(key) {
  try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return Array.isArray(v) ? v.filter((d) => typeof d === 'string') : null } catch { return null }
}
function loadFolders(key) {
  try { const v = JSON.parse(localStorage.getItem(`${key}.folders`) || '[]'); return Array.isArray(v) ? v.filter((d) => typeof d === 'string') : [] } catch { return [] }
}
// a project that builds a web app (FastAPI / Starlette) runs live; a React one is previewed
const isWebAppProject = (topic, main, files) => main.endsWith('.py') && (topic === 'fastapi' || buildsWebApp(Object.values(files)))
const isReactProject = (main) => /\.(jsx|tsx)$/.test(main)

const readExplorer = () => { try { return localStorage.getItem(EXPLORER_KEY) !== '0' } catch { return true } }

export default function ProjectEditor({ data, topic, module, onSubmit, renderCheck, tall = false }) {
  const key = storeKey(topic, module)
  const main = data.entrypoint
  const starter = useMemo(() => startFiles(data), [data])
  // Saved code wins, but starter files that are new since you last opened the project are added (a project that was
  // split into several files after you started it shows them too; your own code isn't touched). Files the editor has
  // already offered are remembered, so one you deleted or renamed doesn't come back.
  const [saved] = useState(() => { const v = load(key); return v && v[main] != null ? v : null })
  const [offered] = useState(() => loadList(`${key}.starter-paths`))
  const added = useMemo(() => (saved ? Object.keys(starter).filter((p) => !(p in saved) && !offered?.includes(p)) : []), [saved, offered, starter])
  useEffect(() => {
    try { localStorage.setItem(`${key}.starter-paths`, JSON.stringify([...new Set([...(offered || []), ...Object.keys(starter)])])) } catch { /* not remembered */ }
  }, [key, offered, starter])
  const [files, setFiles] = useState(() => (saved ? { ...saved, ...Object.fromEntries(added.map((p) => [p, starter[p]])) } : starter))
  const layoutKey = `${key}.layout-seen`
  const [newLayout, setNewLayout] = useState(() => {
    try { if (localStorage.getItem(layoutKey)) return false } catch { /* ask anyway */ }
    return added.length > 0 && saved[main] !== starter[main]
  })
  const dismissLayout = () => { setNewLayout(false); try { localStorage.setItem(layoutKey, '1') } catch { /* not remembered */ } }
  const useNewLayout = async () => {
    const old = `previous/${main}.txt`
    if (!await confirmDialog({ title: 'Switch to the new file layout?', message: `Every file goes back to the new starter. Your earlier ${main} is kept as ${old} so you can copy your code into the new files.`, confirmLabel: 'Switch layout' })) return
    setFiles({ ...starter, [old]: files[main] }); setTabs([main, old]); setActive(main); setRun(null); setCheck(null)
    dismissLayout()
  }
  const [folders, setFolders] = useState(() => loadFolders(key))    // empty folders you made (others come from the paths)
  const [tabs, setTabs] = useState([main])                           // the open files
  const [active, setActive] = useState(main)
  const [showExplorer, setShowExplorer] = useState(readExplorer)      // shown unless you hid it
  const [pasting, setPasting] = useState(false)
  const [busy, setBusy] = useState(null)              // 'run' | 'check' | 'submit'
  const [run, setRun] = useState(null)
  const [viz, setViz] = useState(0)                   // >0: the step-through visualizer is open (each click re-runs it)
  const [check, setCheck] = useState(null)
  const [error, setError] = useState('')
  const outRef = useRef(null)
  const webApp = isWebAppProject(topic, main, files)
  const react = isReactProject(main)
  const appApi = useMemo(() => ({
    start: () => api.startProjectApp(topic, module, filesRef.current),
    status: () => api.projectAppStatus(topic, module),
    stop: () => api.stopProjectApp(topic, module),
  }), [topic, module])
  const filesRef = useRef(files)
  filesRef.current = files
  const live = useLiveApp(appApi, webApp)

  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(files)) } catch { /* not remembered */ } }, [key, files])
  useEffect(() => { try { localStorage.setItem(`${key}.folders`, JSON.stringify(folders)) } catch { /* not remembered */ } }, [key, folders])
  useEffect(() => { try { localStorage.setItem(EXPLORER_KEY, showExplorer ? '1' : '0') } catch { /* not remembered */ } }, [showExplorer])
  useEffect(() => {                                   // a tab whose file is gone closes; the editor falls back to the main file
    setTabs((t) => (t.every((p) => p in files) ? t : t.filter((p) => p in files)))
    if (!(active in files)) setActive(main)
  }, [files, active, main])

  const list = useMemo(() => Object.keys(files)
    .sort((a, b) => (a === main ? -1 : b === main ? 1 : a.localeCompare(b)))
    .map((name) => ({ name, content: files[name] })), [files, main])
  const paths = list.map((f) => f.name)
  const ext = extOf(active)
  const runner = RUNNERS[ext]
  const canRun = !!runner && paths.length === 1 && !webApp            // a web app's Run starts its server (OpenAppButton)
  // Visualize the open file, stepping into the project's other files of the same language
  const VIZ = { py: ['python', /\.py$/], js: ['javascript', /\.(m?js)$/], mjs: ['javascript', /\.(m?js)$/], ts: ['typescript', /\.ts$/], sh: ['bash', /\.sh$/] }
  const vizLang = !webApp && VIZ[ext] ? VIZ[ext][0] : null
  const canViz = Boolean(vizLang)
  const RESERVED = ['main.py', 'main.mjs', 'main.ts', 'main.sh', 'out.mjs', 'package.json', 'tsconfig.json']
  const vizFiles = canViz ? list.filter((f) => f.name !== active && !RESERVED.includes(f.name) && VIZ[ext][1].test(f.name)).map((f) => ({ name: f.name, content: f.content })) : []
  const setActiveCode = (code) => setFiles((f) => ({ ...f, [active]: code }))

  // the explorer: open, add, rename / move, delete — files and folders
  const keepFolder = (path) => { const d = dirName(path); if (d) setFolders((fs) => (fs.includes(d) ? fs : [...fs, d])) }
  const openFile = (path) => { setTabs((t) => (t.includes(path) ? t : [...t, path])); setActive(path) }
  const closeTab = (path) => {
    setTabs((t) => t.filter((p) => p !== path))
    if (active === path) setActive(tabs.filter((p) => p !== path).at(-1) || main)
  }
  const addFile = (path) => { setFiles((f) => ({ ...f, [path]: '' })); openFile(path) }
  const addFolder = (path) => setFolders((fs) => [...fs, path])
  const renameFile = (from, to) => {
    setFiles((f) => { const n = {}; for (const [p, c] of Object.entries(f)) n[p === from ? to : p] = c; return n })
    setTabs((t) => t.map((p) => (p === from ? to : p)))
    if (active === from) setActive(to)
    keepFolder(from)
  }
  const moveFolder = (from, to) => {
    const next = renameFolder(list, folders, from, to)
    const move = (p) => (p === from ? to : p.startsWith(`${from}/`) ? to + p.slice(from.length) : p)
    setFiles(Object.fromEntries(next.files.map((f) => [f.name, f.content])))
    setFolders(next.folders)
    setTabs((t) => t.map(move))
    setActive((a) => move(a))
    keepFolder(from)
  }
  const removeFile = async (path) => {
    if (files[path]?.trim() && !await confirmDialog({ title: `Delete ${path}?`, message: 'Its code is removed from this editor.', confirmLabel: 'Delete file', danger: true })) return
    setFiles((f) => { const n = { ...f }; delete n[path]; return n })
    keepFolder(path)
  }
  const removeFolder = async (path) => {
    const gone = list.filter((f) => f.name.startsWith(`${path}/`))
    if (gone.some((f) => f.content.trim())
      && !await confirmDialog({ title: `Delete ${path}/?`, message: `The folder and its ${gone.length} file${gone.length === 1 ? '' : 's'} are removed from this editor.`, confirmLabel: 'Delete', danger: true })) return
    const next = deleteFolder(list, folders, path)
    setFiles(Object.fromEntries(next.files.map((f) => [f.name, f.content])))
    setFolders(next.folders)
    keepFolder(path)
  }
  const reset = async () => {
    if (!await confirmDialog({ title: 'Start again from the starter code?', message: 'Every file goes back to how the project starts — your changes, new files and folders in this editor are lost.', confirmLabel: 'Reset to starter', danger: true })) return
    setFiles(starter); setFolders([]); setTabs([main]); setActive(main); setRun(null); setCheck(null)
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
  // A React project, built and opened in a new tab (its default export, or every component it exports)
  const doPreview = async () => {
    setBusy('preview'); setError('')
    try {
      await openInNewTab(async () => {
        const res = await api.previewReactProject(topic, module, files)
        if (!res.ok) { setRun({ exit_code: 1, stdout: '', stderr: res.error }); return null }
        return `/api/preview/${res.preview_id}`
      }, 'Building your preview…')
    } catch (e) { setError(e.message) } finally { setBusy(null) }
  }

  const doSubmit = async (which = files) => {
    try { localStorage.setItem(key, JSON.stringify(which)) } catch { /* not remembered */ }
    setBusy('submit'); setError('')
    try { await onSubmit(which) } catch (e) { setError(e.message) } finally { setBusy(null) }
  }

  const openFiles = tabs.filter((p) => p in files).map((p) => ({ name: p, content: files[p] }))
  return (
    <div className="proj-editor">
      <div className="pe-head">
        <span className="muted small">{paths.length} file{paths.length === 1 ? '' : 's'} · <code>{main}</code> is graded</span>
        <span className="grow" />
        <button type="button" className="btn btn-ghost btn-xs" onClick={() => setPasting(true)} title="Paste code from your own editor"><ClipboardPaste size={13} /> Paste code</button>
        <button type="button" className="btn btn-ghost btn-xs" onClick={reset} title="Go back to the starter code"><RotateCcw size={13} /> Reset</button>
        <EditorSettingsButton compact />
      </div>

      {newLayout && (
        <div className="pe-layout-note" role="status">
          <span><strong>This project now has {Object.keys(starter).length} files</strong>, split by what each part does (see <em>Project layout</em> in the brief).
            {' '}{added.length === 1 ? 'The new file was' : `The ${added.length} new files were`} added to the explorer; your code in <code>{main}</code> is unchanged.</span>
          <span className="grow" />
          <button type="button" className="btn btn-primary btn-xs" onClick={useNewLayout}>Use the new layout</button>
          <button type="button" className="btn btn-ghost btn-xs" onClick={dismissLayout}>Keep my code</button>
        </div>
      )}
      <div className="pg-editor pe-code">
        <div className={`pg-ide ${showExplorer ? 'with-fx' : ''}`}>
          {showExplorer && (
            <FileExplorer lang="project" title="Project files" files={list} folders={folders} mainName={main} current={active}
              onOpen={openFile} onCreateFile={addFile} onCreateFolder={addFolder} onRenameFile={renameFile} onRenameFolder={moveFolder}
              onDeleteFile={removeFile} onDeleteFolder={removeFolder} onImport={() => {}} onHide={() => setShowExplorer(false)}
              limit={maxFiles('project')} newFileExt={extOf(main) || 'txt'} mainTag="main" mainTitle="graded — the file the grader runs; it can't be renamed or deleted" />
          )}
          <div className="pg-ide-main">
            <FileTabs files={openFiles} mainName={main} active={active} onSelect={setActive} onClose={closeTab}
              explorerShown={showExplorer} onShowExplorer={() => setShowExplorer(true)} />
            <CodeEditor key={active} value={files[active] ?? ''} onChange={setActiveCode} lang={LANG[ext] || 'text'} tabSize={ext === 'py' ? 4 : 2}
              minHeight={tall ? 560 : 380} label={`${active} code`} onRun={webApp ? live.restart : canRun ? doRun : doCheck}
              files={list} fileName={active} />
          </div>
        </div>
      </div>

      <div className="pe-actions">
        {canRun && (
          <button type="button" className="btn btn-ghost" onClick={doRun} disabled={!!busy} title="Run this file and see its output (⌘/Ctrl + Enter)">
            {busy === 'run' ? <Loader2 size={16} className="spin" /> : <Play size={16} />} Run
          </button>
        )}
        {canViz && (
          <button type="button" className="btn btn-ghost" onClick={() => setViz((n) => n + 1)}
            title="Run this file one line at a time and see its variables and objects (it can import your other files)">
            <Footprints size={16} /> Visualize
          </button>
        )}
        {webApp && <OpenAppButton live={live} disabled={!!busy} />}
        {react && (
          <button type="button" className="btn btn-ghost" onClick={doPreview} disabled={!!busy} title="Build your components and open them in a new browser tab">
            {busy === 'preview' ? <Loader2 size={16} className="spin" /> : <Eye size={16} />} Preview
          </button>
        )}
        <button type="button" className="btn btn-ghost" onClick={doCheck} disabled={!!busy} title="Run every grading check — nothing is saved">
          {busy === 'check' ? <Loader2 size={16} className="spin" /> : <ShieldCheck size={16} />} Check my code
        </button>
        <button type="button" className="btn btn-primary" onClick={() => doSubmit()} disabled={!!busy}>
          {busy === 'submit' ? <Loader2 size={16} className="spin" /> : <FlaskConical size={16} />} Submit for grading
        </button>
        <span className="muted small pe-note">
          {live.starting ? 'Starting your app…' : busy === 'preview' ? 'Building your preview…' : busy === 'check' || busy === 'submit' ? 'Running the hidden tests — this can take 10–30 seconds…' : 'Saved in this browser as you type. Check is practice; Submit records a score.'}
        </span>
      </div>
      {(error || live.error) && <div className="form-error">{error || live.error}</div>}

      <div ref={outRef}>
        {canViz && viz > 0 && (
          <Suspense fallback={<div className="viz-loading muted"><Loader2 size={16} className="spin" /> Loading…</div>}>
            <Visualizer key={viz} language={vizLang} code={files[active]} files={vizFiles} mainName={active} onClose={() => setViz(0)} />
          </Suspense>
        )}
        {run && (
          <div className="pe-run">
            <div className="pe-run-head"><Terminal size={14} /> Output <span className="muted small">{run.exit_code === 0 ? '✓ finished' : `exit code ${run.exit_code}`}{run.duration_ms != null ? ` · ${run.duration_ms} ms` : ''}</span>
              <span className="grow" /><button type="button" className="icon-btn" onClick={() => setRun(null)} aria-label="Close the output"><X size={13} /></button></div>
            {run.stdout && <pre className="pyrun-out">{run.stdout}</pre>}
            {run.stderr && <pre className="pyrun-out err">{run.stderr}</pre>}
            {!run.stdout && !run.stderr && <pre className="pyrun-out muted">(no output — print something to see it here; the grader tests your functions directly)</pre>}
          </div>
        )}
        {webApp && <LiveAppPanel live={live} />}
        {check && renderCheck(check, () => setCheck(null))}
      </div>

      {pasting && <PasteDialog paths={paths} active={active} onClose={() => setPasting(false)}
        onApply={(path, code, submitNow) => {
          const next = { ...files, [path]: code }
          try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* not remembered */ }   // keep it even if submitting swaps the editor out
          setFiles(next); openFile(path); setPasting(false)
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
  return createPortal(                              // on <body>, above the sticky top bar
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
    </div>,
    document.body,
  )
}

