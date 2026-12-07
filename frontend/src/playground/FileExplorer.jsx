// The code tabs' file explorer (VS Code's): every file and folder of the tab as a tree — main.py on top, packages
// and folders you can open and close, new file / new folder (here or inside a folder), rename (F2 or double-click),
// delete, drag a file onto a folder to move it, and "Import into …" which writes the right import line
// (`from shapes.area import square`, `import { add } from './lib/math.js'`, `source ./lib/greet.sh`) into the file
// you're editing. The React tab, the notebook's working folder and the Git playground's repository use it too: there
// `badges` mark files (git status), a module project's editor uses it too (lang 'project': any plain file name), `readOnly` files can't be changed (the notebook's sample data) and `onUpload`
// adds files from this computer.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronDown, ChevronRight, ChevronsDownUp, Copy, FileCode2, FileJson, FilePlus2, FileText, Folder, FolderOpen,
  FolderPlus, Import, Lock, Package, Pencil, Play, Trash2, Upload, X,
} from 'lucide-react'
import { fileExports, importLineFor, pythonModuleOf } from '../lib/autoImport'
import {
  allFolders, baseName, dirName, fileNameProblem, fileTree, folderNameProblem, isPythonLike, joinPath, maxFiles, nextFileName, nextFolderName,
} from './projectFiles'

const REACT_CODE = /\.(jsx|tsx|js|ts|css)$/
const CODE_EXT = { python: /\.py$/, notebook: /\.py$/, javascript: /\.m?js$/, typescript: /\.ts$/, bash: /\.sh$/, jsx: REACT_CODE, tsx: REACT_CODE }
const fileIcon = (name) => (/\.json$/.test(name) ? FileJson : /\.(txt|csv|tsv|md)$/.test(name) || !name.includes('.') ? FileText : FileCode2)

/** The line that reads a data file from the main file (for "Copy path"). */
function dataLine(lang, path) {
  if (lang === 'jsx' || lang === 'tsx') return importLineFor(lang, '', path) || `'./${path}'`
  if (lang === 'git') return `cat ${path}`
  if (lang === 'notebook' && /\.(csv|tsv)$/.test(path)) return `pd.read_csv("${path}"${path.endsWith('.tsv') ? ', sep="\\t"' : ''})`
  if (isPythonLike(lang)) return path.endsWith('.json') ? `json.load(open("${path}"))` : `open("${path}").read()`
  if (lang === 'bash') return `cat ${path}`
  return `readFileSync('${path}', 'utf8')`
}

const WIDTH_KEY = 'skillforge.explorer.width'
const MIN_W = 150
const MAX_W = 520
const readWidth = () => {
  try { const w = Number(localStorage.getItem(WIDTH_KEY)); return w >= MIN_W && w <= MAX_W ? w : null } catch { return null }
}

