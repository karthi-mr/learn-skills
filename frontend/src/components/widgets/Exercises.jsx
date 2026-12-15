// Small exercises inside lessons, checked in the browser (formats in lib/exercises.js):
//   ```predict-output  type what the code prints
//   ```fill-blank      fill the ___ gaps in the code
//   ```order-lines     put scrambled lines back in order (drag, or the ↑ ↓ buttons)
//   ```spot-bug        click the line with the bug
import { useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Bug, CheckCircle2, Eye, GripVertical, ListOrdered, PenLine, RotateCcw, Terminal, XCircle } from 'lucide-react'
import { highlight } from '../CodeBlock'
import Markdown from '../Markdown'
import {
  checkBlank, checkOrder, checkPredict, hashText, parseBug, parseFill, parseOrder, parsePredict, shuffled,
} from '../../lib/exercises'
import '../../styles/exercises.css'

function Code({ code, lang }) {
  return <pre className="ex-code"><code dangerouslySetInnerHTML={{ __html: highlight(code, lang) }} /></pre>
}

function Shell({ icon, title, state, children }) {
  return (
    <div className={`ex ${state || ''}`}>
      <div className="ex-head">{icon} <span>{title}</span></div>
      {children}
    </div>
  )
}

function Verdict({ ok, explain, onRetry, onReveal, revealed }) {
  if (ok == null) return null
  return (
    <div className={`ex-verdict ${ok ? 'ok' : 'bad'}`} role="status">
      <div className="ex-verdict-line">
        {ok ? <CheckCircle2 size={17} /> : <XCircle size={17} />}
        <strong>{ok ? 'Correct!' : revealed ? 'Here is the answer.' : 'Not quite.'}</strong>
        {!ok && !revealed && onRetry && <button type="button" className="btn btn-ghost btn-sm" onClick={onRetry}><RotateCcw size={13} /> Try again</button>}
        {!ok && !revealed && onReveal && <button type="button" className="btn btn-ghost btn-sm" onClick={onReveal}><Eye size={13} /> Show the answer</button>}
      </div>
      {(ok || revealed) && explain && <Markdown className="lesson-md ex-explain">{explain}</Markdown>}
    </div>
  )
}

/* ---------------------------------------------------------------- predict the output */
export function PredictOutput({ source }) {
  const ex = useMemo(() => parsePredict(source), [source])
  const [typed, setTyped] = useState('')
  const [ok, setOk] = useState(null)
  const [revealed, setRevealed] = useState(false)
  const check = () => setOk(checkPredict(ex.output, typed))
  return (
    <Shell icon={<Terminal size={16} />} title="Predict the output" state={ok ? 'is-correct' : ok === false ? 'is-wrong' : ''}>
      <Code code={ex.code} lang={ex.lang} />
      <label className="ex-label" htmlFor={`po-${hashText(source)}`}>What does it print? (one line per line of output)</label>
      <textarea id={`po-${hashText(source)}`} className="ex-output-input" rows={Math.min(8, Math.max(2, ex.output.split('\n').length))}
        value={typed} onChange={(e) => { setTyped(e.target.value); if (ok === false) setOk(null) }} spellCheck={false} disabled={ok || revealed}
        onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); check() } }} />
      {!ok && !revealed && <div className="ex-actions"><button type="button" className="btn btn-primary btn-sm" onClick={check} disabled={!typed.trim()}>Check</button></div>}
      {revealed && <pre className="ex-answer">{ex.output}</pre>}
      <Verdict ok={revealed ? false : ok} revealed={revealed} explain={ex.explain} onRetry={() => setOk(null)} onReveal={() => setRevealed(true)} />
    </Shell>
  )
}

/* ---------------------------------------------------------------- fill in the blank */
export function FillBlank({ source }) {
  const ex = useMemo(() => parseFill(source), [source])
  const [vals, setVals] = useState(() => Array(ex.blanks).fill(''))
  const [marks, setMarks] = useState(null)              // per blank: true / false, after Check
  const [revealed, setRevealed] = useState(false)
  const allOk = marks?.every(Boolean)
  const check = () => setMarks(vals.map((v, i) => checkBlank(ex.answers[i] || [], v)))
  const shown = revealed ? ex.answers.map((a) => a[0] || '') : vals
  return (
    <Shell icon={<PenLine size={16} />} title="Fill in the blanks" state={allOk ? 'is-correct' : marks ? 'is-wrong' : ''}>
      <pre className="ex-code ex-fill"><code>
        {ex.parts.map((part, i) => (
          <span key={i}>
            <span dangerouslySetInnerHTML={{ __html: highlight(part, ex.lang) }} />
            {i < ex.blanks && (
              <input className={`ex-blank ${marks ? (marks[i] ? 'ok' : 'bad') : ''}`} value={shown[i]} aria-label={`Blank ${i + 1}`}
                size={Math.max(4, ...(ex.answers[i] || ['']).map((a) => a.length + 1))} spellCheck={false} autoComplete="off"
                disabled={allOk || revealed}
                onChange={(e) => { const v = [...vals]; v[i] = e.target.value; setVals(v); setMarks(null) }}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); check() } }} />
            )}
          </span>
        ))}
      </code></pre>
      {!allOk && !revealed && <div className="ex-actions"><button type="button" className="btn btn-primary btn-sm" onClick={check} disabled={vals.some((v) => !v.trim())}>Check</button></div>}
      <Verdict ok={revealed ? false : marks ? allOk : null} revealed={revealed} explain={ex.explain}
        onRetry={() => setMarks(null)} onReveal={() => setRevealed(true)} />
    </Shell>
  )
}

