// Pieces of the Playground's Python notebook: datasets, shortcut help, Markdown cells, the variable inspector,
// the table of contents, find & replace and the notebook switcher. The notebook itself is ScratchNotebook.jsx.
import { useEffect, useRef, useState } from 'react'
import {
  Check, ChevronDown, Copy, Database, FilePlus2, Keyboard, Loader2, NotebookPen, Pencil, Plus, Trash2, X,
} from 'lucide-react'
import { api } from '../api'
import Markdown from '../components/Markdown'

export function Datasets({ onUse, onClose }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => { api.notebookDatasets().then((r) => setData(r.datasets)).catch((e) => setError(e.message)) }, [])
  return (
    <div className="snb-datasets">
      <div className="snb-datasets-head">
        <strong><Database size={15} /> Sample datasets</strong>
        <span className="muted small grow">Read them with <code>pd.read_csv("data/…")</code></span>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close the datasets panel"><X size={15} /></button>
      </div>
      {error && <p className="form-error">{error}</p>}
      {!data && !error && <p className="muted small"><Loader2 size={13} className="spin" /> Loading…</p>}
      <div className="snb-dataset-list">
        {data?.map((d) => (
          <div key={d.path} className="snb-dataset">
            <div className="snb-dataset-head">
              <code>{d.path}</code>
              <span className="muted small">{d.rows.toLocaleString()} rows · {d.columns.length} columns</span>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => onUse(d)}><Plus size={13} /> Load in a new cell</button>
            </div>
            <pre className="snb-preview">{d.preview.join('\n')}</pre>
          </div>
        ))}
      </div>
    </div>
  )
}

// Jupyter's shortcuts, as shown in the help panel (H)
export const SHORTCUTS = [
  ['Edit mode (green — typing in a cell)', [
    ['Shift + Enter', 'run the cell, select the next one (adds a cell at the end)'],
    ['⌘/Ctrl + Enter', 'run the cell, stay on it'],
    ['Alt/Option + Enter', 'run the cell, insert a new one below'],
    ['Ctrl + Shift + −', 'split the cell at the cursor'],
    ['Esc', 'command mode'],
    ['Tab', 'accept a suggestion (or indent)'],
  ]],
  ['Command mode (blue — a cell is selected)', [
    ['Enter', 'edit the selected cell'],
    ['↑ / K · ↓ / J', 'select the cell above / below'],
    ['Shift + ↑ / K · Shift + ↓ / J', 'extend the selection up / down (Shift-click works too)'],
    ['Shift + Enter · ⌘/Ctrl + Enter · Alt + Enter', 'run the selected cells, like in edit mode'],
    ['A · B', 'insert a cell above · below'],
    ['D, D', 'delete the selected cells'],
    ['Z', 'undo the last deletion'],
    ['X · C · V · Shift + V', 'cut · copy · paste below · paste above'],
    ['Shift + M', 'merge the selected cells (one cell: merge with the one below)'],
    ['M · Y', 'make it Markdown · make it code'],
    ['⌘/Ctrl + Shift + ↑ / ↓', 'move the selected cells up / down'],
    ['← · →', 'fold · unfold the section under a heading'],
    ['O', 'hide / show the output'],
    ['L', 'line numbers on / off'],
    ['F', 'find and replace in every cell'],
    ['I, I', 'stop the running cell (interrupt the kernel)'],
    ['0, 0', 'restart the kernel (forget every variable)'],
    ['H', 'this list'],
  ]],
]

export function ShortcutsHelp({ onClose }) {
  return <ShortcutsDialog groups={SHORTCUTS} onClose={onClose} closeKeys={['Escape', 'h', 'H']} />
}

