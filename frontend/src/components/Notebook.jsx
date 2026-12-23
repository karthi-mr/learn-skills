// Module-end notebook: Jupyter-style cells. Setup cells are read-only, task cells are yours to write.
// Running a cell re-runs every code cell above it on the server (fresh sandbox, shared namespace), so variables
// flow between cells like in Jupyter. Task cells show their hidden check's verdict; "Submit" scores the notebook.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, ChevronDown, Footprints, Lightbulb, Loader2, Play, PlayCircle, RotateCcw, Send, XCircle, Eye, EyeOff, NotebookPen } from 'lucide-react'
import { api } from '../api'
import CodeBlock from './CodeBlock'
import CodeEditor from './CodeEditor'
import EditorSettingsButton from './EditorSettings'
import Markdown from './Markdown'
import { plainCell, setupFrom } from '../lib/notebookTrace'

const Visualizer = lazy(() => import('./widgets/Visualizer'))

const storeKey = (t, m) => `skillforge.notebook.${t}.${m}`
const NO_FILES = []
const load = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null') } catch { return null } }
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* private mode */ } }

export function Output({ out, running }) {
  if (running) return <div className="nb-out running"><Loader2 size={14} className="spin" /> Running…</div>
  if (!out) return null
  const images = out.images || []
  const empty = !out.stdout && out.display == null && !out.error && !images.length
  return (
    <div className="nb-out">
      {out.stdout && <pre className="nb-stdout">{out.stdout}</pre>}
      {out.display != null && <pre className="nb-display">{out.display}</pre>}
      {images.map((b64, i) => <img key={i} className="nb-figure" src={`data:image/png;base64,${b64}`} alt={`Figure ${i + 1} produced by this cell`} />)}
      {out.error && <pre className="nb-error">{out.error}</pre>}
      {empty && <span className="muted small">✓ ran with no output</span>}
    </div>
  )
}

function Verdict({ check }) {
  if (!check) return null
  return check.passed
    ? <div className="nb-verdict ok"><CheckCircle2 size={16} /> Check passed</div>
    : <div className="nb-verdict bad"><XCircle size={16} /> {check.message}</div>
}