/* ---------------------------------------------------------------- put the lines in order */
export function OrderLines({ source }) {
  const ex = useMemo(() => parseOrder(source), [source])
  const [order, setOrder] = useState(() => shuffled(ex.lines.length, hashText(source)))
  const [ok, setOk] = useState(null)
  const [revealed, setRevealed] = useState(false)
  const drag = useRef(null)
  const done = ok || revealed
  const move = (from, to) => {
    if (to < 0 || to >= order.length || from === to) return
    const next = [...order]
    const [x] = next.splice(from, 1)
    next.splice(to, 0, x)
    setOrder(next); setOk(null)
  }
  const shown = revealed ? ex.lines.map((_, i) => i) : order
  return (
    <Shell icon={<ListOrdered size={16} />} title="Put the lines in order" state={ok ? 'is-correct' : ok === false ? 'is-wrong' : ''}>
      <p className="ex-label">Drag the lines (or use the arrows) so the code works. The indentation is already right.</p>
      <ol className="ex-lines">
        {shown.map((li, pos) => (
          <li key={li} className={`ex-line ${ok === false && ex.lines[li] === ex.lines[pos] ? 'placed' : ''}`}
            draggable={!done} onDragStart={() => { drag.current = pos }} onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); if (drag.current != null) move(drag.current, pos); drag.current = null }}>
            {!done && <GripVertical size={14} className="ex-grip" aria-hidden="true" />}
            <span className="ex-src" dangerouslySetInnerHTML={{ __html: highlight(ex.lines[li], ex.lang) }} />
            {!done && (
              <span className="ex-move">
                <button type="button" className="icon-btn" onClick={() => move(pos, pos - 1)} disabled={pos === 0} aria-label={`Move line ${pos + 1} up`}><ArrowUp size={13} /></button>
                <button type="button" className="icon-btn" onClick={() => move(pos, pos + 1)} disabled={pos === order.length - 1} aria-label={`Move line ${pos + 1} down`}><ArrowDown size={13} /></button>
              </span>
            )}
          </li>
        ))}
      </ol>
      {!done && <div className="ex-actions"><button type="button" className="btn btn-primary btn-sm" onClick={() => setOk(checkOrder(ex.lines, order))}>Check</button></div>}
      <Verdict ok={revealed ? false : ok} revealed={revealed} explain={ex.explain} onReveal={() => setRevealed(true)} />
    </Shell>
  )
}

/* ---------------------------------------------------------------- spot the bug */
export function SpotBug({ source }) {
  const ex = useMemo(() => parseBug(source), [source])
  const [picked, setPicked] = useState(null)
  const [revealed, setRevealed] = useState(false)
  const ok = picked == null ? null : ex.bug.includes(picked)
  const done = ok || revealed
  return (
    <Shell icon={<Bug size={16} />} title="Spot the bug" state={ok ? 'is-correct' : ok === false ? 'is-wrong' : ''}>
      <p className="ex-label">{ex.bug.length > 1 ? 'Click a line with a bug.' : 'One line has a bug. Click it.'}</p>
      <ol className="ex-bug-lines">
        {ex.lines.map((line, i) => {
          const n = i + 1
          const state = done && ex.bug.includes(n) ? 'bug' : picked === n && !ok ? 'wrong' : ''
          return (
            <li key={i}>
              <button type="button" className={`ex-bug-line ${state}`} disabled={done || !line.trim()} onClick={() => setPicked(n)} aria-label={`Line ${n}: ${line.trim()}`}>
                <span className="ex-ln">{n}</span>
                <span className="ex-src" dangerouslySetInnerHTML={{ __html: highlight(line || ' ', ex.lang) }} />
              </button>
            </li>
          )
        })}
      </ol>
      <Verdict ok={revealed ? false : ok} revealed={revealed} explain={ex.explain} onRetry={() => setPicked(null)} onReveal={() => setRevealed(true)} />
    </Shell>
  )
}
