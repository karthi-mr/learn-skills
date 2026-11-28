// Playground → Git: a throwaway repository driven by real git commands, with a live diagram of the commit history.
// Every command runs on the server in the sandbox; the repository comes back packed (`state`) and is kept in this
// browser, then sent with the next command — so it survives page reloads but never lives on the server.
import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, FileText, GitBranch, Loader2, RotateCcw, Save, Terminal, X } from 'lucide-react'
import { api } from '../api'
import { describeStatus, labelsByCommit, layoutGraph } from './gitGraph'

const STORE = 'skillforge.playground.git'
const ROW = 34
const LANE = 20
const PAD = 16
const COLORS = ['#7c5cff', '#22b8cf', '#f59f00', '#e64980', '#40c057', '#4dabf7', '#fd7e14', '#be4bdb']

const loadSaved = () => { try { return JSON.parse(localStorage.getItem(STORE) || 'null') } catch { return null } }
const short = (h) => (h ? h.slice(0, 7) : '')

// "Run `git status` and …" → text and clickable command chips
function Step({ text, onUse }) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).filter(Boolean)
  return (
    <li>
      {parts.map((p, i) => (p.startsWith('`')
        ? <button key={i} type="button" className="gp-cmd" onClick={() => onUse(p.slice(1, -1))} title="Put this command in the terminal">{p.slice(1, -1)}</button>
        : p.startsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong> : <span key={i}>{p}</span>))}
    </li>
  )
}

