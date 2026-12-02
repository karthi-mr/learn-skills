// The Playground code tabs' VS Code-like parts: file tabs (main.py + utils.py…), the output panel (exit badge, copy,
// clear, clickable "File …, line N" links), the run history and saved snippets (modals).
import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, CheckCircle2, Clock, Copy, Eraser, FileCode2, FolderOpen, Loader2, Pencil, Plus, RotateCcw, Save, Terminal, Trash2, X, XCircle } from 'lucide-react'
import { api } from '../api'
import Modal from '../components/Modal'
import { confirmDialog } from '../components/Dialog'
import { outputLinks } from '../lib/problems'
import { MAX_EXTRA_FILES, fileNameProblem, nextFileName } from './projectFiles'

const ago = (t) => {
  const s = Math.round((Date.now() - new Date(t).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

// ---------------------------------------------------------------- file tabs
/** main.py · utils.py · + — click to switch, double-click to rename, × to delete (the main file stays). */
export function FileTabs({ lang, files, active, onSelect, onAdd, onRename, onDelete, problemsByFile = {} }) {
  const [editing, setEditing] = useState(null)       // { name (old, or null for a new file), value, error }
  const names = files.map((f) => f.name)
  const start = (name) => setEditing({ name, value: name ?? nextFileName(lang, names), error: '' })
  const commit = () => {
    if (!editing) return
    const value = editing.value.trim()
    if (editing.name && value === editing.name) { setEditing(null); return }
    const problem = fileNameProblem(lang, value, names.filter((n) => n !== editing.name))
    if (problem) { setEditing({ ...editing, error: problem }); return }
    if (editing.name) onRename(editing.name, value)
    else onAdd(value)
    setEditing(null)
  }
  const input = (
    <span className="pg-file-edit">
      <input autoFocus value={editing?.value || ''} spellCheck={false} aria-label="File name" aria-invalid={Boolean(editing?.error)}
        onChange={(e) => setEditing({ ...editing, value: e.target.value, error: '' })}
        onFocus={(e) => { const dot = e.target.value.lastIndexOf('.'); e.target.setSelectionRange(0, dot > 0 ? dot : e.target.value.length) }}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit() } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEditing(null) } }}
        onBlur={() => { if (editing && !editing.error) commit() }} />
      {editing?.error && <span className="pg-file-error" role="alert">{editing.error}</span>}
    </span>
  )
  return (
    <div className="pg-files" role="tablist" aria-label="Files">
      {files.map((f, i) => {
        const n = problemsByFile[f.name] || 0
        if (editing?.name === f.name) return <span key={f.name} className="pg-file on">{input}</span>
        return (
          <span key={f.name} className={`pg-file ${active === f.name ? 'on' : ''}`}>
            <button type="button" role="tab" aria-selected={active === f.name} onClick={() => onSelect(f.name)}
              onDoubleClick={() => i > 0 && start(f.name)} title={i === 0 ? 'The file that runs' : 'Double-click to rename'}>
              <FileCode2 size={13} /> {f.name}{n > 0 && <span className="pg-file-count" title={`${n} error${n === 1 ? '' : 's'}`}>{n}</span>}
            </button>
            {i > 0 && (
              <>
                <button type="button" className="pg-file-x" onClick={() => start(f.name)} aria-label={`Rename ${f.name}`} title="Rename"><Pencil size={11} /></button>
                <button type="button" className="pg-file-x" onClick={() => onDelete(f.name)} aria-label={`Delete ${f.name}`} title="Delete the file"><X size={12} /></button>
              </>
            )}
          </span>
        )
      })}
      {editing && editing.name === null ? <span className="pg-file on">{input}</span> : (
        files.length <= MAX_EXTRA_FILES && (
          <button type="button" className="pg-file-add" onClick={() => start(null)} title="Add a file (utils, helpers, data…) you can import from the main file" aria-label="Add a file">
            <Plus size={14} />
          </button>
        )
      )}
    </div>
  )
}

// ---------------------------------------------------------------- output
function Linked({ lang, text, files, onJump }) {
  const links = useMemo(() => outputLinks(lang, text, files), [lang, text, files])
  if (!links.length) return text
  const parts = []
  let at = 0
  links.forEach((l, i) => {
    if (l.start > at) parts.push(text.slice(at, l.start))
    parts.push(<button key={i} type="button" className="out-link" onClick={() => onJump(l.file, l.line, l.col)} title={`Go to ${l.file}, line ${l.line}`}>{text.slice(l.start, l.end)}</button>)
    at = l.end
  })
  if (at < text.length) parts.push(text.slice(at))
  return parts
}

/** The output: a header (exit code, time, Copy, Clear), type errors (TypeScript), stdout and stderr with clickable
 * file/line links. */
