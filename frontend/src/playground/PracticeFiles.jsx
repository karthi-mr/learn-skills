// Playground → Bash: the practice file tree every script starts in (a fresh copy per run).
// Click a file to peek at it; "Use in script" adds a command for it to the editor.
import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, FileText, Folder, FolderOpen, Plus } from 'lucide-react'
import { api } from '../api'

const fmtSize = (b) => (b < 1024 ? `${b} B` : `${(b / 1024).toFixed(1)} KB`)

function buildTree(files) {
  const root = { dirs: {}, files: [] }
  for (const f of files) {
    const parts = f.path.split('/')
    let node = root
    for (const dir of parts.slice(0, -1)) node = (node.dirs[dir] ||= { dirs: {}, files: [] })
    node.files.push(f)
  }
  return root
}

function Dir({ name, node, depth, selected, onSelect }) {
  const [open, setOpen] = useState(depth < 1)
  return (
    <li>
      <button type="button" className="pf-row" style={{ paddingLeft: 8 + depth * 14 }} onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}{open ? <FolderOpen size={14} /> : <Folder size={14} />} {name}/
      </button>
      {open && <Tree node={node} depth={depth + 1} selected={selected} onSelect={onSelect} />}
    </li>
  )
}

function Tree({ node, depth, selected, onSelect }) {
  return (
    <ul className="pf-tree">
      {Object.entries(node.dirs).sort().map(([name, child]) => <Dir key={name} name={name} node={child} depth={depth} selected={selected} onSelect={onSelect} />)}
      {node.files.map((f) => (
        <li key={f.path}>
          <button type="button" className={`pf-row ${selected === f.path ? 'on' : ''}`} style={{ paddingLeft: 22 + depth * 14 }} onClick={() => onSelect(f)}>
            <FileText size={14} /> <span className="grow">{f.path.split('/').pop()}</span> <small className="muted">{fmtSize(f.bytes)}</small>
          </button>
        </li>
      ))}
    </ul>
  )
}

const commandFor = (f) => {
  if (f.path.endsWith('.sh')) return `./${f.path}`
  if (f.path.endsWith('.json')) return `jq . ${f.path}`
  if (f.path.endsWith('.csv')) return `head -n 5 ${f.path} | column -s, -t`
  if (f.lines > 20) return `tail -n 20 ${f.path}`
  return `cat ${f.path}`
}

export default function PracticeFiles({ onInsert }) {
  const [files, setFiles] = useState(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(true)
  const [selected, setSelected] = useState(null)
  useEffect(() => { api.shellFiles().then((r) => setFiles(r.files)).catch((e) => setError(e.message)) }, [])
  const tree = useMemo(() => buildTree(files || []), [files])

  return (
    <div className="pf card">
      <button type="button" className="pf-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />} <Folder size={15} /> <strong>Practice files</strong>
        <span className="muted small">{files ? `${files.length} files · ` : ''}every run starts in a fresh copy, so experiment freely (rm, sed -i, mv…)</span>
      </button>
      {error && <p className="form-error">{error}</p>}
      {open && files && (
        <div className="pf-body">
          <div className="pf-side"><Tree node={tree} depth={0} selected={selected?.path} onSelect={setSelected} /></div>
          <div className="pf-view">
            {selected ? (
              <>
                <div className="pf-view-head">
                  <code>{selected.path}</code>
                  <span className="muted small">{selected.lines} lines · {fmtSize(selected.bytes)}</span>
                  <button type="button" className="btn btn-ghost btn-xs" onClick={() => onInsert(commandFor(selected))}><Plus size={13} /> Use in script</button>
                </div>
                <pre className="pf-content">{selected.content}{selected.truncated ? '\n…' : ''}</pre>
              </>
            ) : <p className="muted small pf-empty">Pick a file to see what's inside.</p>}
          </div>
        </div>
      )}
    </div>
  )
}