/** A keyboard-shortcut sheet: groups = [[title, [[keys, what]…]]…]; keys like "⌘/Ctrl + Enter · Shift + Enter". */
export function ShortcutsDialog({ groups, onClose, title = 'Keyboard shortcuts', note, closeKeys = ['Escape'] }) {
  useEffect(() => {
    const onKey = (e) => { if (closeKeys.includes(e.key)) { e.preventDefault(); e.stopPropagation(); onClose() } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose, closeKeys])
  return (
    <div className="dlg-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="dlg-card snb-help" role="dialog" aria-modal="true" aria-label={title}>
        <div className="snb-help-head"><Keyboard size={18} /> <strong>{title}</strong><span className="grow" />
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close" autoFocus><X size={15} /></button></div>
        {note && <p className="muted small">{note}</p>}
        {groups.map(([group, rows]) => (
          <div key={group} className="snb-help-group">
            <h3>{group}</h3>
            <dl>{rows.map(([k, what]) => <div key={k}><dt>{k.split(' · ').map((x, i) => <span key={i}>{i > 0 && ' · '}{x.split(' + ').map((y, j) => <span key={j}>{j > 0 && ' + '}<kbd>{y}</kbd></span>)}</span>)}</dt><dd>{what}</dd></div>)}</dl>
          </div>
        ))}
      </div>
    </div>
  )
}

export function MarkdownCell({ cell, editing, setEditing, onChange, onKeys, onFocus }) {
  if (editing || !cell.source.trim()) {
    return (
      <textarea className="snb-md-input" value={cell.source} autoFocus={editing} rows={Math.max(3, cell.source.split('\n').length)}
        placeholder="Write notes in Markdown — # headings, **bold**, lists, $$maths$$…" onChange={(e) => onChange(e.target.value)}
        onFocus={onFocus}
        onKeyDown={(e) => {
          const key = e.key === 'Escape' ? 'Escape'
            : e.key === 'Enter' && e.shiftKey ? 'Shift-Enter'
              : e.key === 'Enter' && e.altKey ? 'Alt-Enter'
                : e.key === 'Enter' && (e.metaKey || e.ctrlKey) ? 'Mod-Enter'
                  : e.ctrlKey && e.shiftKey && (e.key === '-' || e.key === '_') ? 'Split' : null
          if (key && onKeys[key]) { e.preventDefault(); onKeys[key](e.currentTarget) }
        }}
        onBlur={() => cell.source.trim() && setEditing(false)} aria-label="Markdown cell" data-cell-editor />
    )
  }
  return (
    <div className="snb-md" onDoubleClick={() => setEditing(true)} title="Double-click (or Enter) to edit">
      <Markdown className="lesson-md">{cell.source}</Markdown>
    </div>
  )
}

// ---- headings: the table of contents and folding ----
const stripMd = (s) => s.replace(/[*_`~]|\[([^\]]*)\]\([^)]*\)/g, (m, link) => link ?? '').trim()
export function headingsOf(cell) {
  if (cell.type !== 'markdown') return []
  const out = []
  let fence = false
  for (const line of cell.source.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; continue }
    const m = !fence && /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line)
    if (m) out.push({ level: m[1].length, text: stripMd(m[2]) })
  }
  return out
}
export const headingLevel = (cell) => headingsOf(cell)[0]?.level ?? null

// which cells a folded heading hides: everything after it until a heading of the same or a higher level
export function foldState(cells, collapsed) {
  const hidden = new Set()
  const under = {}
  let level = null
  let owner = null
  for (const c of cells) {
    const lvl = headingLevel(c)
    if (level != null) {
      if (lvl != null && lvl <= level) level = null
      else { hidden.add(c.id); under[owner] = (under[owner] || 0) + 1; continue }
    }
    if (lvl != null && collapsed[c.id]) { level = lvl; owner = c.id }
  }
  return { hidden, under }
}

export function TocPanel({ cells, current, onGo }) {
  const items = []
  cells.forEach((c, i) => headingsOf(c).forEach((h, j) => items.push({ ...h, index: i, key: `${c.id}-${j}` })))
  if (!items.length) return <p className="muted small snb-side-empty">Add Markdown cells with <code># headings</code> and they appear here.</p>
  const top = Math.min(...items.map((h) => h.level))
  return (
    <ol className="snb-toc">
      {items.map((h) => (
        <li key={h.key} style={{ '--toc-indent': `${(h.level - top) * 14}px` }}>
          <button type="button" className={h.index === current ? 'on' : ''} onClick={() => onGo(h.index)}>{h.text || 'Untitled'}</button>
        </li>
      ))}
    </ol>
  )
}

export function VarsPanel({ nbKey, vars, kernel, busy }) {
  const [open, setOpen] = useState(null)        // inspected variable
  const [loading, setLoading] = useState('')
  useEffect(() => { setOpen(null) }, [nbKey, kernel])
  useEffect(() => { if (open && !vars.some((v) => v.name === open.name)) setOpen(null) }, [vars]) // eslint-disable-line react-hooks/exhaustive-deps
  const inspect = async (name) => {
    if (open?.name === name) { setOpen(null); return }
    setLoading(name)
    try { setOpen(await api.kernelInspect(nbKey, name)) } catch (e) { setOpen({ name, error: e.message }) } finally { setLoading('') }
  }
  if (!kernel) return <p className="muted small snb-side-empty">No kernel running yet — run a cell and its variables show up here.</p>
  if (!vars.length) return <p className="muted small snb-side-empty">No variables yet. Assign something (<code>x = 42</code>) and run the cell.</p>
  return (
    <div className="snb-vars">
      <table>
        <thead><tr><th>Name</th><th>Type</th><th>Size</th><th>Value</th></tr></thead>
        <tbody>
          {vars.map((v) => (
            <tr key={v.name} className={open?.name === v.name ? 'on' : ''} onClick={() => !busy && inspect(v.name)} title={busy ? 'Busy running…' : 'Click for a closer look'}>
              <td><code>{v.name}</code>{loading === v.name && <Loader2 size={11} className="spin" />}</td>
              <td className="muted">{v.type}</td>
              <td className="muted">{v.size}</td>
              <td className="snb-var-value">{v.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {open && (
        <div className="snb-inspect">
          <div className="snb-inspect-head"><code>{open.name}</code> <span className="muted small grow">{open.type} {open.size}</span>
            <button type="button" className="icon-btn" onClick={() => setOpen(null)} aria-label="Close the preview"><X size={13} /></button></div>
          {open.error ? <p className="form-error">{open.error}</p> : <pre>{open.text}</pre>}
        </div>
      )}
    </div>
  )
}

// ---- find & replace across cells ----
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
export function findMatches(cells, query, matchCase) {
  if (!query) return []
  const re = new RegExp(escapeRe(query), matchCase ? 'g' : 'gi')
  const out = []
  cells.forEach((c, index) => { for (const m of c.source.matchAll(re)) out.push({ index, from: m.index, to: m.index + m[0].length }) })
  return out
}
export const replaceAllIn = (source, query, replacement, matchCase) =>
  source.replace(new RegExp(escapeRe(query), matchCase ? 'g' : 'gi'), () => replacement)

export function FindBar({ cells, onGo, onReplaceOne, onReplaceAll, onClose }) {
  const [query, setQuery] = useState('')
  const [replacement, setReplacement] = useState('')
  const [matchCase, setMatchCase] = useState(false)
  const [at, setAt] = useState(-1)
  const input = useRef(null)
  const matches = findMatches(cells, query, matchCase)
  useEffect(() => { input.current?.focus(); input.current?.select() }, [])
  useEffect(() => { setAt(-1) }, [query, matchCase])
  const go = (dir) => {
    if (!matches.length) return
    const next = at < 0 ? (dir > 0 ? 0 : matches.length - 1) : (at + dir + matches.length) % matches.length
    setAt(next)
    onGo(matches[next])
  }
  const keys = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() }
    else if (e.key === 'Enter') { e.preventDefault(); go(e.shiftKey ? -1 : 1) }
  }
  return (
    <div className="snb-find" role="search" aria-label="Find and replace in the notebook">
      <input ref={input} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={keys} placeholder="Find in every cell" aria-label="Find" />
      <input value={replacement} onChange={(e) => setReplacement(e.target.value)} onKeyDown={keys} placeholder="Replace with" aria-label="Replace with" />
      <label className="snb-find-case" title="Match case"><input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} /> Aa</label>
      <span className="muted small snb-find-count">{query ? (matches.length ? `${at >= 0 ? at + 1 : '–'} of ${matches.length}` : 'no matches') : ''}</span>
      <button type="button" className="btn btn-ghost btn-xs" onClick={() => go(-1)} disabled={!matches.length} title="Previous (Shift + Enter)">↑</button>
      <button type="button" className="btn btn-ghost btn-xs" onClick={() => go(1)} disabled={!matches.length} title="Next (Enter)">↓</button>
      <button type="button" className="btn btn-ghost btn-xs" disabled={at < 0 || !matches[at]}
        onClick={() => { onReplaceOne(matches[at], replacement); setAt((a) => a - 1) }}>Replace</button>
      <button type="button" className="btn btn-ghost btn-xs" disabled={!matches.length}
        onClick={() => onReplaceAll(query, replacement, matchCase, matches.length)}>Replace all</button>
      <button type="button" className="icon-btn" onClick={onClose} aria-label="Close find"><X size={14} /></button>
    </div>
  )
}

// ---- which notebook is open: the scratch one in this browser, or one saved to the account ----
export function NotebookMenu({ docs, docId, title, saveState, onOpen, onNew, onSaveScratch, onRename, onDuplicate, onDelete }) {
  const [open, setOpen] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [draft, setDraft] = useState(title)
  const box = useRef(null)
  useEffect(() => { setDraft(title); setRenaming(false) }, [title, docId])
  useEffect(() => {
    if (!open) return undefined
    const close = (e) => { if (!box.current?.contains(e.target)) setOpen(false) }
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) } }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc, true)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc, true) }
  }, [open])
  const commit = () => { setRenaming(false); if (draft.trim() && draft.trim() !== title) onRename(draft.trim()) }
  const label = docId ? title : 'Scratch notebook'
  return (
    <div className="snb-docbar" ref={box}>
      <NotebookPen size={16} className="snb-docicon" />
      {renaming ? (
        <input className="snb-title-input" value={draft} autoFocus maxLength={120} aria-label="Notebook name"
          onChange={(e) => setDraft(e.target.value)} onBlur={commit}
          onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') { e.stopPropagation(); setDraft(title); setRenaming(false) } }} />
      ) : (
        <button type="button" className="snb-doc-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" title="Switch notebook">
          <strong>{label}</strong> <ChevronDown size={14} />
        </button>
      )}
      {docId && !renaming && <button type="button" className="icon-btn snb-mini" onClick={() => setRenaming(true)} title="Rename" aria-label="Rename the notebook"><Pencil size={13} /></button>}
      <span className={`snb-save ${saveState}`}>
        {!docId ? 'only in this browser' : saveState === 'saving' ? 'Saving…' : saveState === 'unsaved' ? 'Unsaved changes' : saveState === 'error' ? 'Not saved — retrying' : <><Check size={12} /> Saved</>}
      </span>
      {!docId && <button type="button" className="btn btn-ghost btn-xs" onClick={onSaveScratch} title="Keep it in your account, on any laptop"><FilePlus2 size={13} /> Save to my account</button>}
      {open && (
        <div className="snb-doc-menu card" role="menu">
          <button type="button" role="menuitem" onClick={() => { setOpen(false); onNew() }}><Plus size={14} /> New notebook</button>
          {docId && <button type="button" role="menuitem" onClick={() => { setOpen(false); onDuplicate() }}><Copy size={14} /> Duplicate “{title}”</button>}
          {docId && <button type="button" role="menuitem" className="danger" onClick={() => { setOpen(false); onDelete() }}><Trash2 size={14} /> Delete “{title}”…</button>}
          <div className="snb-doc-sep">My notebooks</div>
          <button type="button" role="menuitem" className={!docId ? 'on' : ''} onClick={() => { setOpen(false); onOpen(null) }}>
            <span className="grow">Scratch notebook</span><span className="muted small">this browser</span>
          </button>
          {docs == null && <span className="muted small snb-doc-note"><Loader2 size={12} className="spin" /> Loading…</span>}
          {docs?.map((d) => (
            <button key={d.id} type="button" role="menuitem" className={d.id === docId ? 'on' : ''} onClick={() => { setOpen(false); onOpen(d.id) }}>
              <span className="grow">{d.title}</span><span className="muted small">{new Date(d.updated_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
            </button>
          ))}
          {docs?.length === 0 && <span className="muted small snb-doc-note">None saved yet — “New notebook” or “Save to my account” keeps one in your account.</span>}
        </div>
      )}
    </div>
  )
}
