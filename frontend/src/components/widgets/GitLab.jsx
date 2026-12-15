// ```git-lab lesson widget: a hands-on Git exercise in a real sandboxed repository. A setup script builds the
// starting repository; after every command the lab's checks inspect the result (branches, commits, file contents)
// and tick off. Progress is kept in this browser per lesson. Format: see backend/app/grader/gitbox.py parse_lab.
import { useMemo, useState } from 'react'
import { useLocation } from 'react-router'
import { CheckCircle2, Circle, Eye, EyeOff, FlaskConical, RotateCcw } from 'lucide-react'
import { GitFiles, GitTerminal, HistoryPanel, StepText, useGitSession } from '../../playground/gitParts'
import { confirmDialog } from '../Dialog'

export function parseLab(source) {
  const lab = { title: '', goal: '', setup: '', checks: [], solution: [] }
  const parts = { setup: [], checks: [], solution: [] }
  let section = null
  for (const line of source.split('\n')) {
    const head = line.trim()
    const m = head.match(/^--- (setup|checks|solution)$/)
    if (m) section = m[1]
    else if (section) parts[section].push(line)
    else if (/^title:/i.test(head)) lab.title = head.slice(6).trim()
    else if (/^goal:/i.test(head)) lab.goal = head.slice(5).trim()
  }
  lab.setup = parts.setup.join('\n').replace(/^\n+|\n+$/g, '')
  lab.checks = parts.checks.filter((l) => l.includes(' :: ')).map((l) => { const i = l.indexOf(' :: '); return { label: l.slice(0, i).trim(), test: l.slice(i + 4).trim() } })
  lab.solution = parts.solution.map((l) => l.trim()).filter(Boolean)
  return lab
}

export default function GitLab({ source }) {
  const lab = useMemo(() => parseLab(source), [source])
  const { pathname } = useLocation()
  const tests = useMemo(() => lab.checks.map((c) => c.test), [lab])
  const s = useGitSession({ storageKey: `skillforge.lab.${pathname}.${lab.title}`, start: { setup: lab.setup }, checks: tests })
  const [showSolution, setShowSolution] = useState(false)
  // checks stay neutral until you've run something: some are trivially true at the start ("no merge in progress")
  const results = s.log.length ? s.results : null
  const passed = results ? results.filter(Boolean).length : 0
  const done = results && passed === lab.checks.length

  return (
    <div className={`card git-lab ${done ? 'done' : ''}`}>
      <div className="git-lab-head">
        <span className="git-lab-badge"><FlaskConical size={14} /> Git lab</span>
        <strong className="grow">{lab.title}</strong>
        <span className={`git-lab-score ${done ? 'ok' : ''}`}>{results ? `${passed}/${lab.checks.length} checks` : `${lab.checks.length} checks`}</span>
        <button type="button" className="btn btn-ghost btn-xs" onClick={() => setShowSolution((v) => !v)}>{showSolution ? <EyeOff size={13} /> : <Eye size={13} />} {showSolution ? 'Hide' : 'Show'} a solution</button>
        <button type="button" className="btn btn-ghost btn-xs" disabled={s.busy} onClick={async () => { if (await confirmDialog({ title: 'Start this lab again?', message: 'The repository goes back to how the lab starts; your commands and changes are lost.', confirmLabel: 'Start again', danger: true })) s.reset() }}><RotateCcw size={13} /> Reset</button>
      </div>
      <p className="git-lab-goal"><StepText text={lab.goal} onUse={s.use} /></p>
      <ul className="git-lab-checks">
        {lab.checks.map((c, i) => {
          const ok = results?.[i]
          return <li key={i} className={ok ? 'ok' : ''}>{ok ? <CheckCircle2 size={15} /> : <Circle size={15} />} {c.label}</li>
        })}
      </ul>
      {done && <div className="git-lab-done">🎉 Lab complete — every check passes. Try <code>git log --oneline --graph --all</code> to admire your history.</div>}
      {showSolution && (
        <div className="git-lab-solution">
          <span className="muted small">One way to do it (click a command to put it in the terminal):</span>
          {lab.solution.map((c, i) => <button key={i} type="button" className="gp-cmd" onClick={() => s.use(c)}>{c}</button>)}
        </div>
      )}
      <div className="git-lab-grid">
        <GitTerminal s={s} height={260} resetLabel="Start this lab again?" hint="This is a real repository. Run git commands here — the checks above update after every command." />
        <div className="git-lab-side">
          <HistoryPanel s={s} maxHeight={240} />
          <GitFiles s={s} />
        </div>
      </div>
      {s.error && <p className="form-error">{s.error}</p>}
    </div>
  )
}
