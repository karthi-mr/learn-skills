// A module's HTML & CSS skills test: tasks solved in editors with a live preview, each checked automatically in the
// browser (real layout and computed styles). "Check" is practice; "Submit for grading" runs every check and saves the
// score (each task earns its points in proportion to the checks that pass). Work in progress is kept in this browser.
import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, ChevronDown, ChevronRight, Eye, Lightbulb, Loader2, Send, Target } from 'lucide-react'
import { api } from '../api'
import Markdown from './Markdown'
import WebPreview, { DEVICES, previewNote } from './WebPreview'
import { CheckList, WebEditors } from './widgets/WebRunner'
import { gradeWeb } from '../lib/webRunner'
import { confirmDialog } from './Dialog'
import SplitPane from './SplitPane'

const storeKey = (t, m) => `skillforge.weblab.${t}.${m}`
const load = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null') } catch { return null } }
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* private mode */ } }

function Task({ task, index, answer, onChange, result, onCheck, checking, solution, open, onToggle }) {
  const [device, setDevice] = useState('fit')
  const [hint, setHint] = useState(false)
  const [note, setNote] = useState('')
  const status = result ? (result.ok ? 'ok' : 'bad') : ''
  const widths = [...new Set(task.checks.map((c) => c.width).filter(Boolean))]
  return (
    <section className={`card weblab-task ${status}`} id={`task-${task.id}`}>
      <button type="button" className="weblab-task-head" onClick={onToggle} aria-expanded={open}>
        {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        <span className="weblab-num">Task {index + 1}</span>
        <strong className="grow">{task.title}</strong>
        {result && <span className={`weblab-score ${status}`}>{result.ok ? <CheckCircle2 size={14} /> : null} {result.passed}/{result.total} checks</span>}
        <span className="muted small">{task.points} pts</span>
      </button>
      {open && (
        <div className="weblab-body">
          <Markdown className="weblab-prompt">{task.prompt}</Markdown>
          <SplitPane id="web-lab" stackBelow={700} label="Resize the code and preview"
            left={<WebEditors html={answer.html} css={answer.css} onHtml={(v) => onChange({ ...answer, html: v })} onCss={(v) => onChange({ ...answer, css: v })} minHeight={220} onRun={onCheck} />}
            right={(
            <div className="web-run-out">
              <div className="wp-devices small" role="group" aria-label="Preview width">
                {DEVICES.map((d) => <button key={d.id} type="button" className={device === d.id ? 'on' : ''} aria-pressed={device === d.id} onClick={() => setDevice(d.id)}>{d.label}{d.width ? ` ${d.width}` : ''}</button>)}
              </div>
              <WebPreview html={answer.html} css={answer.css} device={device} height={300} autoHeight={device === 'fit'} maxHeight={520} onEvent={(m) => setNote(previewNote(m))} />
              {note && <p className="muted small web-note">{note}</p>}
            </div>
            )} />
          <div className="web-check-bar">
            <button type="button" className="btn btn-ghost btn-sm" onClick={onCheck} disabled={checking}>{checking ? <Loader2 size={14} className="spin" /> : <Target size={14} />} Check this task</button>
            <span className="muted small">{task.checks.length} automatic checks{widths.length ? ` · some at ${widths.join(' / ')}px wide` : ''} · ⌘/Ctrl + Enter</span>
            <span className="grow" />
            {task.hint && <button type="button" className="btn btn-ghost btn-xs" onClick={() => setHint((h) => !h)}><Lightbulb size={13} /> Hint</button>}
            {solution && <button type="button" className="btn btn-ghost btn-xs" onClick={async () => {
              if (await confirmDialog({ title: 'Load the reference solution?', message: 'It replaces your code for this task (your submitted answer is kept in your submission history).', confirmLabel: 'Load solution' })) onChange({ html: solution.html || answer.html, css: solution.css || answer.css })
            }}><Eye size={13} /> Reference solution</button>}
          </div>
          {hint && <p className="sc-hint small"><Lightbulb size={13} /> {task.hint}</p>}
          {result && <CheckList items={result.items} />}
        </div>
      )}
    </section>
  )
}

export default function WebLab({ data, topic, module, onSubmitted }) {
  const lab = data.web
  const key = storeKey(topic, module)
  const [answers, setAnswers] = useState(() => {
    const saved = load(key) || {}
    return Object.fromEntries(lab.tasks.map((t) => [t.id, saved[t.id] ?? lab.answers?.[t.id] ?? { html: t.html, css: t.css }]))
  })
  const [results, setResults] = useState({})
  const [checking, setChecking] = useState(null)
  const [open, setOpen] = useState(() => ({ [lab.tasks[0]?.id]: true }))
  const [error, setError] = useState('')
  useEffect(() => { save(key, answers) }, [key, answers])

  const total = useMemo(() => lab.tasks.reduce((s, t) => s + t.points, 0), [lab])
  const estimate = lab.tasks.reduce((s, t) => s + (results[t.id] ? Math.round(t.points * results[t.id].passed / results[t.id].total) : 0), 0)
  const checkTask = async (t) => {
    setChecking(t.id)
    const r = await gradeWeb({ ...answers[t.id], checks: t.checks })
    setResults((x) => ({ ...x, [t.id]: r }))
    setChecking(null)
    return r
  }
  const submit = async () => {
    setError(''); setChecking('__all__')
    try {
      const all = {}
      for (const t of lab.tasks) {
        // eslint-disable-next-line no-await-in-loop
        all[t.id] = await gradeWeb({ ...answers[t.id], checks: t.checks })
      }
      setResults(all)
      const r = await api.webSubmit(topic, module, {
        answers,
        results: Object.fromEntries(Object.entries(all).map(([id, x]) => [id, { passed: x.items.map((i) => i.ok), messages: x.items.map((i) => i.message) }])),
      })
      onSubmitted(r)
    } catch (e) {
      setError(e.message)
    } finally {
      setChecking(null)
    }
  }

  return (
    <div className="weblab">
      {lab.intro && <section className="card weblab-intro"><Markdown>{lab.intro}</Markdown></section>}
      {lab.tasks.map((t, i) => (
        <Task key={t.id} task={t} index={i} answer={answers[t.id]} onChange={(a) => { setAnswers((x) => ({ ...x, [t.id]: a })); setResults((x) => { const n = { ...x }; delete n[t.id]; return n }) }}
          result={results[t.id]} onCheck={() => checkTask(t)} checking={checking === t.id || checking === '__all__'} solution={lab.solutions?.[t.id]}
          open={!!open[t.id]} onToggle={() => setOpen((o) => ({ ...o, [t.id]: !o[t.id] }))} />
      ))}
      <section className="card weblab-submit">
        <div className="grow">
          <strong>Ready?</strong>
          <p className="muted small">Submitting runs every check on every task and saves your score. You can submit as many times as you like; your best score counts. {Object.keys(results).length > 0 && <>Checked so far: about <strong>{estimate}</strong> of {total} points.</>}</p>
          {error && <p className="form-error">{error}</p>}
        </div>
        <button type="button" className="btn btn-primary" onClick={submit} disabled={!!checking}>
          {checking === '__all__' ? <Loader2 size={16} className="spin" /> : <Send size={16} />} Submit for grading
        </button>
      </section>
    </div>
  )
}
