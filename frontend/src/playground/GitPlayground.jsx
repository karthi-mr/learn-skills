// Playground → Git: a throwaway repository driven by real git commands, with a live diagram of the commit history.
// Every command runs on the server in the sandbox; the repository comes back packed and is kept in this browser,
// then sent with the next command — so it survives page reloads but never lives on the server.
import { useEffect, useMemo, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { api } from '../api'
import { HandoffBanner, useHandoff } from './HandoffBanner'
import { GitExplorer, GitTerminal, HistoryPanel, StepText, useGitSession } from './gitParts'
import { confirmDialog } from '../components/Dialog'

const STORE = 'skillforge.playground.git'
const loadSaved = () => { try { return JSON.parse(localStorage.getItem(STORE) || 'null') } catch { return null } }

export default function GitPlayground({ onShareData }) {
  const stored = useMemo(loadSaved, [])
  const { handoff, backup, close: closeHandoff } = useHandoff('git', stored)
  const lessonCommands = handoff?.payload?.commands || null
  // a shared repository opens as it was; commands from a lesson start a fresh, empty repository
  const initial = handoff?.payload?.state ? handoff.payload : lessonCommands ? { scenario: 'empty' } : stored
  const [scenarios, setScenarios] = useState([])
  const [scenario, setScenario] = useState(initial?.scenario || 'basics')
  const s = useGitSession({ storageKey: STORE, start: { scenario }, initial: initial?.state ? initial : null })

  useEffect(() => { api.gitScenarios().then((r) => setScenarios(r.scenarios)).catch(() => {}) }, [])
  useEffect(() => { onShareData?.(() => ({ scenario, state: s.repo, graph: s.graph, log: s.log.slice(-30) })) })
  const start = (id) => { setScenario(id); s.reset({ scenario: id }) }
  const current = scenarios.find((x) => x.id === scenario)

  return (
    <div className="pg-lang gp">
      <HandoffBanner info={handoff} onClose={closeHandoff} onRestore={backup?.state ? () => { setScenario(backup.scenario || 'basics'); s.restore(backup) } : null} />
      {lessonCommands && (
        <div className="gp-lesson-cmds">
          <span className="muted small">From the lesson — click to put a command in the terminal (a fresh, empty repository was started):</span>
          {lessonCommands.map((c, i) => <button key={i} type="button" className="gp-cmd" onClick={() => s.use(c)}>{c}</button>)}
        </div>
      )}
      <p className="muted small pg-note">
        A real git repository in a sandbox — commit, branch, merge, rebase, reset, stash… and watch the history diagram
        update. Editors and pagers are switched off, so use <code>git commit -m "…"</code>. Shell commands work too
        (<code>echo</code>, <code>cat</code>, <code>ls</code>). The repository is kept in this browser.
      </p>
      <div className="pg-examples">
        <span className="muted small">Scenario:</span>
        {scenarios.map((x) => (
          <button key={x.id} type="button" className={`chip-btn ${x.id === scenario ? 'on' : ''}`} title={x.summary}
            onClick={async () => { if (x.id === scenario || await confirmDialog({ title: `Start “${x.title}”?`, message: 'Your current repository will be replaced by this scenario’s starting repository.', confirmLabel: 'Start scenario' })) start(x.id) }}>{x.title}</button>
        ))}
      </div>

      <div className="gp-grid">
        <div className="gp-left">
          {current && (
            <div className="card gp-task">
              <div className="gp-task-head">
                <strong>{current.title}</strong>
                <button type="button" className="btn btn-ghost btn-xs" onClick={async () => { if (await confirmDialog({ title: 'Reset this scenario?', message: 'Your commits and changes in this repository will be lost — it goes back to how the scenario starts.', confirmLabel: 'Reset', danger: true })) start(scenario) }}><RotateCcw size={13} /> Reset</button>
              </div>
              <p className="muted small">{current.summary}</p>
              <ol>{current.steps.map((x, i) => <li key={i}><StepText text={x} onUse={s.use} /></li>)}</ol>
            </div>
          )}
          <GitTerminal s={s} hint="Type a git command and press Enter — or click a command in the steps above." />
          {s.error && <p className="form-error">{s.error}</p>}
        </div>
        <div className="gp-right">
          <HistoryPanel s={s} />
          <GitExplorer s={s} />
        </div>
      </div>
    </div>
  )
}