export function OutputPanel({ lang, out, running, files, onJump, onClear, emptyHint, className = '' }) {
  const [copied, setCopied] = useState(false)
  const typeErrors = out?.type_errors || []
  const copy = async () => {
    const text = [out?.stdout, out?.stderr].filter(Boolean).join('\n')
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* not allowed */ }
  }
  const ok = out && out.exit_code === 0
  return (
    <section className={`pg-out ${className}`} aria-label="Output">
      <div className="pg-out-head">
        <Terminal size={13} /> <strong>Output</strong>
        {running && <span className="pg-out-badge"><Loader2 size={12} className="spin" /> running…</span>}
        {!running && out && (
          <span className={`pg-out-badge ${ok ? 'good' : 'bad'}`} title={`exit code ${out.exit_code}`}>
            {ok ? <CheckCircle2 size={12} /> : <XCircle size={12} />} {ok ? 'exit 0' : `exit ${out.exit_code}`} · {out.duration_ms} ms
          </span>
        )}
        {!running && out && lang === 'typescript' && (
          <span className={`pg-out-badge ${typeErrors.length ? 'bad' : 'good'}`}>{typeErrors.length ? `${typeErrors.length} type error${typeErrors.length === 1 ? '' : 's'}` : 'tsc --strict ✓'}</span>
        )}
        <span className="grow" />
        {out && (out.stdout || out.stderr) && (
          <button type="button" className="btn btn-ghost btn-xs" onClick={copy} title="Copy the output">{copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy'}</button>
        )}
        {out && <button type="button" className="btn btn-ghost btn-xs" onClick={onClear} title="Clear the output"><Eraser size={13} /> Clear</button>}
      </div>
      <div className="pg-out-body pyrun-out">
        {!out && <p className="muted small pg-out-empty">{running ? 'Running in the sandbox…' : emptyHint}</p>}
        {out && lang === 'typescript' && typeErrors.length > 0 && (
          <div className="ts-check bad">
            <div className="ts-check-head"><XCircle size={15} /> Type checker found {typeErrors.length} error{typeErrors.length === 1 ? '' : 's'} <span className="muted small">(the code still ran — types are erased at runtime)</span></div>
            {typeErrors.map((e, i) => (
              <div key={i} className="ts-error">
                <button type="button" className="out-link" onClick={() => onJump(e.file || files[0], e.line, e.col)} title="Go to this line"><code>{e.file && e.file !== files[0] ? `${e.file} ` : ''}line {e.line}:{e.col}</code></button>
                {' '}<code className="ts-code">{e.code}</code> <span>{e.message}</span>
              </div>
            ))}
          </div>
        )}
        {out && lang === 'typescript' && typeErrors.length === 0 && <div className="ts-check ok"><div className="ts-check-head"><CheckCircle2 size={15} /> Type check passed (tsc --strict)</div></div>}
        {out?.stdout && <pre className="out"><Linked lang={lang} text={out.stdout} files={files} onJump={onJump} /></pre>}
        {out?.stderr && <pre className="err"><Linked lang={lang} text={out.stderr} files={files} onJump={onJump} /></pre>}
        {out && !out.stdout && !out.stderr && <pre className="out muted">(no output — try {lang === 'python' ? 'print()' : lang === 'bash' ? 'echo' : 'console.log()'})</pre>}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- run history
export function HistoryModal({ runs, onShow, onRestore, onClear, onClose }) {
  return (
    <Modal title="Run history" icon={Clock} onClose={onClose} wide
      footer={runs.length > 0 && <><span className="muted small grow">The last {runs.length} run{runs.length === 1 ? '' : 's'} of this tab, kept in this browser.</span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClear}><Trash2 size={14} /> Clear history</button></>}>
      {!runs.length && <p className="muted">Nothing yet — every time you press Run, the code, input and output are kept here.</p>}
      <ul className="pg-runs">
        {runs.map((r, i) => {
          const ok = r.out.exit_code === 0
          const first = (r.out.stderr || r.out.stdout || '(no output)').split('\n').find((l) => l.trim()) || '(no output)'
          return (
            <li key={r.id}>
              <span className={`pg-out-badge ${ok ? 'good' : 'bad'}`}>{ok ? <CheckCircle2 size={12} /> : <XCircle size={12} />} {ok ? 'ok' : `exit ${r.out.exit_code}`}</span>
              <div className="grow pg-run-main">
                <div className="pg-run-meta"><strong>{new Date(r.at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</strong>
                  <span className="muted small">{ago(r.at)} · {r.out.duration_ms ?? 0} ms · {r.files.length} file{r.files.length === 1 ? '' : 's'}{r.stdin ? ' · with input' : ''}</span></div>
                <code className="pg-run-first">{first.slice(0, 140)}</code>
              </div>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => onShow(r)} data-autofocus={i === 0 ? '' : undefined}><Terminal size={13} /> Show output</button>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => onRestore(r)}><RotateCcw size={13} /> Restore code</button>
            </li>
          )
        })}
      </ul>
    </Modal>
  )
}

// ---------------------------------------------------------------- saved snippets
/** Your saved programs for this tab (on your account, so on every device): save as, save changes, open, rename, delete. */
export function SnippetsModal({ lang, label, current, getPayload, onOpen, onSaved, onClose }) {
  const [list, setList] = useState(null)
  const [error, setError] = useState('')
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState('')
  const [renaming, setRenaming] = useState(null)        // { id, value }
  const titleRef = useRef(null)
  const load = () => api.snippets(lang).then((r) => setList(r.snippets)).catch((e) => setError(e.message))
  useEffect(() => { load() }, [lang]) // eslint-disable-line react-hooks/exhaustive-deps

  const saveAs = async (e) => {
    e.preventDefault()
    setBusy('new'); setError('')
    try {
      const made = await api.createSnippet({ lang, title: title.trim() || undefined, ...getPayload() })
      onSaved(made); onClose()
    } catch (err) { setError(err.message) } finally { setBusy('') }
  }
  const saveChanges = async () => {
    setBusy('save'); setError('')
    try { const s = await api.saveSnippet(current.id, getPayload()); onSaved(s); onClose() } catch (err) { setError(err.message) } finally { setBusy('') }
  }
  const open = async (s) => {
    setBusy(`open-${s.id}`); setError('')
    try { const full = await api.snippet(s.id); if (await onOpen(full)) onClose() } catch (err) { setError(err.message) } finally { setBusy('') }
  }
  const rename = async () => {
    const r = renaming
    setRenaming(null)
    if (!r || !r.value.trim()) return
    try { const s = await api.saveSnippet(r.id, { title: r.value.trim() }); if (current?.id === r.id) onSaved(s, { quiet: true }); load() } catch (err) { setError(err.message) }
  }
  const remove = async (s) => {
    if (!(await confirmDialog({ title: `Delete “${s.title}”?`, message: 'The saved snippet is deleted from your account. The code in the editor stays.', confirmLabel: 'Delete', danger: true }))) return
    try { await api.deleteSnippet(s.id); if (current?.id === s.id) onSaved(null); load() } catch (err) { setError(err.message) }
  }

  return (
    <Modal title={`${label} snippets`} icon={FolderOpen} onClose={onClose} wide>
      <form className="pg-snip-save" onSubmit={saveAs}>
        <input ref={titleRef} data-autofocus value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120}
          placeholder={`Name for the code in the editor, e.g. “Bubble sort”`} aria-label="Snippet name" />
        <button type="submit" className="btn btn-primary btn-sm" disabled={!!busy}>{busy === 'new' ? <Loader2 size={14} className="spin" /> : <Save size={14} />} Save as new</button>
        {current && <button type="button" className="btn btn-ghost btn-sm" onClick={saveChanges} disabled={!!busy} title="⌘/Ctrl + S in the editor does this too">
          {busy === 'save' ? <Loader2 size={14} className="spin" /> : <Check size={14} />} Save changes to “{current.title}”</button>}
      </form>
      {error && <p className="form-error small">{error}</p>}
      {list === null && !error && <p className="muted"><Loader2 size={14} className="spin" /> Loading…</p>}
      {list && !list.length && <p className="muted small">No saved {label} snippets yet. Saved snippets live on your account, so they're on every device you sign in on.</p>}
      {list && list.length > 0 && (
        <ul className="pg-snips">
          {list.map((s) => (
            <li key={s.id} className={current?.id === s.id ? 'on' : ''}>
              <div className="grow pg-snip-main">
                {renaming?.id === s.id ? (
                  <input autoFocus ref={(el) => { if (el && !el.dataset.picked) { el.dataset.picked = "1"; el.select() } }} value={renaming.value} onChange={(e) => setRenaming({ ...renaming, value: e.target.value })} maxLength={120} aria-label="New name"
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); rename() } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setRenaming(null) } }} onBlur={rename} />
                ) : (
                  <button type="button" className="pg-snip-title" onClick={() => open(s)} title="Open in the editor">
                    {busy === `open-${s.id}` && <Loader2 size={13} className="spin" />} {s.title}{current?.id === s.id && <span className="pg-snip-open">open</span>}
                  </button>
                )}
                <span className="muted small">{s.file_count} file{s.file_count === 1 ? '' : 's'} · saved {ago(s.updated_at)}</span>
                {s.preview && <code className="pg-run-first">{s.preview}</code>}
              </div>
              <button type="button" className="icon-btn" onClick={() => setRenaming({ id: s.id, value: s.title })} aria-label={`Rename ${s.title}`} title="Rename"><Pencil size={14} /></button>
              <button type="button" className="icon-btn" onClick={() => remove(s)} aria-label={`Delete ${s.title}`} title="Delete"><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