function HistoryGraph({ graph, onPick }) {
  const layout = useMemo(() => layoutGraph(graph.commits || []), [graph])
  const labels = useMemo(() => labelsByCommit(graph), [graph])
  if (!graph.repo) return <p className="muted small gp-empty">There's no repository here — run <code>git init</code>, or reset the scenario.</p>
  if (!layout.rows.length) return <p className="muted small gp-empty">No commits yet. Create a file, <code>git add</code> it and <code>git commit -m "…"</code> — the first commit appears here.</p>
  const x = (lane) => PAD + lane * LANE
  const y = (row) => PAD + row * ROW
  const textX = x(layout.width - 1) + 22
  const height = y(layout.rows.length - 1) + PAD + 4
  return (
    <div className="gp-graph-scroll">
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
            <g key={commit.hash} className="gp-node" onClick={() => onPick(commit)}>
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

export default function GitPlayground() {
  const saved = useMemo(loadSaved, [])
  const [scenarios, setScenarios] = useState([])
  const [scenario, setScenario] = useState(saved?.scenario || 'basics')
  const [repo, setRepo] = useState(saved?.state || null)
  const [graph, setGraph] = useState(saved?.graph || null)
  const [log, setLog] = useState(saved?.log || [])
  const [history, setHistory] = useState(saved?.history || [])
  const [input, setInput] = useState('')
  const [hIndex, setHIndex] = useState(-1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [file, setFile] = useState(null)          // { path, text, original }
  const termEnd = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => { api.gitScenarios().then((r) => setScenarios(r.scenarios)).catch(() => {}) }, [])
  useEffect(() => {
    try { localStorage.setItem(STORE, JSON.stringify({ scenario, state: repo, graph, log: log.slice(-60), history: history.slice(-100) })) }
    catch { /* too big for this browser's storage: it still works until the page is closed */ }
  }, [scenario, repo, graph, log, history])
  useEffect(() => { termEnd.current?.scrollIntoView({ block: 'nearest' }) }, [log])

  const send = async (body, echo) => {
    setBusy(true); setError('')
    try {
      const r = await api.gitRun(body)
      setRepo(r.state); setGraph(r.graph)
      if (echo !== null) setLog((l) => [...l, { cmd: echo, out: r.stdout, err: r.stderr, code: r.exit_code }])
      return r
    } catch (e) {
      setError(e.message)
      if (echo) setLog((l) => [...l, { cmd: echo, out: '', err: e.message, code: -1 }])
      return null
    } finally {
      setBusy(false)
      setTimeout(() => inputRef.current?.focus(), 0)
    }
  }
  const start = (id) => { setScenario(id); setLog([]); setFile(null); setRepo(null); send({ scenario: id }, null) }
  useEffect(() => { if (!repo) start(scenario) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (cmd) => {
    const c = cmd.trim()
    if (!c || busy) return
    setHistory((h) => (h[h.length - 1] === c ? h : [...h, c])); setHIndex(-1); setInput('')
    if (c === 'clear') { setLog([]); return }
    if (c === 'reset') { start(scenario); return }
    const r = await send({ command: c, state: repo }, c)
    // keep an open file (without unsaved edits) in step with the repository, e.g. after a checkout or merge
    if (r) setFile((f) => {
      if (!f || f.text !== f.original) return f
      const now = r.graph.files.find((x) => x.path === f.path)
      return now?.content != null ? { path: f.path, text: now.content, original: now.content } : null
    })
  }
  const keys = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); run(input) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); const i = hIndex < 0 ? history.length - 1 : Math.max(0, hIndex - 1); if (history[i] != null) { setHIndex(i); setInput(history[i]) } }
    else if (e.key === 'ArrowDown') { e.preventDefault(); if (hIndex < 0) return; const i = hIndex + 1; if (i >= history.length) { setHIndex(-1); setInput('') } else { setHIndex(i); setInput(history[i]) } }
    else if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); setLog([]) }
  }
  const use = (cmd) => { setInput(cmd); setTimeout(() => { const el = inputRef.current; el?.focus(); el?.setSelectionRange(cmd.length, cmd.length) }, 0) }
  const openFile = (f) => {
    if (f.content == null) return
    setFile({ path: f.path, text: f.content, original: f.content })
  }
  const saveFile = async () => {
    if (!file) return
    const r = await send({ command: '', state: repo, write_path: file.path, write_content: file.text }, `# saved ${file.path} in the editor`)
    if (r) setFile((f) => ({ ...f, original: f.text }))
  }

  const g = graph || { repo: true, commits: [], refs: [], status: [], files: [] }
  const current = scenarios.find((s) => s.id === scenario)
  const prompt = `learner@skillforge:~/repo${g.branch ? ` (${g.branch}${g.state ? `|${g.state.toUpperCase()}` : ''})` : g.head ? ` (${short(g.head)}…)` : ''}$`
  const conflicts = g.status.filter((s) => describeStatus(s.code).tone === 'bad')
  const fileStatus = new Map(g.status.map((s) => [s.path, s.code]))
  const dirty = file && file.text !== file.original

  return (
    <div className="pg-lang gp">
      <p className="muted small pg-note">
        A real git repository in a sandbox — commit, branch, merge, rebase, reset, stash… and watch the history diagram
        update. Editors and pagers are switched off, so use <code>git commit -m "…"</code>. Shell commands work too
        (<code>echo</code>, <code>cat</code>, <code>ls</code>). The repository is kept in this browser.
      </p>
      <div className="pg-examples">
        <span className="muted small">Scenario:</span>
        {scenarios.map((s) => (
          <button key={s.id} type="button" className={`chip-btn ${s.id === scenario ? 'on' : ''}`} title={s.summary}
            onClick={() => { if (s.id === scenario || window.confirm(`Start “${s.title}”? Your current repository will be replaced.`)) start(s.id) }}>{s.title}</button>
        ))}
      </div>

      <div className="gp-grid">
        <div className="gp-left">
          {current && (
            <div className="card gp-task">
              <div className="gp-task-head">
                <strong>{current.title}</strong>
                <button type="button" className="btn btn-ghost btn-xs" onClick={() => { if (window.confirm('Reset this scenario to its starting repository?')) start(scenario) }}><RotateCcw size={13} /> Reset</button>
              </div>
              <p className="muted small">{current.summary}</p>
              <ol>{current.steps.map((s, i) => <Step key={i} text={s} onUse={use} />)}</ol>
            </div>
          )}
          <div className="gp-term" onClick={(e) => { if (!window.getSelection()?.toString() && e.target.tagName !== 'BUTTON') inputRef.current?.focus() }}>
            <div className="gp-term-head"><Terminal size={13} /> Terminal <span className="grow" /><span className="muted small">↑/↓ history · <code>clear</code> · <code>reset</code></span></div>
            <div className="gp-term-body">
              {log.length === 0 && <div className="gp-line muted">Type a git command and press Enter — or click a command in the steps above.</div>}
              {log.map((l, i) => (
                <div key={i} className="gp-entry">
                  <div className="gp-line"><span className="gp-prompt">$</span> {l.cmd}</div>
                  {l.out && <pre className="gp-out">{l.out}</pre>}
                  {l.err && <pre className={`gp-out ${l.code === 0 ? 'gp-info' : 'gp-err'}`}>{l.err}</pre>}
                </div>
              ))}
              <div ref={termEnd} />
              <div className="gp-input-line">
                <span className="gp-prompt">{prompt}</span>
                <input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={keys} disabled={busy}
                  spellCheck={false} autoComplete="off" autoCapitalize="off" aria-label="Git command" placeholder={busy ? '' : 'git status'} />
                {busy && <Loader2 size={14} className="spin" />}
              </div>
            </div>
          </div>
          {error && <p className="form-error">{error}</p>}
        </div>

        <div className="gp-right">
          <div className="card gp-panel">
            <div className="gp-panel-head">
              <GitBranch size={15} /> <strong>History</strong>
              <span className="muted small">{g.commits.length} commit{g.commits.length === 1 ? '' : 's'} · {g.refs.filter((r) => r.type === 'branch').length} branch{g.refs.filter((r) => r.type === 'branch').length === 1 ? '' : 'es'} · click a commit to use its hash</span>
            </div>
            {g.state && (
              <div className="gp-banner">
                <AlertTriangle size={14} />
                {g.state === 'merging' && (conflicts.length
                  ? <span>Merge in progress with {conflicts.length} conflict{conflicts.length > 1 ? 's' : ''}. Fix the file{conflicts.length > 1 ? 's' : ''}, <code>git add</code>, then <code>git commit</code> — or <code>git merge --abort</code>.</span>
                  : <span>Merge in progress — conflicts resolved. Finish with <code>git commit</code>.</span>)}
                {g.state === 'rebasing' && <span>Rebase paused. Fix conflicts, <code>git add</code>, then <code>git rebase --continue</code> — or <code>git rebase --abort</code>.</span>}
                {(g.state === 'cherry-picking' || g.state === 'reverting') && <span>{g.state === 'reverting' ? 'Revert' : 'Cherry-pick'} paused on a conflict — resolve, <code>git add</code>, then <code>git {g.state === 'reverting' ? 'revert' : 'cherry-pick'} --continue</code>.</span>}
              </div>
            )}
            <HistoryGraph graph={g} onPick={(c) => use(`${input}${input && !input.endsWith(' ') ? ' ' : ''}${short(c.hash)}`)} />
          </div>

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
                    <button type="button" className={`gp-file ${file?.path === f.path ? 'on' : ''}`} onClick={() => openFile(f)} disabled={f.content == null}>
                      <span className="grow">{f.path}</span>
                      {st && <span className={`gp-st ${st.tone}`}>{st.label}</span>}
                      {f.note === 'bin' && <span className="muted small">binary</span>}
                      {f.note === 'big' && <span className="muted small">too large to show</span>}
                    </button>
                  </li>
                )
              })}
              {g.status.filter((s) => s.code.includes('D') && !g.files.some((f) => f.path === s.path)).map((s) => (
                <li key={s.path}><span className="gp-file deleted"><span className="grow">{s.path}</span><span className={`gp-st ${describeStatus(s.code).tone}`}>{describeStatus(s.code).label}</span></span></li>
              ))}
            </ul>
            {file && (
              <div className="gp-editor">
                <div className="gp-editor-head">
                  <code>{file.path}</code>{dirty && <span className="muted small">— unsaved</span>}
                  <span className="grow" />
                  <button type="button" className="btn btn-primary btn-xs" onClick={saveFile} disabled={!dirty || busy}><Save size={13} /> Save</button>
                  <button type="button" className="icon-btn" onClick={() => setFile(null)} aria-label="Close the file"><X size={14} /></button>
                </div>
                {/<{7}|>{7}/.test(file.text) && <p className="gp-conflict-tip small"><AlertTriangle size={13} /> Conflict markers: keep the lines you want and delete the <code>{'<<<<<<<'}</code>, <code>=======</code> and <code>{'>>>>>>>'}</code> lines, then save and <code>git add {file.path}</code>.</p>}
                <textarea value={file.text} onChange={(e) => setFile((f) => ({ ...f, text: e.target.value }))} spellCheck={false}
                  rows={Math.min(18, Math.max(5, file.text.split('\n').length + 1))} aria-label={`Contents of ${file.path}`}
                  onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); saveFile() } }} />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
