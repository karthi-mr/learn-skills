// Building blocks shared by Playground → Git and the Git labs in lessons: a repository session (useGitSession),
// the terminal, the history diagram, the in-progress banner and the files panel with its editor.
import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, FileText, FolderTree, GitBranch, Loader2, Save, Terminal, X } from 'lucide-react'
import { api } from '../api'
import CodeEditor from '../components/CodeEditor'
import { confirmDialog } from '../components/Dialog'
import FileExplorer from './FileExplorer'
import { complete } from '../lib/gitComplete'
import { describeStatus, labelsByCommit, layoutGraph } from './gitGraph'
import { dirName, fileLang } from './projectFiles'

const ROW = 34
const LANE = 20
const PAD = 16
const COLORS = ['#7c5cff', '#22b8cf', '#f59f00', '#e64980', '#40c057', '#4dabf7', '#fd7e14', '#be4bdb']
export const short = (h) => (h ? h.slice(0, 7) : '')
const EMPTY = { repo: true, commits: [], refs: [], status: [], files: [] }

// ------------------------------------------------------------------------------------------- session
// start: { scenario } or { setup } — how a fresh repository is built. checks: shell tests run after every command.
export function useGitSession({ storageKey, start, checks = null, initial = null }) {
  const stored = useMemo(() => initial || (() => { try { return JSON.parse(localStorage.getItem(storageKey) || 'null') } catch { return null } })(), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [repo, setRepo] = useState(stored?.state || null)
  const [graph, setGraph] = useState(stored?.graph || null)
  const [log, setLog] = useState(stored?.log || [])
  const [history, setHistory] = useState(stored?.history || [])
  const [results, setResults] = useState(stored?.results || null)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [file, setFile] = useState(null)          // { path, text, original }
  const inputRef = useRef(null)
  const startRef = useRef(start)
  startRef.current = start

  useEffect(() => {
    if (!storageKey) return
    try { localStorage.setItem(storageKey, JSON.stringify({ ...(startRef.current || {}), state: repo, graph, log: log.slice(-60), history: history.slice(-100), results })) }
    catch { /* too big for this browser's storage: it still works until the page is closed */ }
  }, [storageKey, repo, graph, log, history, results])

  const send = async (body, echo) => {
    setBusy(true); setError('')
    try {
      const r = await api.gitRun({ ...body, checks: checks || undefined })
      setRepo(r.state); setGraph(r.graph); setResults(r.checks || null)
      if (echo !== null) setLog((l) => [...l, { cmd: echo, out: r.stdout, err: r.stderr, code: r.exit_code }])
      return r
    } catch (e) {
      setError(e.message)
      if (echo) setLog((l) => [...l, { cmd: echo, out: '', err: e.message, code: -1 }])
      return null
    } finally {
      setBusy(false)
      setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 0)
    }
  }
  const reset = (how = startRef.current) => { setLog([]); setFile(null); setRepo(null); setResults(null); return send({ ...how }, null) }
  useEffect(() => { if (!repo) reset() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (cmd) => {
    const c = cmd.trim()
    if (!c || busy) return
    setHistory((h) => (h[h.length - 1] === c ? h : [...h, c])); setInput('')
    if (c === 'clear') { setLog([]); return }
    if (c === 'reset') { reset(); return }
    const r = await send({ command: c, state: repo }, c)
    if (r) setFile((f) => {                         // an open file without edits follows the repository (checkout, merge…)
      if (!f || f.text !== f.original) return f
      const now = r.graph.files.find((x) => x.path === f.path)
      return now?.content != null ? { path: f.path, text: now.content, original: now.content } : null
    })
  }
  const use = (cmd) => { setInput(cmd); setTimeout(() => { const el = inputRef.current; el?.focus(); el?.setSelectionRange(cmd.length, cmd.length) }, 0) }
  const saveFile = async () => {
    if (!file) return
    const r = await send({ command: '', state: repo, write_path: file.path, write_content: file.text }, `# saved ${file.path} in the editor`)
    if (r) setFile((f) => ({ ...f, original: f.text }))
  }
  const restore = (saved) => { setRepo(saved.state); setGraph(saved.graph || null); setLog(saved.log || []); setHistory(saved.history || []); setResults(saved.results || null); setFile(null) }
  return {
    repo, graph: graph || EMPTY, log, setLog, history, results, input, setInput, inputRef, busy, error, file, setFile,
    run, use, reset, send, saveFile, restore,
  }
}

// ------------------------------------------------------------------------------------------- terminal
export function GitTerminal({ s, height = 380, hint, resetLabel = 'Reset the repository?' }) {
  const [hIndex, setHIndex] = useState(-1)
  const [options, setOptions] = useState([])
  const end = useRef(null)
  useEffect(() => { end.current?.parentElement && (end.current.parentElement.scrollTop = end.current.parentElement.scrollHeight) }, [s.log, s.busy])
  const g = s.graph
  const prompt = `learner@skillforge:~/repo${g.branch ? ` (${g.branch}${g.state ? `|${g.state.toUpperCase()}` : ''})` : g.head ? ` (${short(g.head)}…)` : ''}$`
  const keys = (e) => {
    const h = s.history
    if (e.key === 'Tab' && !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey) {
      e.preventDefault()
      const c = complete(s.input, s.graph)
      s.setInput(c.text); setOptions(c.options.slice(0, 40))
      return
    }
    setOptions([])
    if (e.key === 'Enter') { e.preventDefault(); setHIndex(-1); s.run(s.input) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); const i = hIndex < 0 ? h.length - 1 : Math.max(0, hIndex - 1); if (h[i] != null) { setHIndex(i); s.setInput(h[i]) } }
    else if (e.key === 'ArrowDown') { e.preventDefault(); if (hIndex < 0) return; const i = hIndex + 1; if (i >= h.length) { setHIndex(-1); s.setInput('') } else { setHIndex(i); s.setInput(h[i]) } }
    else if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); s.setLog([]) }
  }
  return (
    <div className="gp-term" onClick={(e) => { if (!window.getSelection()?.toString() && e.target.tagName !== 'BUTTON') s.inputRef.current?.focus({ preventScroll: true }) }}>
      <div className="gp-term-head"><Terminal size={13} /> Terminal <span className="grow" /><span className="muted small">Tab completes · ↑/↓ history</span>
        <button type="button" className="gp-term-btn" onClick={() => { s.setLog([]); setOptions([]); s.inputRef.current?.focus({ preventScroll: true }) }} title="Clear the screen (or type clear, or Ctrl+L) — the repository stays as it is">Clear</button>
        <button type="button" className="gp-term-btn" disabled={s.busy} title="Start the repository again (or type reset)"
          onClick={async () => { if (await confirmDialog({ title: resetLabel, message: 'Your commits and changes in this repository are lost — it goes back to how it starts.', confirmLabel: 'Reset', danger: true })) { setOptions([]); s.reset() } }}>Reset</button>
      </div>
      <div className="gp-term-body" style={{ height }}>
        {s.log.length === 0 && <div className="gp-line muted">{hint || 'Type a git command and press Enter.'}</div>}
        {s.log.map((l, i) => (
          <div key={i} className="gp-entry">
            <div className="gp-line"><span className="gp-prompt">$</span> {l.cmd}</div>
            {l.out && <pre className="gp-out">{l.out}</pre>}
            {l.err && <pre className={`gp-out ${l.code === 0 ? 'gp-info' : 'gp-err'}`}>{l.err}</pre>}
          </div>
        ))}
        <div className="gp-input-line">
          <span className="gp-prompt">{prompt}</span>
          <input ref={s.inputRef} value={s.input} onChange={(e) => s.setInput(e.target.value)} onKeyDown={keys} disabled={s.busy}
            // a terminal: no ghost text, and none of the browser's own suggestions (earlier entries, autocorrect, password managers)
            type="text" name="git-command" spellCheck={false} autoComplete="off" autoCorrect="off" autoCapitalize="off"
            data-1p-ignore="true" data-lpignore="true" data-form-type="other" enterKeyHint="send" aria-label="Git command" />
          {s.busy && <Loader2 size={14} className="spin" />}
        </div>
        {options.length > 0 && <div className="gp-complete" aria-live="polite">{options.map((o) => <span key={o}>{o}</span>)}</div>}
        <div ref={end} />
      </div>
    </div>
  )
}

