// Dashboard → today's review question (spaced recall of quizzes you've passed). Its own file so the dashboard loads
// it — and the Markdown / maths / code renderer it needs — after the first paint.
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ArrowRight, Brain, CheckCircle2, RefreshCw, XCircle } from 'lucide-react'
import { api } from '../api'
import CodeBlock from './CodeBlock'
import Markdown from './Markdown'
import Working from './Working'
export default function DailyReview() {
  const [n, setN] = useState(0)
  const [q, setQ] = useState(null)
  const [state, setState] = useState('loading')   // loading | ready | none | error
  const [choice, setChoice] = useState(null)
  const [result, setResult] = useState(null)
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    setState('loading'); setChoice(null); setResult(null)
    api.dailyReview(n).then((r) => { setQ(r); setState('ready') })
      .catch((e) => setState(e.status === 404 ? 'none' : 'error'))
  }, [n])

  const check = async (i) => {
    if (result || checking) return
    setChoice(i); setChecking(true)
    try { setResult(await api.answerReview({ ...q.ref, choice: i })) } catch { setChoice(null) } finally { setChecking(false) }
  }

  return (
    <section className="card dash-card daily-review" style={q ? { '--g1': q.topic.gradient[0] } : undefined}>
      <div className="dash-card-head">
        <h2 className="section-title"><Brain size={18} /> Daily review</h2>
        {state === 'ready' && (q.source === 'mistake'
          ? <span className="review-mistake-tag small">a question you missed{q.mistakes_due > 1 ? ` · ${q.mistakes_due} to revisit` : ''}</span>
          : <span className="muted small">{q.source === 'passed' ? 'from a section you passed' : 'a taste of a first lesson'}</span>)}
      </div>
      {state === 'loading' && <p className="muted">Picking today's question…</p>}
      {state === 'none' && <p className="muted">No review questions yet — pass your first quiz and they'll start appearing here.</p>}
      {state === 'error' && <p className="muted">Couldn't load today's question. Try again later.</p>}
      {state === 'ready' && (
        <>
          <div className="eyebrow">{q.topic.title} · {q.section.title}</div>
          <Markdown className="q-text">{q.q}</Markdown>
          {q.code && <CodeBlock code={q.code} lang={q.code_lang || 'python'} compact />}
          <div className="review-opts">
            {q.options.map((o, i) => {
              const cls = result ? (i === result.answer ? 'right' : i === choice ? 'wrong' : '') : ''
              return (
                <button key={i} type="button" className={`review-opt review-btn ${cls}`} onClick={() => check(i)} disabled={!!result || checking}>
                  <span className="opt-letter">{String.fromCharCode(65 + i)}</span><Markdown className="inline-md">{o}</Markdown>
                  {result && i === result.answer && <span className="tagline">correct</span>}
                  {result && i === choice && i !== result.answer && <span className="tagline">your answer</span>}
                </button>
              )
            })}
          </div>
          {result && (
            <div className={`review-verdict ${result.correct ? 'ok' : 'bad'}`}>
              {result.correct ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
              <span className="grow">
                <strong>{result.correct ? 'Nice — still remembered!' : 'Not quite.'}</strong>{' '}
                {result.explain && <Markdown className="inline-md">{result.explain}</Markdown>}
              </span>
            </div>
          )}
          {result?.mistake && (
            <p className="muted small review-next">
              {result.mistake.cleared ? 'Cleared — you got it right three times in a row.'
                : `It'll come back in ${result.mistake.next_in_days} day${result.mistake.next_in_days === 1 ? '' : 's'}${result.correct ? '' : ' (questions you miss come back until they stick)'}.`}
            </p>
          )}
          {result && <Working md={result.working} emphasise={!result.correct} />}
          <div className="row gap-sm wrap daily-actions">
            {result && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setN((x) => x + 1)}><RefreshCw size={14} />
              {q.mistakes_due > 1 ? ' Next one to revisit' : ' Another question'}</button>}
            <Link className="btn btn-ghost btn-sm" to={`/learn/${q.ref.topic}/${q.ref.module}/${q.ref.section}`}>Open the lesson <ArrowRight size={14} /></Link>
          </div>
        </>
      )}
    </section>
  )
}