export default function FileExplorer({
  lang, files, folders, mainName, current, problemsByFile = {}, onOpen, onCreateFile, onCreateFolder, onRenameFile,
  onRenameFolder, onDeleteFile, onDeleteFolder, onImport, onHide, limit = maxFiles(lang), badges = {}, readOnly = null,
  importInto = null, onUpload = null, disabled = false, note = null, title = 'Explorer', after = null, newFileExt = null,
  mainTag = 'runs', mainTitle = 'the file that runs',
}) {
  const [closed, setClosed] = useState(() => new Set())       // folders you closed
  const [edit, setEdit] = useState(null)                       // { kind: 'file'|'folder', parent, from (rename) | null, value, error }
  const editRef = useRef(null)
  editRef.current = edit
  const commitRef = useRef(null)
  // its width: drag the right edge (or arrow keys on it) — remembered in this browser; double-click resets it
  const [width, setWidth] = useState(readWidth)
  const resizeTo = (w, el) => {
    const room = el?.parentElement?.getBoundingClientRect().width || window.innerWidth
    const next = Math.round(Math.min(Math.max(w, MIN_W), Math.max(MIN_W, Math.min(MAX_W, room * 0.6))))
    setWidth(next)
    try { localStorage.setItem(WIDTH_KEY, String(next)) } catch { /* private mode */ }
  }
  const startResize = (e) => {
    if (e.button !== 0) return
    e.preventDefault()
    const el = box.current
    const left = el.getBoundingClientRect().left
    const move = (ev) => resizeTo(ev.clientX - left, el)
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); document.body.classList.remove('fx-resizing') }
    document.body.classList.add('fx-resizing')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const resizeKeys = (e) => {
    const cur = box.current?.getBoundingClientRect().width || 220
    const step = e.shiftKey ? 40 : 10
    if (e.key === 'ArrowLeft') { e.preventDefault(); resizeTo(cur - step, box.current) }
    else if (e.key === 'ArrowRight') { e.preventDefault(); resizeTo(cur + step, box.current) }
    else if (e.key === 'Home') { e.preventDefault(); resetWidth() }
  }
  const resetWidth = () => { setWidth(null); try { localStorage.removeItem(WIDTH_KEY) } catch { /* private mode */ } }
  const [menu, setMenu] = useState(null)                       // { path, top, left } — the import menu of a file
  const [drag, setDrag] = useState(null)                       // path being dragged
  const [over, setOver] = useState(null)                       // folder path ('' = top level) a file is dragged over
  const [msg, setMsg] = useState('')
  const box = useRef(null)
  const tree = useMemo(() => fileTree(files, folders, mainName), [files, folders, mainName])
  const names = files.map((f) => f.name)
  const extra = files.length - (mainName && names.includes(mainName) ? 1 : 0)
  const full = extra >= limit
  const codeExt = CODE_EXT[lang]
  const currentIsCode = Boolean(importInto) || Boolean(current && codeExt?.test(current))
  const locked = (path) => Boolean(readOnly?.(path))
  const upload = useRef(null)
  const [uploadTo, setUploadTo] = useState('')

  useEffect(() => { if (!msg) return undefined; const t = setTimeout(() => setMsg(''), 5000); return () => clearTimeout(t) }, [msg])
  useEffect(() => {                                            // the import menu closes on a click elsewhere or Esc
    if (!menu) return undefined
    const down = (e) => { if (!e.target.closest?.('.fx-menu')) setMenu(null) }
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setMenu(null) } }
    window.addEventListener('mousedown', down, true)
    window.addEventListener('keydown', key, true)
    return () => { window.removeEventListener('mousedown', down, true); window.removeEventListener('keydown', key, true) }
  }, [menu])

  const open = (path) => setClosed((c) => { const n = new Set(c); n.delete(path); return n })
  const toggle = (path) => setClosed((c) => { const n = new Set(c); if (n.has(path)) n.delete(path); else n.add(path); return n })

  // new file / new folder / rename — an input in the tree where the item goes
  const startNew = (kind, parent = '') => {
    if (disabled) return
    if (kind === 'file' && full) { setMsg(mainName ? `A tab can have ${limit} files besides ${mainName}.` : `There can be ${limit} files at most.`); return }
    if (parent) open(parent)
    const value = kind === 'file' ? baseName(nextFileName(lang, names, parent, newFileExt)) : baseName(nextFolderName(lang, files, folders, parent))
    setEdit({ kind, parent, from: null, value, error: '' })
  }
  const startRename = (kind, path) => !disabled && !locked(path) && setEdit({ kind, parent: dirName(path), from: path, value: baseName(path), error: '' })
  const commit = () => {
    const edit = editRef.current
    if (!edit) return
    const value = edit.value.trim().replace(/^\/+|\/+$/g, '')
    const path = joinPath(edit.parent, value)
    if (edit.from && path === edit.from) { setEdit(null); return }
    if (edit.kind === 'file') {
      const problem = fileNameProblem(lang, path, names.filter((n) => n !== edit.from), folders)
      if (problem) { setEdit({ ...edit, error: problem }); return }
      if (edit.from) onRenameFile(edit.from, path)
      else onCreateFile(path)
    } else {
      const others = edit.from ? files.filter((f) => !f.name.startsWith(`${edit.from}/`)) : files
      const otherFolders = edit.from ? folders.filter((d) => d !== edit.from && !d.startsWith(`${edit.from}/`)) : folders
      const problem = folderNameProblem(lang, path, others, otherFolders)
      if (problem) { setEdit({ ...edit, error: problem }); return }
      if (edit.from) onRenameFolder(edit.from, path)
      else onCreateFolder(path)
      open(path)
    }
    setEdit(null)
  }
  commitRef.current = commit
  const editor = (depth) => (
    <div className="fx-row fx-edit" style={{ '--depth': depth }}>
      {edit.kind === 'folder' ? <Folder size={14} className="fx-ic" /> : <FileCode2 size={14} className="fx-ic" />}
      <span className="fx-edit-box">
        <input autoFocus value={edit.value} spellCheck={false} aria-label={edit.kind === 'folder' ? 'Folder name' : 'File name'} aria-invalid={Boolean(edit.error)}
          ref={(el) => {
            if (el && !el.dataset.picked) {                    // pick the name, not the extension
              el.dataset.picked = '1'
              const dot = edit.kind === 'file' ? el.value.lastIndexOf('.') : -1
              el.setSelectionRange(0, dot > 0 ? dot : el.value.length)
            }
          }}
          onChange={(e) => setEdit({ ...edit, value: e.target.value, error: '' })}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit() } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEdit(null) } }}
          onBlur={(e) => {
            // a click elsewhere saves the name; a blur because the box was re-drawn (the tree updated while you
            // rename — e.g. the first click of a double-click opened the file) mustn't close it
            const el = e.currentTarget
            setTimeout(() => { if (el.isConnected && document.activeElement !== el && !editRef.current?.error) commitRef.current() }, 0)
          }} />
        {edit.error && <span className="fx-error" role="alert">{edit.error}</span>}
      </span>
    </div>
  )

  // drag a file or folder onto a folder (or the empty space = the top level) to move it
  const moveTo = (target) => {
    const from = drag
    setDrag(null); setOver(null)
    if (from == null || dirName(from) === target || disabled) return
    const isFolder = !names.includes(from)
    const to = joinPath(target, baseName(from))
    if (isFolder) {
      if (target === from || target.startsWith(`${from}/`)) { setMsg("A folder can't go inside itself."); return }
      const problem = folderNameProblem(lang, to, files.filter((f) => !f.name.startsWith(`${from}/`)), folders.filter((d) => d !== from && !d.startsWith(`${from}/`)))
      if (problem) { setMsg(problem); return }
      onRenameFolder(from, to)
    } else {
      const problem = fileNameProblem(lang, to, names.filter((n) => n !== from), folders)
      if (problem) { setMsg(problem); return }
      onRenameFile(from, to)
    }
    if (target) open(target)
  }
  const dropProps = (target) => ({
    onDragOver: (e) => { if (drag != null) { e.preventDefault(); e.stopPropagation(); setOver(target) } },
    onDragLeave: (e) => { if (e.currentTarget === e.target && over === target) setOver(null) },
    onDrop: (e) => { e.preventDefault(); e.stopPropagation(); moveTo(target) },
  })
  const dragProps = (path) => (locked(path) || disabled ? {} : {
    draggable: true,
    onDragStart: (e) => { setDrag(path); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', path) } catch { /* fine */ } },
    onDragEnd: () => { setDrag(null); setOver(null) },
  })

  const showMenu = (path, e) => {
    const r = e.currentTarget.closest('.fx-row').getBoundingClientRect()
    setMenu((m) => (m?.path === path ? null : { path, top: r.bottom + 2, left: r.left + 12 }))
  }

  const rowKeys = (node) => (e) => {
    if (node.path === mainName || locked(node.path) || disabled) return
    if (e.key === 'F2') { e.preventDefault(); startRename(node.type, node.path) }
    else if (e.key === 'Delete' || (e.key === 'Backspace' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); (node.type === 'folder' ? onDeleteFolder : onDeleteFile)(node.path) }
    else if (node.type === 'folder' && e.key === 'ArrowRight') open(node.path)
    else if (node.type === 'folder' && e.key === 'ArrowLeft') setClosed((c) => new Set(c).add(node.path))
  }

  const render = (nodes) => nodes.map((node) => {
    if (node.type === 'folder') {
      const isOpen = !closed.has(node.path)
      const pkg = isPythonLike(lang) && files.some((f) => f.name === `${node.path}/__init__.py`)
      const count = files.filter((f) => f.name.startsWith(`${node.path}/`)).reduce((n, f) => n + (problemsByFile[f.name] || 0), 0)
      const changed = Object.keys(badges).some((p) => p.startsWith(`${node.path}/`))
      const ro = locked(node.path)
      if (edit?.from === node.path) return <div key={node.path}>{editor(node.depth)}</div>
      return (
        <div key={node.path} className={`fx-group ${over === node.path ? 'drop' : ''}`} {...dropProps(node.path)}>
          <div className="fx-row fx-folder" style={{ '--depth': node.depth }} {...dragProps(node.path)}>
            <button type="button" className="fx-main" onClick={() => toggle(node.path)} onDoubleClick={() => startRename('folder', node.path)} onKeyDown={rowKeys(node)}
              aria-expanded={isOpen} title={pkg ? `${node.path}/ — a Python package (it has __init__.py)` : `${node.path}/`}>
              {isOpen ? <ChevronDown size={13} className="fx-chev" /> : <ChevronRight size={13} className="fx-chev" />}
              {pkg ? <Package size={14} className="fx-ic pkg" /> : isOpen ? <FolderOpen size={14} className="fx-ic" /> : <Folder size={14} className="fx-ic" />}
              <span className="fx-name">{node.name}</span>
              {count > 0 && !isOpen && <span className="fx-count">{count}</span>}
              {ro && <Lock size={11} className="fx-lock" aria-label="read-only" />}
              {changed && <span className="fx-dot" title="Has changed files" />}
            </button>
            {!ro && !disabled && <span className="fx-acts">
              {onUpload && <button type="button" onClick={() => { setUploadTo(node.path); upload.current?.click() }} title={`Upload files into ${node.path}/`} aria-label={`Upload into ${node.path}`}><Upload size={12} /></button>}
              <button type="button" onClick={() => startNew('file', node.path)} title={`New file in ${node.path}/`} aria-label={`New file in ${node.path}`}><FilePlus2 size={13} /></button>
              <button type="button" onClick={() => startNew('folder', node.path)} title={`New folder in ${node.path}/`} aria-label={`New folder in ${node.path}`}><FolderPlus size={13} /></button>
              <button type="button" onClick={() => startRename('folder', node.path)} title="Rename (F2)" aria-label={`Rename ${node.path}`}><Pencil size={12} /></button>
              <button type="button" onClick={() => onDeleteFolder(node.path)} title="Delete the folder and its files" aria-label={`Delete ${node.path}`}><Trash2 size={12} /></button>
            </span>}
          </div>
          {isOpen && (
            <div>
              {edit && !edit.from && edit.parent === node.path && editor(node.depth + 1)}
              {render(node.children)}
            </div>
          )}
        </div>
      )
    }
    if (edit?.from === node.path) return <div key={node.path}>{editor(node.depth)}</div>
    const isMain = Boolean(mainName) && node.path === mainName
    const n = problemsByFile[node.path] || 0
    const Icon = fileIcon(node.name)
    const isCode = Boolean(codeExt?.test(node.path))
    const importable = isCode && !isMain && node.path !== current && currentIsCode && importLineFor(lang, current || '', node.path)
    const ro = locked(node.path)
    const badge = badges[node.path]
    const fixed = isMain || ro || disabled
    return (
      <div key={node.path} className={`fx-row fx-file ${current === node.path ? 'on' : ''} ${badge?.tone === 'deleted' ? 'gone' : ''}`} style={{ '--depth': node.depth }} {...(isMain ? {} : dragProps(node.path))}>
        <button type="button" className="fx-main" onClick={() => onOpen(node.path)} onDoubleClick={() => !isMain && startRename('file', node.path)} onKeyDown={rowKeys(node)}
          aria-current={current === node.path ? 'true' : undefined} title={isMain ? `${node.path} — ${mainTitle}` : ro ? `${node.path} — read-only` : `${node.path} — double-click or F2 to rename`}>
          <span className="fx-chev-gap" />
          <Icon size={14} className={`fx-ic ${isCode ? 'code' : ''}`} />
          <span className="fx-name">{node.name}</span>
          {isMain && <span className="fx-tag" title={mainTitle}><Play size={9} /> {mainTag}</span>}
          {n > 0 && <span className="fx-count" title={`${n} error${n === 1 ? '' : 's'}`}>{n}</span>}
          {ro && <Lock size={11} className="fx-lock" aria-label="read-only" />}
          {badge && <span className={`fx-badge ${badge.tone || ''}`} title={badge.title || badge.label}>{badge.label}</span>}
        </button>
        {importable && (
          <button type="button" className={`fx-imp ${menu?.path === node.path ? 'on' : ''}`} onClick={(e) => showMenu(node.path, e)} title={`Import into ${importInto || baseName(current || "")}`}
            aria-label={`Import ${node.path} into ${importInto || current || ""}`} aria-haspopup="menu" aria-expanded={menu?.path === node.path}><Import size={13} /></button>
        )}
        <span className="fx-acts">
          {!isCode && lang !== 'git' && lang !== 'project' && <button type="button" onClick={(e) => showMenu(node.path, e)} title="How to read this file from your code" aria-label={`Use ${node.path}`}><Copy size={12} /></button>}
          {!fixed && <button type="button" onClick={() => startRename('file', node.path)} title="Rename (F2)" aria-label={`Rename ${node.path}`}><Pencil size={12} /></button>}
          {!fixed && <button type="button" onClick={() => onDeleteFile(node.path)} title="Delete the file" aria-label={`Delete ${node.path}`}><Trash2 size={12} /></button>}
        </span>
      </div>
    )
  })

  const folderCount = allFolders(files, folders).size
  return (
    <aside className="fx" ref={box} aria-label="Files" style={width ? { width } : undefined}>
      <div className="fx-resize" role="separator" aria-orientation="vertical" aria-label="Resize the explorer" tabIndex={0}
        aria-valuenow={width || box.current?.offsetWidth || MIN_W} aria-valuemin={MIN_W} aria-valuemax={MAX_W}
        title="Drag to resize · double-click to reset" onPointerDown={startResize} onKeyDown={resizeKeys} onDoubleClick={resetWidth} />
      <div className="fx-head">
        <span className="fx-title">{title}</span>
        <span className="grow" />
        <button type="button" className="fx-hbtn" onClick={() => startNew('file')} title="New file" aria-label="New file" disabled={full || disabled}><FilePlus2 size={14} /></button>
        <button type="button" className="fx-hbtn" onClick={() => startNew('folder')} title={isPythonLike(lang) ? 'New folder (a package you can import from)' : 'New folder'} aria-label="New folder" disabled={disabled}><FolderPlus size={14} /></button>
        {onUpload && <button type="button" className="fx-hbtn" onClick={() => { setUploadTo(''); upload.current?.click() }} title="Upload files from this computer" aria-label="Upload files" disabled={full || disabled}><Upload size={14} /></button>}
        <button type="button" className="fx-hbtn" onClick={() => setClosed(new Set(allFolders(files, folders)))} title="Close all folders" aria-label="Close all folders" disabled={!folderCount}><ChevronsDownUp size={14} /></button>
        {onHide && <button type="button" className="fx-hbtn" onClick={onHide} title="Hide the explorer" aria-label="Hide the explorer"><X size={14} /></button>}
      </div>
      <div className={`fx-body ${over === '' ? 'drop' : ''}`} {...dropProps('')} role="group" aria-label="Files and folders">
        {edit && !edit.from && edit.parent === '' && editor(0)}
        {render(tree)}
        {after}
        <div className="fx-fill" onDoubleClick={() => startNew('file')} />
      </div>
      {msg && <div className="fx-msg" role="alert">{msg}</div>}
      <div className="fx-foot muted">
        {note ?? <>{extra}/{limit} files · drag onto a folder to move{isPythonLike(lang) ? ' · folders are packages' : ''}</>}
      </div>
      {onUpload && <input ref={upload} type="file" multiple hidden onChange={(e) => { const list = [...(e.target.files || [])]; e.target.value = ''; if (list.length) onUpload(list, uploadTo) }} />}
      {menu && <ImportMenu lang={lang} file={files.find((f) => f.name === menu.path)} current={current} target={importInto} at={menu} onPick={(name) => { onImport(menu.path, name); setMenu(null) }} onClose={() => setMenu(null)} />}
    </aside>
  )
}