// ----------------------------------------------------------------------------------- in-progress banner
export function GitStateBanner({ graph: g }) {
  if (!g.state) return null
  const conflicts = g.status.filter((x) => describeStatus(x.code).tone === 'bad')
  return (
    <div className="gp-banner">
      <AlertTriangle size={14} />
      {g.state === 'merging' && (conflicts.length
        ? <span>Merge in progress with {conflicts.length} conflict{conflicts.length > 1 ? 's' : ''}. Fix the file{conflicts.length > 1 ? 's' : ''}, <code>git add</code>, then <code>git commit</code> — or <code>git merge --abort</code>.</span>
        : <span>Merge in progress — conflicts resolved. Finish with <code>git commit</code>.</span>)}
      {g.state === 'rebasing' && <span>Rebase paused. Fix conflicts, <code>git add</code>, then <code>git rebase --continue</code> — or <code>git rebase --abort</code>.</span>}
      {(g.state === 'cherry-picking' || g.state === 'reverting') && <span>{g.state === 'reverting' ? 'Revert' : 'Cherry-pick'} paused on a conflict — resolve, <code>git add</code>, then <code>git {g.state === 'reverting' ? 'revert' : 'cherry-pick'} --continue</code>.</span>}
    </div>
  )
}

// ------------------------------------------------------------------------------------------- diagram
export function HistoryGraph({ graph, onPick, maxHeight = 420 }) {
  const layout = useMemo(() => layoutGraph(graph.commits || []), [graph])
  const labels = useMemo(() => labelsByCommit(graph), [graph])
  if (!graph.repo) return <p className="muted small gp-empty">There's no repository here — run <code>git init</code>, or reset.</p>
  if (!layout.rows.length) return <p className="muted small gp-empty">No commits yet. Create a file, <code>git add</code> it and <code>git commit -m "…"</code> — the first commit appears here.</p>
  const x = (lane) => PAD + lane * LANE
  const y = (row) => PAD + row * ROW
  const textX = x(layout.width - 1) + 22
  const height = y(layout.rows.length - 1) + PAD + 4
  return (
    <div className="gp-graph-scroll" style={{ maxHeight }}>
      <svg className="gp-graph" width="100%" height={height} role="img" aria-label="Commit history diagram">
        {layout.edges.map((e, i) => {
          const color = COLORS[(e.merge ? e.to?.lane ?? e.from.lane : e.from.lane) % COLORS.length]
          const x1 = x(e.from.lane), y1 = y(e.from.row)
          if (!e.to) return <path key={i} d={`M${x1} ${y1} V${y1 + ROW * 0.7}`} stroke={color} strokeWidth="2" strokeDasharray="3 3" fill="none" />
          const x2 = x(e.to.lane), y2 = y(e.to.row)
          const d = x1 === x2 ? `M${x1} ${y1} V${y2}` : `M${x1} ${y1} C${x1} ${y1 + ROW * 0.6} ${x2} ${y1 + ROW * 0.4} ${x2} ${y1 + ROW} V${y2}`
          return <path key={i} d={d} stroke={color} strokeWidth="2" fill="none" opacity={e.merge ? 0.85 : 1} />
        })}
        {layout.rows.map(({ commit, lane }, i) => {
          const color = COLORS[lane % COLORS.length]
          const isHead = commit.hash === graph.head
          const tags = labels.get(commit.hash) || []
          return (
            <g key={commit.hash} className="gp-node" onClick={() => onPick?.(commit)}>
              <rect x="0" y={y(i) - ROW / 2} width="100%" height={ROW} className="gp-row-hit" />
              {isHead && <circle cx={x(lane)} cy={y(i)} r="9" fill="none" stroke={color} strokeWidth="2" opacity="0.5" />}
              <circle cx={x(lane)} cy={y(i)} r={commit.parents.length > 1 ? 6 : 5} fill={commit.parents.length > 1 ? 'var(--card-solid)' : color} stroke={color} strokeWidth={commit.parents.length > 1 ? 3 : 0} />
              <foreignObject x={textX} y={y(i) - ROW / 2} width="1200" height={ROW}>
                <div className="gp-row" title={`${commit.hash}\n${commit.author} · ${new Date(commit.date).toLocaleString()}`}>
                  {tags.map((t) => (
                    <span key={t.type + t.name} className={`gp-ref ${t.type} ${t.current ? 'current' : ''}`}>
                      {t.current && t.type === 'branch' ? 'HEAD → ' : ''}{t.type === 'tag' ? '🏷 ' : ''}{t.name}
                    </span>
                  ))}
                  <span className="gp-subject">{commit.subject}</span>
                  <code className="gp-hash">{short(commit.hash)}</code>
                  <span className="gp-author">{commit.author}</span>
                </div>
              </foreignObject>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

export function HistoryPanel({ s, maxHeight }) {
  const g = s.graph
  const branches = g.refs.filter((r) => r.type === 'branch').length
  return (
    <div className="card gp-panel">
      <div className="gp-panel-head">
        <GitBranch size={15} /> <strong>History</strong>
        <span className="muted small">{g.commits.length} commit{g.commits.length === 1 ? '' : 's'} · {branches} branch{branches === 1 ? '' : 'es'} · click a commit to use its hash</span>
      </div>
      <GitStateBanner graph={g} />
      <HistoryGraph graph={g} maxHeight={maxHeight} onPick={(c) => s.use(`${s.input}${s.input && !s.input.endsWith(' ') ? ' ' : ''}${short(c.hash)}`)} />
    </div>
  )
}

// ---------------------------------------------------------------------------------------- files + editor
export function GitFiles({ s }) {
  const g = s.graph
  const file = s.file
  const fileStatus = new Map(g.status.map((x) => [x.path, x.code]))
  const dirty = file && file.text !== file.original
  return (
    <div className="card gp-panel">
      <div className="gp-panel-head"><FileText size={15} /> <strong>Files</strong>
        <span className="muted small">{g.branch ? `on ${g.branch}` : g.head ? `detached at ${short(g.head)}` : ''} · click a file to edit it</span>
      </div>
      {g.status.length === 0 && g.repo && g.commits.length > 0 && <p className="muted small gp-clean">✓ Working tree clean — nothing to commit.</p>}
      <ul className="gp-files">
        {g.files.map((f) => {
          const code = fileStatus.get(f.path)
          const st = code ? describeStatus(code) : null
          return (
            <li key={f.path}>
              <button type="button" className={`gp-file ${file?.path === f.path ? 'on' : ''}`} disabled={f.content == null}
                onClick={() => f.content != null && s.setFile({ path: f.path, text: f.content, original: f.content })}>
                <span className="grow">{f.path}</span>
                {st && <span className={`gp-st ${st.tone}`}>{st.label}</span>}
                {f.note === 'bin' && <span className="muted small">binary</span>}
                {f.note === 'big' && <span className="muted small">too large to show</span>}
              </button>
            </li>
          )
        })}
        {g.status.filter((x) => x.code.includes('D') && !g.files.some((f) => f.path === x.path)).map((x) => (
          <li key={x.path}><span className="gp-file deleted"><span className="grow">{x.path}</span><span className={`gp-st ${describeStatus(x.code).tone}`}>{describeStatus(x.code).label}</span></span></li>
        ))}
      </ul>
      {file && (
        <div className="gp-editor">
          <div className="gp-editor-head">
            <code>{file.path}</code>{dirty && <span className="muted small">— unsaved</span>}
            <span className="grow" />
            <button type="button" className="btn btn-primary btn-xs" onClick={s.saveFile} disabled={!dirty || s.busy}><Save size={13} /> Save</button>
            <button type="button" className="icon-btn" onClick={() => s.setFile(null)} aria-label="Close the file"><X size={14} /></button>
          </div>
          {/<{7}|>{7}/.test(file.text) && <p className="gp-conflict-tip small"><AlertTriangle size={13} /> Conflict markers: keep the lines you want and delete the <code>{'<<<<<<<'}</code>, <code>=======</code> and <code>{'>>>>>>>'}</code> lines, then save and <code>git add {file.path}</code>.</p>}
          <textarea value={file.text} onChange={(e) => s.setFile((f) => ({ ...f, text: e.target.value }))} spellCheck={false}
            rows={Math.min(18, Math.max(5, file.text.split('\n').length + 1))} aria-label={`Contents of ${file.path}`}
            onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); s.saveFile() } }} />
        </div>
      )}
    </div>
  )
}

// ------------------------------------------------------------------- the repository as a file explorer
// VS Code's explorer over the working tree: status letters (U untracked, M modified, A added, D deleted, ! conflict),
// and every change is a real command that shows up in the terminal — touch, mkdir -p, git mv / mv, rm.
const quote = (p) => (/^[\w./-]+$/.test(p) ? p : `'${p.replace(/'/g, "'\\''")}'`)
const mkdirFor = (path) => (dirName(path) ? `mkdir -p ${quote(dirName(path))} && ` : '')
export function statusBadge(code) {
  const d = describeStatus(code)
  const letter = code === '??' ? 'U' : d.tone === 'bad' ? '!' : (code[1] !== ' ' ? code[1] : code[0])
  return { label: letter, tone: d.tone === 'muted' ? 'new' : d.tone, title: d.label }
}

export function GitExplorer({ s }) {
  const g = s.graph
  const file = s.file
  const [folders, setFolders] = useState([])
  // git lists a new folder once (`?? docs/`): every file under it is untracked too
  const status = useMemo(() => {
    const out = new Map()
    for (const x of g.status) {
      if (x.path.endsWith('/')) { for (const f of g.files) if (f.path.startsWith(x.path)) out.set(f.path, x.code) }
      else out.set(x.path, x.code)
    }
    return out
  }, [g.status, g.files])
  const gone = g.status.filter((x) => x.code.includes('D') && !g.files.some((f) => f.path === x.path)).map((x) => x.path)
  const files = useMemo(() => [...g.files.map((f) => ({ name: f.path, content: f.content ?? '' })), ...gone.map((p) => ({ name: p, content: '' }))], [g.files, gone.join('\n')]) // eslint-disable-line react-hooks/exhaustive-deps
  const badges = useMemo(() => {
    const out = {}
    for (const [path, code] of status) out[path] = statusBadge(code)
    for (const p of gone) out[p] = { ...out[p], tone: 'deleted' }
    return out
  }, [status, gone.join('\n')]) // eslint-disable-line react-hooks/exhaustive-deps
  const tracked = (path) => status.get(path) !== '??'
  const under = (dir) => g.files.filter((f) => f.path.startsWith(`${dir}/`))
  const sh = (cmd) => s.send({ command: cmd, state: s.repo }, cmd)
  const dirty = file && file.text !== file.original
  // folders git knows about only while they hold a file; empty ones are kept here until a file goes in
  useEffect(() => { setFolders((fs) => fs.filter((d) => !g.files.some((f) => f.path.startsWith(`${d}/`)))) }, [g.files])

  const open = async (path) => {
    const f = g.files.find((x) => x.path === path)
    if (!f || f.content == null || file?.path === path) return
    if (dirty && !(await confirmDialog({ title: `Discard your changes to ${file.path}?`, message: 'They aren’t saved yet. Save first to keep them.', confirmLabel: 'Discard', danger: true }))) return
    s.setFile({ path, text: f.content, original: f.content })
  }
  const create = async (path) => { const r = await sh(`${mkdirFor(path)}touch ${quote(path)}`); if (r) s.setFile({ path, text: '', original: '' }) }
  const rename = async (from, to) => {
    const r = await sh(`${mkdirFor(to)}${tracked(from) ? 'git mv' : 'mv'} ${quote(from)} ${quote(to)}`)
    if (r && file?.path === from) s.setFile((f) => ({ ...f, path: to }))
  }
  const renameDir = async (from, to) => {
    const inside = under(from)
    if (!inside.length) { setFolders((fs) => fs.map((d) => (d === from ? to : d.startsWith(`${from}/`) ? to + d.slice(from.length) : d))); return }
    const r = await sh(`${mkdirFor(to)}${inside.some((f) => tracked(f.path)) ? 'git mv' : 'mv'} ${quote(from)} ${quote(to)}`)
    if (r && file?.path.startsWith(`${from}/`)) s.setFile((f) => ({ ...f, path: to + f.path.slice(from.length) }))
  }
  const remove = async (path) => {
    if (!tracked(path) && !(await confirmDialog({ title: `Delete ${path}?`, message: "It isn't committed, so git can't bring it back.", confirmLabel: 'Delete', danger: true }))) return
    const r = await sh(`rm ${quote(path)}`)
    if (r && file?.path === path) s.setFile(null)
  }
  const removeDir = async (path) => {
    const inside = under(path)
    if (!inside.length) { setFolders((fs) => fs.filter((d) => d !== path && !d.startsWith(`${path}/`))); return }
    if (!(await confirmDialog({ title: `Delete ${path}/?`, message: `rm -r removes the folder and its ${inside.length} file${inside.length === 1 ? '' : 's'}${inside.some((f) => !tracked(f.path)) ? ' — files that were never committed are gone for good' : ' (git restore brings committed files back)'}.`, confirmLabel: 'Delete', danger: true }))) return
    const r = await sh(`rm -r ${quote(path)}`)
    if (r && file?.path.startsWith(`${path}/`)) s.setFile(null)
  }

  return (
    <div className="card gp-panel gp-fx">
      <div className="gp-panel-head"><FolderTree size={15} /> <strong>Files</strong>
        <span className="muted small">{g.branch ? `on ${g.branch}` : g.head ? `detached at ${short(g.head)}` : ''} · changes run as commands in the terminal</span>
      </div>
      {g.status.length === 0 && g.repo && g.commits.length > 0 && <p className="muted small gp-clean">✓ Working tree clean — nothing to commit.</p>}
      <div className="gp-ide">
        <FileExplorer lang="git" title="Working tree" files={files} folders={folders} mainName={null} current={file?.path || null} badges={badges}
          readOnly={(p) => gone.includes(p)} disabled={s.busy} limit={60}
          onOpen={open} onCreateFile={create} onCreateFolder={(p) => setFolders((fs) => [...fs, p])} onRenameFile={rename} onRenameFolder={renameDir}
          onDeleteFile={remove} onDeleteFolder={removeDir} onImport={() => {}}
          note={<>U untracked · M modified · A added · D deleted · ! conflict</>} />
        <div className="gp-ide-main">
          {file ? (
            <div className="gp-editor">
              <div className="gp-editor-head">
                <code>{file.path}</code>{dirty && <span className="muted small">— unsaved</span>}
                {status.get(file.path) && <span className={`gp-st ${describeStatus(status.get(file.path)).tone}`}>{describeStatus(status.get(file.path)).label}</span>}
                <span className="grow" />
                <button type="button" className="btn btn-primary btn-xs" onClick={s.saveFile} disabled={!dirty || s.busy} title="Save (⌘/Ctrl + S)"><Save size={13} /> Save</button>
                <button type="button" className="icon-btn" onClick={() => s.setFile(null)} aria-label="Close the file"><X size={14} /></button>
              </div>
              {/<{7}|>{7}/.test(file.text) && <p className="gp-conflict-tip small"><AlertTriangle size={13} /> Conflict markers: keep the lines you want and delete the <code>{'<<<<<<<'}</code>, <code>=======</code> and <code>{'>>>>>>>'}</code> lines, then save and <code>git add {file.path}</code>.</p>}
              <CodeEditor key={file.path} value={file.text} onChange={(v) => s.setFile((f) => ({ ...f, text: v }))} lang={fileLang('git', file.path)} tabSize={2}
                minHeight={260} label={`Contents of ${file.path}`} onSave={s.saveFile} statusBar={false} />
            </div>
          ) : (
            <div className="gp-ide-empty muted small">
              <FileText size={18} />
              <span>Click a file to edit it. New file, new folder, rename (F2), drag to move and delete each run a command you can see in the terminal.</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// "Run `git status` and …" → text with clickable command chips (scenario steps, lab goals)
export function StepText({ text, onUse }) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).filter(Boolean)
  return parts.map((p, i) => (p.startsWith('`')
    ? <button key={i} type="button" className="gp-cmd" onClick={() => onUse(p.slice(1, -1))} title="Put this command in the terminal">{p.slice(1, -1)}</button>
    : p.startsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong> : <span key={i}>{p}</span>))
}
