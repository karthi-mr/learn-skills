import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, BookMarked, Brain, CheckCircle2, ChevronRight, Compass, Globe2, Info, Lightbulb, Mic, RotateCcw, StickyNote, XCircle, Zap } from 'lucide-react'
import Markdown from '../Markdown'
import Working from '../Working'
import CodeBlock from '../CodeBlock'

/* ---------------------------------------------------------------- Callout */
const CALLOUT_META = {
  tip: { icon: Lightbulb, label: 'Pro tip' },
  info: { icon: Info, label: 'Good to know' },
  warning: { icon: AlertTriangle, label: 'Watch out' },
  note: { icon: StickyNote, label: 'Note' },
  definition: { icon: BookMarked, label: 'Definition' },
  recognize: { icon: Compass, label: 'How to recognize it' },
  shortcut: { icon: Zap, label: 'Shortcuts & tricks' },
  example: { icon: Globe2, label: 'Real-world example' },
  interview: { icon: Mic, label: 'In the interview' },
}

export function Callout({ kind, body }) {
  const { icon: I, label } = CALLOUT_META[kind] || CALLOUT_META.note
  return (
    <div className={`callout callout-${kind}`}>
      <div className="callout-icon"><I size={18} /></div>
      <div className="callout-body">
        <div className="callout-label">{label}</div>
        <Markdown>{body}</Markdown>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- Check (inline knowledge check) */
function parseCheck(src) {
  const out = { q: '', options: [], answer: -1, explain: '', working: '' }
  for (const raw of src.split('\n')) {
    const line = raw.trimEnd()
    if (line.startsWith('Q:')) out.q = line.slice(2).trim()
    else if (line.startsWith('* ')) { out.answer = out.options.length; out.options.push(line.slice(2)) }
    else if (line.startsWith('- ')) out.options.push(line.slice(2))
    else if (line.startsWith('>>')) out.working += (out.working ? '\n' : '') + line.slice(2).replace(/^ /, '')
    else if (line.startsWith('>')) out.explain += (out.explain ? ' ' : '') + line.slice(1).trim()
    else if (line.trim() && !out.options.length) out.q += ' ' + line.trim()
  }
  return out
}

export function Check({ source }) {
  const data = useMemo(() => parseCheck(source), [source])
  const [chosen, setChosen] = useState(null)
  const answered = chosen !== null
  const correct = chosen === data.answer
  return (
    <div className={`check ${answered ? (correct ? 'is-correct' : 'is-wrong') : ''}`}>
      <div className="check-head"><Brain size={18} /> Quick check</div>
      <div className="check-q"><Markdown>{data.q}</Markdown></div>
      <div className="check-options">
        {data.options.map((opt, i) => {
          const state = !answered ? '' : i === data.answer ? 'right' : i === chosen ? 'wrong' : 'dim'
          return (
            <button key={i} className={`check-opt ${state}`} disabled={answered} onClick={() => setChosen(i)}>
              <span className="opt-letter">{String.fromCharCode(65 + i)}</span>
              <span className="opt-text"><Markdown>{opt}</Markdown></span>
              {state === 'right' && <CheckCircle2 size={18} />}
              {state === 'wrong' && <XCircle size={18} />}
            </button>
          )
        })}
      </div>
      <AnimatePresence>
        {answered && (
          <motion.div className="check-explain" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
            <strong>{correct ? '🎉 Correct!' : '🤔 Not quite.'}</strong> <Markdown className="inline-md">{data.explain}</Markdown>
            {!correct && <button className="btn btn-ghost btn-sm" onClick={() => setChosen(null)}><RotateCcw size={14} /> Try again</button>}
            <Working md={data.working} emphasise={!correct} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/* ---------------------------------------------------------------- Flashcards */
export function Flashcards({ source }) {
  const cards = useMemo(
    () => source.split('\n').filter((l) => l.includes('::')).map((l) => {
      const [front, ...rest] = l.split('::')
      return { front: front.trim(), back: rest.join('::').trim() }
    }),
    [source],
  )
  const [flipped, setFlipped] = useState({})
  return (
    <div className="flash-wrap">
      <div className="flash-title">🃏 Flashcards <span className="muted">— click a card to flip it</span></div>
      <div className="muted small flash-srs-note">Pass this lesson's quiz and these cards join your spaced-repetition review on the dashboard.</div>
      <div className="flash-grid">
        {cards.map((c, i) => (
          <button key={i} className={`flash ${flipped[i] ? 'flipped' : ''}`} onClick={() => setFlipped((f) => ({ ...f, [i]: !f[i] }))}>
            <div className="flash-inner">
              <div className="flash-face flash-front"><Markdown>{c.front}</Markdown></div>
              <div className="flash-face flash-back"><Markdown>{c.back}</Markdown></div>
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- Steps */
export function Steps({ source }) {
  const steps = useMemo(() => {
    const parts = []
    let cur = null
    for (const line of source.split('\n')) {
      if (line.startsWith('## ')) { cur = { title: line.slice(3), body: '' }; parts.push(cur) }
      else if (cur) cur.body += line + '\n'
    }
    return parts
  }, [source])
  const [shown, setShown] = useState(1)
  return (
    <div className="steps">
      {steps.slice(0, shown).map((s, i) => (
        <motion.div key={i} className="step" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }}>
          <div className="step-num">{i + 1}</div>
          <div className="step-body">
            <div className="step-title"><Markdown className="inline-md">{s.title}</Markdown></div>
            <Markdown>{s.body}</Markdown>
          </div>
        </motion.div>
      ))}
      <div className="steps-foot">
        <div className="steps-dots">{steps.map((_, i) => <i key={i} className={i < shown ? 'on' : ''} />)}</div>
        {shown < steps.length ? (
          <div className="row gap-sm">
            <button className="btn btn-ghost btn-sm" onClick={() => setShown(steps.length)}>Show all</button>
            <button className="btn btn-primary btn-sm" onClick={() => setShown((n) => n + 1)}>Next step <ChevronRight size={14} /></button>
          </div>
        ) : (
          <button className="btn btn-ghost btn-sm" onClick={() => setShown(1)}><RotateCcw size={14} /> Replay</button>
        )}
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- HTTP exchange */
export function HttpExchange({ source }) {
  const [req, res = ''] = source.split(/\n---\n/)
  const reqLines = req.trim().split('\n')
  const [method, ...pathParts] = reqLines[0].split(' ')
  const resLines = res.trim().split('\n')
  const statusLine = resLines[0] || ''
  const blank = resLines.findIndex((l, i) => i > 0 && !l.trim())
  const resHeaders = resLines.slice(1, blank === -1 ? 1 : blank).filter(Boolean)
  const resBody = resLines.slice(blank === -1 ? 1 : blank + 1).join('\n').trim()
  const code = parseInt(statusLine, 10)
  const tone = code >= 500 ? 'bad' : code >= 400 ? 'warn' : 'good'
  return (
    <div className="http">
      <div className="http-side">
        <div className="http-label">Request</div>
        <div className="http-line"><span className={`method m-${method.toLowerCase()}`}>{method}</span><code>{pathParts.join(' ')}</code></div>
        {reqLines.slice(1).map((h, i) => <div key={i} className="http-header">{h}</div>)}
      </div>
      <div className="http-arrow">→</div>
      <div className="http-side">
        <div className="http-label">Response</div>
        <div className="http-line"><span className={`status s-${tone}`}>{statusLine}</span></div>
        {resHeaders.map((h, i) => <div key={i} className="http-header">{h}</div>)}
        {resBody && <CodeBlock code={resBody} lang="json" compact />}
      </div>
    </div>
  )
}
