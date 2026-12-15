import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { ArrowLeft, ArrowRight, CheckCircle2, Compass, Loader2, Send, XCircle } from 'lucide-react'
import { api } from '../api'
import CodeBlock from '../components/CodeBlock'
import Markdown from '../components/Markdown'
import { Crumbs, ErrorState, Loader, Page } from '../components/ui'

// A course's placement test (app/placement.py): a few questions from each module; the modules you know (from
// module 1 on, in order) are skipped — they count as cleared, so the course continues from the first one you didn't.
export default function PlacementPage() {
  const { topic } = useParams()
  const [course, setCourse] = useState(null)
  const [test, setTest] = useState(null)
  const [answers, setAnswers] = useState([])
  const [idx, setIdx] = useState(0)
  const [started, setStarted] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api.topic(topic).then(setCourse).catch((e) => setError(e.message))
  }, [topic])

  const start = async () => {
    setError('')
    try {
      const t = await api.placement(topic)
      setTest(t); setAnswers(t.questions.map(() => null)); setIdx(0); setStarted(true)
    } catch (e) { setError(e.message) }
  }

  const submit = async () => {
    setSubmitting(true)
    try {
      const r = await api.submitPlacement(topic, answers, test.attempt)
      setResult(r)
      window.dispatchEvent(new Event('skillforge:progress'))
      window.scrollTo({ top: 0 })
    } catch (e) { setError(e.message) } finally { setSubmitting(false) }
  }

  if (error && !course) return <Page><ErrorState message={error} /></Page>
  if (!course) return <Page><Loader label="Loading the course…" /></Page>
  const crumbs = <Crumbs items={[{ label: course.title, to: `/learn/${topic}` }, { label: 'Placement test' }]} />
  const p = course.placement || {}

  if (result) {
    const startModule = course.modules.find((m) => m.slug === result.start)
    return (
      <Page>
        {crumbs}
        <section className="card placement-result" aria-labelledby="placement-title">
          <p className="eyebrow"><Compass size={14} /> Placement test · {result.score} of {result.total} right</p>
          <h1 id="placement-title">{result.placed.length
            ? `You can skip ${result.placed.length} module${result.placed.length === 1 ? '' : 's'}`
            : 'Start from the beginning'}</h1>
          <p className="muted">
            {result.placed.length
              ? 'Skipped modules count as cleared, so the next one is open. Their lessons stay open if you want a refresher — and the course certificate still needs them done.'
              : `You need ${test.pass} of ${test.per_module} right in a module to skip it, starting with module 1. Module 1 is the place to start.`}
          </p>
          <table className="placement-table">
            <thead><tr><th>Module</th><th>Right</th><th>Result</th></tr></thead>
            <tbody>
              {result.modules.map((m, i) => (
                <tr key={m.slug} className={m.placed ? 'placed' : ''}>
                  <td>{i + 1}. {m.title}</td>
                  <td>{m.right} / {m.asked}</td>
                  <td>{m.placed ? <span className="ok"><CheckCircle2 size={15} /> Skipped</span>
                    : <span className="muted">{result.modules.slice(0, i).every((x) => x.placed) ? 'Start here' : '—'}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="quiz-foot">
            <Link className="btn btn-ghost" to={`/learn/${topic}`}>Back to the course</Link>
            {startModule
              ? <Link className="btn btn-primary btn-lg" to={`/learn/${topic}/${startModule.slug}`}>Start module {course.modules.indexOf(startModule) + 1}: {startModule.title} <ArrowRight size={16} /></Link>
              : <Link className="btn btn-primary btn-lg" to={`/learn/${topic}`}>Go to the course <ArrowRight size={16} /></Link>}
          </div>
        </section>
        <details className="card placement-review">
          <summary>Review the answers</summary>
          {result.review.map((r, i) => (
            <div key={i} className="placement-review-item">
              <p className="muted small">{i + 1}. {r.source}</p>
              <Markdown>{r.q}</Markdown>
              {r.code && <CodeBlock code={r.code} lang={r.code_lang || 'python'} compact />}
              <p className={r.correct ? 'ok' : 'bad'}>
                {r.correct ? <CheckCircle2 size={15} /> : <XCircle size={15} />}{' '}
                {r.chosen == null ? 'Not answered' : `Your answer: ${r.options[r.chosen]}`}{!r.correct && ` · Right answer: ${r.options[r.answer]}`}
              </p>
              {r.explain && <Markdown className="muted small">{r.explain}</Markdown>}
            </div>
          ))}
        </details>
      </Page>
    )
  }

  if (!started) {
    return (
      <Page>
        {crumbs}
        <section className="card placement-intro" aria-labelledby="placement-title">
          <p className="eyebrow"><Compass size={14} /> Placement test</p>
          <h1 id="placement-title">Already know some of {course.title}?</h1>
          {p.taken ? <p>You've already taken this course's placement test{p.placed ? ` — it skipped ${p.placed} module${p.placed === 1 ? '' : 's'}` : ''}.</p>
            : !p.available ? <p>The placement test is for the start of a course: enroll first, and take it before you finish any module past the first.</p>
              : <>
                <p>Answer a few questions from each module. Every module you know — starting with module 1, in order — is skipped, so you start where it gets new.</p>
                <ul className="placement-facts">
                  <li>3 questions per module, from its lesson quizzes · about {Math.max(3, Math.round(course.modules.length * 3 * 0.75))} minutes</li>
                  <li>Skip a module with 2 of its 3 right — the course goes on from the first module you don't skip</li>
                  <li>One try. Skipped modules stay open for a refresher; the certificate still needs them done</li>
                </ul>
              </>}
          {error && <p className="error">{error}</p>}
          <div className="quiz-foot">
            <Link className="btn btn-ghost" to={`/learn/${topic}`}><ArrowLeft size={16} /> Back to the course</Link>
            {p.available && <button type="button" className="btn btn-primary btn-lg" onClick={start}>Start the placement test <ArrowRight size={16} /></button>}
          </div>
        </section>
      </Page>
    )
  }

  const q = test.questions[idx]
  const total = test.questions.length
  const answered = answers.filter((a) => a !== null).length
  const choose = (i) => setAnswers((a) => a.map((v, j) => (j === idx ? i : v)))
  return (
    <Page>
      {crumbs}
      <p className="eyebrow"><Compass size={14} /> Placement test · question {idx + 1} of {total} · {answered} answered</p>
      <div className="placement-bar" aria-hidden><span style={{ width: `${(100 * (idx + 1)) / total}%` }} /></div>
      <div className="question card">
        <div className="q-num">Question {idx + 1} of {total}{q.source && <span className="q-source">{q.source}</span>}</div>
        <Markdown className="q-text">{q.q}</Markdown>
        {q.code && <CodeBlock code={q.code} lang={q.code_lang || 'python'} compact />}
        <div className="q-options" role="radiogroup" aria-label="Answers">
          {q.options.map((o, i) => (
            <button key={i} type="button" role="radio" aria-checked={answers[idx] === i} className={`q-opt ${answers[idx] === i ? 'sel' : ''}`} onClick={() => choose(i)}>
              <span className="opt-letter">{String.fromCharCode(65 + i)}</span>
              <Markdown className="inline-md">{o}</Markdown>
            </button>
          ))}
          <button type="button" className="q-opt q-opt-unsure" onClick={() => { choose(null); if (idx < total - 1) setIdx(idx + 1) }}>
            <span className="opt-letter">?</span> I don't know this yet
          </button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="quiz-foot">
        <button type="button" className="btn btn-ghost" disabled={idx === 0} onClick={() => setIdx(idx - 1)}><ArrowLeft size={16} /> Back</button>
        {idx < total - 1
          ? <button type="button" className="btn btn-primary" onClick={() => setIdx(idx + 1)}>Next <ArrowRight size={16} /></button>
          : <button type="button" className="btn btn-primary btn-lg" onClick={submit} disabled={submitting}>
            {submitting ? <Loader2 size={18} className="spin" /> : <Send size={18} />} See my result{answered < total ? ` (${total - answered} unanswered)` : ''}
          </button>}
      </div>
    </Page>
  )
}