export default function Notebook({ data, topic, module, onSubmitted }) {
  const nb = data.notebook
  const key = storeKey(topic, module)
  const tasks = useMemo(() => nb.cells.filter((c) => c.type === 'task'), [nb])
  const [answers, setAnswers] = useState(() => {
    const saved = load(key) || {}
    return Object.fromEntries(tasks.map((t) => [t.id, saved[t.id] ?? nb.answers?.[t.id] ?? t.starter]))
  })
  const [outputs, setOutputs] = useState({})
  const [counts, setCounts] = useState({})          // Jupyter-style execution counters
  const [running, setRunning] = useState(null)       // cell id being run, '__all__' or '__submit__'
  const [error, setError] = useState('')
  const [hints, setHints] = useState({})
  const [shown, setShown] = useState({})
  const [viz, setViz] = useState(null)              // {id, n}: the task open in the step-through visualizer
  // the code that runs before a cell, as the grader runs it: setup cells as written, earlier tasks with the learner's code
  const earlierCode = (id) => {
    const out = []
    for (const c of nb.cells) {
      if (c.id === id) break
      if (c.type === 'code') out.push(c.code)
      else if (c.type === 'task') out.push(answers[c.id] ?? c.starter ?? '')
    }
    return out
  }
  const counter = useRef(0)

  useEffect(() => { save(key, answers) }, [key, answers])

  const apply = (cells) => {
    setOutputs((o) => { const n = { ...o }; for (const c of cells) n[c.id] = c; return n })
    setCounts((o) => { const n = { ...o }; for (const c of cells) n[c.id] = ++counter.current; return n })
  }

  const run = async (upto) => {
    if (running) return
    setRunning(upto || '__all__'); setError('')
    try { apply((await api.notebookRun(topic, module, { answers, upto })).cells) } catch (e) { setError(e.message) } finally { setRunning(null) }
  }

  const submit = async () => {
    if (running) return
    setRunning('__submit__'); setError('')
    try {
      const r = await api.notebookSubmit(topic, module, { answers })
      if (r.cells) apply(r.cells)
      onSubmitted(r)
    } catch (e) { setError(e.message) } finally { setRunning(null) }
  }

  const passing = tasks.filter((t) => outputs[t.id]?.check?.passed).length
  const busy = !!running
  let taskNo = 0

  return (
    <section className="card notebook">
      <div className="nb-toolbar">
        <span className="nb-title"><NotebookPen size={16} /> Notebook</span>
        <span className="muted small grow">{passing}/{tasks.length} tasks passing in your latest run · ⌘/Ctrl + Enter runs a cell</span>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run(null)}>
          {running === '__all__' ? <Loader2 size={14} className="spin" /> : <PlayCircle size={14} />} Run all
        </button>
        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={submit}>
          {running === '__submit__' ? <Loader2 size={14} className="spin" /> : <Send size={14} />} Submit for grading
        </button>
        <EditorSettingsButton compact />
      </div>
      {nb.intro && <Markdown className="lesson-md nb-intro">{nb.intro}</Markdown>}
      {error && <div className="form-error">{error}</div>}

      {nb.cells.map((c) => {
        if (c.type === 'markdown') return <div key={c.id} className="nb-cell nb-md"><Markdown className="lesson-md">{c.text}</Markdown></div>
        const isRunning = running === c.id || running === '__all__' || running === '__submit__'
        const label = <span className="nb-prompt">In [{counts[c.id] ?? ' '}]</span>
        if (c.type === 'code') {
          return (
            <div key={c.id} className="nb-cell nb-code">
              <div className="nb-cell-head">{label}<span className="muted small grow">setup cell</span>
                <button type="button" className="btn btn-ghost btn-xs" disabled={busy} onClick={() => run(c.id)}><Play size={13} /> Run</button>
              </div>
              <CodeBlock code={c.code} lang="python" compact />
              <Output out={outputs[c.id]} running={running === c.id || running === '__all__'} />
            </div>
          )
        }
        taskNo += 1
        const out = outputs[c.id]
        const solution = nb.solutions?.[c.id]
        return (
          <div key={c.id} className={`nb-cell nb-task ${out?.check ? (out.check.passed ? 'ok' : 'bad') : ''}`}>
            <div className="nb-task-head">
              <span className="nb-task-no">Task {taskNo}</span>
              <strong className="grow">{c.title}</strong>
              <span className="crit-pts">{c.points} pts</span>
            </div>
            <Markdown className="lesson-md nb-prompt-md">{c.prompt}</Markdown>
            <div className="nb-cell-head">{label}<span className="grow" />
              <button type="button" className="btn btn-ghost btn-xs" disabled={busy} title="Restore the starter code"
                onClick={() => setAnswers((a) => ({ ...a, [c.id]: c.starter }))}><RotateCcw size={13} /> Reset</button>
              {c.hint && <button type="button" className="btn btn-ghost btn-xs" onClick={() => setHints((h) => ({ ...h, [c.id]: !h[c.id] }))}><Lightbulb size={13} /> Hint</button>}
              <button type="button" className="btn btn-primary btn-xs" disabled={busy} onClick={() => run(c.id)}>
                {running === c.id ? <Loader2 size={13} className="spin" /> : <Play size={13} />} Run
              </button>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => setViz((v) => ({ id: c.id, n: (v?.n || 0) + 1 }))}
                title="Step through your code line by line (the cells above run first)" aria-label={`Visualize task ${taskNo}`}>
                <Footprints size={13} /> Visualize
              </button>
            </div>
            <div className="pg-editor nb-editor">
              <CodeEditor value={answers[c.id]} onChange={(v) => setAnswers((a) => ({ ...a, [c.id]: v }))} lang="python" tabSize={4}
                onRun={() => run(c.id)} minHeight={90} label={`Task ${taskNo} code`} check="syntax" statusBar={false} />
            </div>
            {hints[c.id] && <div className="nb-hint"><Lightbulb size={14} /> <Markdown className="inline-md">{c.hint}</Markdown></div>}
            {viz?.id === c.id && (
              <Suspense fallback={<div className="viz-loading muted"><Loader2 size={16} className="spin" /> Loading…</div>}>
                <Visualizer key={viz.n} code={plainCell(answers[c.id] ?? '')} mainName={`task ${taskNo}`} onClose={() => setViz(null)}
                  setup={setupFrom(earlierCode(c.id))} files={data.notebook.files || NO_FILES} />
              </Suspense>
            )}
            <Output out={out} running={isRunning} />
            <Verdict check={out?.check} />
            {solution && (
              <div className="nb-solution">
                <button type="button" className="btn btn-ghost btn-xs" onClick={() => setShown((s) => ({ ...s, [c.id]: !s[c.id] }))}>
                  {shown[c.id] ? <EyeOff size={13} /> : <Eye size={13} />} {shown[c.id] ? 'Hide' : 'Show'} a solution <ChevronDown size={13} />
                </button>
                {shown[c.id] && <CodeBlock code={solution} lang="python" compact />}
              </div>
            )}
          </div>
        )
      })}

      <div className="nb-footer">
        <span className="muted small grow">Submitting runs the whole notebook from the top and scores each task's hidden check. Your code is saved in this browser as you type.</span>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={submit}>
          {running === '__submit__' ? <Loader2 size={16} className="spin" /> : <Send size={16} />} Submit for grading
        </button>
      </div>
    </section>
  )
}