/** The import lines a file offers: each name it defines (from … import name) and the whole module. */
function ImportMenu({ lang, file, current, target, at, onPick, onClose }) {
  const ref = useRef(null)
  const [pos, setPos] = useState({ top: at.top, left: at.left })
  const [copied, setCopied] = useState(false)
  useLayoutEffect(() => {                                       // keep it on screen
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    setPos({ top: r.bottom > window.innerHeight - 8 ? Math.max(8, at.top - r.height - 30) : at.top, left: Math.min(at.left, window.innerWidth - r.width - 12) })
  }, [at])
  useEffect(() => { ref.current?.querySelector('button')?.focus() }, [])
  if (!file) return null
  const isCode = CODE_EXT[lang]?.test(file.name)
  if (!isCode) {
    const line = dataLine(lang, file.name)
    const copy = async () => { try { await navigator.clipboard.writeText(line); setCopied(true); setTimeout(onClose, 700) } catch { /* not allowed */ } }
    return (
      <div ref={ref} className="fx-menu" role="menu" style={{ top: pos.top, left: pos.left }}>
        <div className="fx-menu-head">Read {file.name} from your code</div>
        <button type="button" role="menuitem" onClick={copy}><code>{line}</code><span className="fx-menu-hint">{copied ? 'Copied ✓' : 'Copy'}</span></button>
      </div>
    )
  }
  const names = fileExports(lang, file)
  const whole = importLineFor(lang, current || '', file.name)
  const python = isPythonLike(lang)
  const mod = python ? pythonModuleOf(file.name) : null
  const css = file.name.endsWith('.css')
  return (
    <div ref={ref} className="fx-menu" role="menu" style={{ top: pos.top, left: pos.left }} aria-label={`Import from ${file.name}`}>
      <div className="fx-menu-head">Import into <strong>{target || baseName(current || '')}</strong></div>
      {lang !== 'bash' && names.map((n) => (
        <button key={n.name} type="button" role="menuitem" onClick={() => onPick(n.name)}>
          <code>{importLineFor(lang, current || '', file.name, n.name)}</code><span className="fx-menu-hint">{n.kind}</span>
        </button>
      ))}
      {whole && (
        <button type="button" role="menuitem" onClick={() => onPick(null)}>
          <code>{whole}</code><span className="fx-menu-hint">{lang === 'bash' ? 'its functions' : css ? 'its styles' : 'whole module'}</span>
        </button>
      )}
      {python && !mod && <div className="fx-menu-note">Python can't import this path — rename it with _ instead of -.</div>}
      {lang !== 'bash' && !css && !names.length && <div className="fx-menu-note">Define a function or class in {file.name} to import it by name.</div>}
    </div>
  )
}
