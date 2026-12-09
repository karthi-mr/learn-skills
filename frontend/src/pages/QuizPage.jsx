import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Award, CheckCircle2, ClipboardCheck, Flag, FlaskConical, GraduationCap, ListChecks, Loader2, RotateCcw, Send, Shuffle, Table2, Timer, Trophy, XCircle } from 'lucide-react'
import { api } from '../api'
import CodeBlock from '../components/CodeBlock'
import Markdown from '../components/Markdown'
import Working from '../components/Working'
import { Crumbs, ErrorState, Loader, Page, ProgressRing, celebrate } from '../components/ui'
import { openCertificate } from '../components/CertificateModal'

export default function QuizPage({ kind = 'quiz' }) {
  const { topic, module, section } = useParams()
  const isExam = kind === 'exam'
  const isTest = kind === 'test' || isExam            // module test or topic final exam: percent pass mark
  const [params] = useSearchParams()
  const timed = isExam && params.get('timed') === '1'
  const navigate = useNavigate()
  const [quiz, setQuiz] = useState(null)
  const [error, setError] = useState(null)
  const [answers, setAnswers] = useState([])
  const [idx, setIdx] = useState(0)
  const [dir, setDir] = useState(1)
  const [result, setResult] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [flags, setFlags] = useState([])             // questions marked to come back to
  const [reviewing, setReviewing] = useState(false)  // the check-before-submit screen
  const [reviewFilter, setReviewFilter] = useState('all')
  const idxRef = useRef(0)
  useEffect(() => { idxRef.current = idx }, [idx])
  const [left, setLeft] = useState(null)              // timed exam: seconds remaining
  const endAt = useRef(null)
  const submitRef = useRef(null)

  const load = () => {
    setQuiz(null); setResult(null); setIdx(0); idxRef.current = 0; setLeft(null); endAt.current = null
    setFlags([]); setReviewing(false); setReviewFilter('all')
    const req = isExam ? api.exam(topic, timed) : isTest ? api.moduleTest(topic, module) : api.quiz(topic, module, section)
    req.then((q) => {
      setQuiz(q); setAnswers(Array(q.questions.length).fill(null))
      if (q.time_limit) { endAt.current = Date.now() + q.time_limit * 1000; setLeft(q.time_limit) }
    }).catch(setError)
  }
  useEffect(load, [topic, module, section, kind, timed]) // eslint-disable-line react-hooks/exhaustive-deps -- isExam / isTest come from `kind`

  // Timed exam: count down; when time runs out, submit whatever is answered.
  useEffect(() => {
    if (!endAt.current || result) return
    const tick = setInterval(() => {
      const s = Math.max(0, Math.round((endAt.current - Date.now()) / 1000))
      setLeft(s)
      if (s === 0) { clearInterval(tick); submitRef.current?.(true) }
    }, 1000)
    return () => clearInterval(tick)
  }, [quiz, result])

  useEffect(() => {
    if (!quiz || result) return
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('.dlg-overlay')) return
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '')) return
      if (reviewing) {
        if (e.key === 'Escape') { e.preventDefault(); setReviewing(false) }
        return
      }
      const n = parseInt(e.key, 10)
      if (n >= 1 && n <= quiz.questions[idxRef.current].options.length) choose(n - 1)
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
      if (e.key === 'f' || e.key === 'F') { e.preventDefault(); toggleFlag(idxRef.current) }
      if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        if (idxRef.current < quiz.questions.length - 1) go(1)
        else setReviewing(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (error) return <ErrorState error={error} back={`/learn/${topic}/${module}`} />
  if (!quiz) return <Loader />

  const base = isExam ? `/learn/${topic}` : `/learn/${topic}/${module}`
  const lessonLink = isTest ? base : `${base}/${section}`
  const what = isExam ? 'final exam' : isTest ? 'module test' : 'quiz'
  const passText = isTest ? `${quiz.pass_mark}%` : `${quiz.pass_mark}/10`
  const total = quiz.questions.length
  const answered = answers.filter((a) => a !== null).length

  function choose(i) {
    const at = idxRef.current
    setAnswers((a) => a.map((v, j) => (j === at ? i : v)))
  }
  function toggleFlag(i) {
    setFlags((f) => (f.includes(i) ? f.filter((x) => x !== i) : [...f, i]))
  }
  function jump(i) {
    setDir(i > idxRef.current ? 1 : -1)
    idxRef.current = i
    setIdx(i)
    setReviewing(false)
  }
  function go(d) {
    setDir(d)
    const next = Math.max(0, Math.min(total - 1, idxRef.current + d))
    idxRef.current = next
    setIdx(next)
  }

  const submit = async (auto = false) => {
    if (submitting) return
    if (auto) endAt.current = null
    setSubmitting(true)
    try {
      const r = isExam ? await api.submitExam(topic, answers, quiz.attempt)
        : isTest ? await api.submitModuleTest(topic, module, answers, quiz.attempt)
        : await api.submitQuiz(topic, module, section, answers, quiz.attempt)
      setResult(r)
      window.dispatchEvent(new Event('skillforge:progress'))
      window.scrollTo(0, 0)
      if (r.passed) celebrate(r.score === r.total || r.project_newly_unlocked || r.module_newly_completed || r.certificate_new)
    } catch (e) {
      setError(e)
    } finally {
      setSubmitting(false)
    }
  }

  submitRef.current = submit
  const clock = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`

  if (result) {
    const pct = Math.round((result.score / result.total) * 100)
    return (
      <Page>
        <Crumbs items={[{ label: isExam ? quiz.module.title : 'Module', to: base }, { label: quiz.section.title, to: lessonLink }, { label: 'Results' }]} />
        <motion.section className={`result-hero card ${result.passed ? 'pass' : 'fail'}`} initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
          <ProgressRing percent={pct} size={160} stroke={14} color={result.passed ? 'var(--ok)' : 'var(--bad)'} label={`${result.score}/${result.total}`} sub="score" />
          <div className="grow">
            <h1 className="page-title">{result.score === result.total ? 'Perfect score! 🏆' : result.passed ? 'You passed! 🎉' : 'So close — try again 💪'}</h1>
            <p className="lead">
              {result.passed
                ? isExam ? (result.certificate ? 'You passed the final exam — your certificate is ready!' : 'You passed the final exam! Finish your deferred projects to receive the certificate.')
                  : isTest ? (result.topic_completed ? 'You completed the whole track. Incredible work!' : result.module_completed ? 'Module complete — the next module is unlocked!' : 'Nice work.')
                  : result.next_section ? 'The next section is now unlocked.' : result.project_unlocked ? (result.final === 'test' ? 'All quizzes in this module are passed — the module test is unlocked!' : 'All quizzes in this module are passed — the project is unlocked!') : 'Nice work.'
                : isTest ? `You need ${result.pass_mark}% (${Math.ceil(result.pass_mark * result.total / 100)}/${result.total}) to pass. Review the explanations below, then retake the ${isExam ? "exam" : "test"}.`
                  : `You need ${result.pass_mark}/10 to pass. Review the explanations below, then retake the quiz.`}
            </p>
            {result.to_revisit > 0 && (
              <p className="muted small revisit-note">
                {result.to_revisit === 1 ? 'The question you missed comes' : `The ${result.to_revisit} questions you missed come`} back in your
                Daily review on the dashboard over the next days, until they stick.
              </p>
            )}
            <div className="row gap-sm wrap">
              {result.passed && result.next_section && (
                <Link className="btn btn-primary btn-lg" to={`${base}/${result.next_section}`}>Next section <ArrowRight size={18} /></Link>
              )}
              {!isTest && result.passed && !result.next_section && result.project_unlocked && (result.final === 'test' ? (
                <Link className="btn btn-primary btn-lg" to={`${base}/test`}><ClipboardCheck size={18} /> Take the module test</Link>
              ) : (
                <Link className="btn btn-primary btn-lg" to={`${base}/project`}><FlaskConical size={18} /> Go to the project</Link>
              ))}
              {isExam && result.certificate && (
                <button type="button" className="btn btn-primary btn-lg" onClick={() => openCertificate({ code: result.certificate.code })}><Award size={18} /> View your certificate</button>
              )}
              {!isExam && isTest && result.passed && result.next_module && (
                <Link className="btn btn-primary btn-lg" to={`/learn/${topic}/${result.next_module}`}>Next module <ArrowRight size={18} /></Link>
              )}
              {!isExam && isTest && result.passed && result.topic_completed && (
                <Link className="btn btn-primary btn-lg" to={`/learn/${topic}`}><Trophy size={18} /> Back to the track</Link>
              )}
              <button className="btn btn-ghost btn-lg" onClick={load} title="A retake gets a freshly shuffled set of questions"><RotateCcw size={18} /> Retake (new questions)</button>
              <Link className="btn btn-ghost btn-lg" to={lessonLink}>{isExam ? 'Back to the track' : isTest ? 'Back to the module' : 'Review lesson'}</Link>
            </div>
            {result.time_limit && (
              <div className={`timed-note ${result.late ? 'late' : ''}`}>
                <Timer size={15} /> {result.late
                  ? `Submitted after the ${clock(result.time_limit)} limit (${clock(result.seconds)}), so it counts as an untimed attempt.`
                  : `Timed exam: finished in ${clock(result.seconds)} of ${clock(result.time_limit)}.${result.passed ? ' Your certificate shows it was passed in timed mode.' : ''}`}
              </div>
            )}
            <div className="muted small mt">Best score so far: {result.best_score}/{result.total} · Total XP: {result.xp.toLocaleString()}</div>
          </div>
        </motion.section>

        <div className="review-bar">
          <h2 className="section-title">Answer review</h2>
          <span className="review-count ok"><CheckCircle2 size={15} /> {result.review.filter((r) => r.correct).length} correct</span>
          <span className="review-count bad"><XCircle size={15} /> {result.review.filter((r) => !r.correct && r.chosen !== null).length} wrong</span>
          {result.review.some((r) => r.chosen === null) && <span className="review-count muted">{result.review.filter((r) => r.chosen === null).length} skipped</span>}
          <span className="grow" />
          <div className="seg" role="group" aria-label="Show">
            <button type="button" className={reviewFilter === 'all' ? 'on' : ''} aria-pressed={reviewFilter === 'all'} onClick={() => setReviewFilter('all')}>All</button>
            <button type="button" className={reviewFilter === 'wrong' ? 'on' : ''} aria-pressed={reviewFilter === 'wrong'} onClick={() => setReviewFilter('wrong')} disabled={result.review.every((r) => r.correct)}>Only mistakes</button>
          </div>
        </div>
        <div className="review-list">
          {result.review.map((r, i) => (reviewFilter === 'wrong' && r.correct) ? null : (
            <motion.div key={i} className={`review card ${r.correct ? 'ok' : 'bad'}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.03 }}>
              <div className="review-head">
                {r.correct ? <CheckCircle2 size={20} /> : <XCircle size={20} />}
                <span className="muted small">Question {i + 1}</span>
                {r.source && <span className="q-source">{r.source}</span>}
              </div>
              {r.context && result.contexts?.[r.context] && <ScenarioData md={result.contexts[r.context]} />}
              <Markdown className="review-q">{r.q}</Markdown>
              {r.code && <CodeBlock code={r.code} lang={r.code_lang || 'python'} compact />}
              <div className="review-opts">
                {r.options.map((o, j) => (
                  <div key={j} className={`review-opt ${j === r.answer ? 'right' : j === r.chosen ? 'wrong' : ''}`}>
                    <span className="opt-letter">{String.fromCharCode(65 + j)}</span><Markdown className="inline-md">{o}</Markdown>
                    {j === r.answer && <span className="tagline">correct</span>}
                    {j === r.chosen && j !== r.answer && <span className="tagline">your answer</span>}
                  </div>
                ))}
                {r.chosen === null && <div className="muted small">You skipped this one.</div>}
              </div>
              {r.explain && <div className="review-explain">💡 <Markdown className="inline-md">{r.explain}</Markdown></div>}
              <Working md={r.working} emphasise={!r.correct} />
            </motion.div>
          ))}
        </div>
      </Page>
    )
  }

  const q = quiz.questions[idx]
  return (
    <Page className="quiz-page">
      <Crumbs items={[{ label: quiz.module.title, to: base }, ...(isTest ? [] : [{ label: quiz.section.title, to: lessonLink }]), { label: isExam ? 'Final exam' : isTest ? 'Module test' : 'Quiz' }]} />
      <div className="quiz-head">
        <div>
          <p className="eyebrow">{isExam ? <><GraduationCap size={14} /> Final exam · {total} questions · pass with {passText}</> : isTest ? `Module test · ${total} questions · pass with ${passText}` : `Section quiz · pass with ${passText}`}</p>
          <h1 className="page-title">{quiz.section.title}</h1>
        </div>
        <div className="row gap-sm">
          {left != null && <div className={`exam-timer ${left <= 300 ? 'low' : ''}`} role="timer" aria-live={left <= 60 ? 'assertive' : 'off'}><Timer size={16} /> {clock(left)}</div>}
          <div className="quiz-count"><strong>{answered}</strong>/{total} answered</div>
        </div>
      </div>
      <div className="quiz-dots">
        {quiz.questions.map((_, i) => (
          <button key={i} type="button" className={`qdot ${i === idx && !reviewing ? 'cur' : ''} ${answers[i] !== null ? 'ans' : ''} ${flags.includes(i) ? 'flag' : ''}`}
            onClick={() => jump(i)} style={{ '--mc': quiz.module.color }}
            aria-label={`Question ${i + 1}${answers[i] !== null ? ', answered' : ', not answered'}${flags.includes(i) ? ', flagged' : ''}`}
            aria-current={i === idx && !reviewing ? 'step' : undefined}>{i + 1}</button>
        ))}
        <button type="button" className={`qdot qdot-review ${reviewing ? 'cur' : ''}`} onClick={() => setReviewing(true)} title="Review all answers before submitting"><ListChecks size={14} /></button>
      </div>

      {isTest && quiz.intro && !reviewing && (
        <details className="test-intro card" open={idx === 0}>
          <summary>{isExam ? <><GraduationCap size={16} /> About the final exam</> : <><Table2 size={16} /> Scenario &amp; data used by the questions</>}</summary>
          <Markdown>{quiz.intro}</Markdown>
        </details>
      )}

      {reviewing ? (
        <section className="card quiz-review" aria-labelledby="quiz-review-title">
          <h2 id="quiz-review-title">Check your answers before submitting</h2>
          <p className="muted">
            {answered} of {total} answered{total - answered > 0 ? ` · ${total - answered} unanswered` : ''}{flags.length ? ` · ${flags.length} flagged` : ''}.
            Click a question to go back to it.
          </p>
          <div className="quiz-review-grid">
            {quiz.questions.map((qq, i) => (
              <button key={i} type="button" className={`qr-item ${answers[i] === null ? 'empty' : 'done'} ${flags.includes(i) ? 'flag' : ''}`} onClick={() => jump(i)}>
                <span className="qr-num">{i + 1}</span>
                <span className="qr-state">{answers[i] === null ? 'Not answered' : `Answer ${String.fromCharCode(65 + answers[i])}`}</span>
                {flags.includes(i) && <Flag size={13} className="qr-flag" aria-label="flagged" />}
              </button>
            ))}
          </div>
          <div className="quiz-foot">
            <button type="button" className="btn btn-ghost" onClick={() => setReviewing(false)}><ArrowLeft size={16} /> Back to the questions</button>
            <button type="button" className="btn btn-primary btn-lg" onClick={() => submit()} disabled={submitting} autoFocus>
              {submitting ? <Loader2 size={18} className="spin" /> : <Send size={18} />} Submit {isExam ? 'exam' : isTest ? 'test' : 'quiz'}{answered < total ? ` (${total - answered} unanswered)` : ''}
            </button>
          </div>
        </section>
      ) : (
      <>
      <div className="quiz-stage">
        <AnimatePresence mode="wait" custom={dir}>
          <motion.div key={idx} className="question card" custom={dir}
            initial={{ opacity: 0, x: 40 * dir }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -40 * dir }} transition={{ duration: 0.22 }}>
            <div className="q-num" style={{ '--mc': quiz.module.color }}>Question {idx + 1} of {total}{q.source && <span className="q-source">{q.source}</span>}</div>
            {q.context && quiz.contexts?.[q.context] && <ScenarioData md={quiz.contexts[q.context]} key={q.context} />}
            <Markdown className="q-text">{q.q}</Markdown>
            {q.code && <CodeBlock code={q.code} lang={q.code_lang || 'python'} compact />}
            <div className="q-options">
              {q.options.map((o, i) => (
                <button key={i} className={`q-opt ${answers[idx] === i ? 'sel' : ''}`} onClick={() => choose(i)} style={{ '--mc': quiz.module.color }}>
                  <span className="opt-letter">{String.fromCharCode(65 + i)}</span>
                  <Markdown className="inline-md">{o}</Markdown>
                  <kbd>{i + 1}</kbd>
                </button>
              ))}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="quiz-foot">
        <button type="button" className="btn btn-ghost" disabled={idx === 0} onClick={() => go(-1)}><ArrowLeft size={16} /> Back</button>
        <button type="button" className={`btn btn-ghost flag-btn ${flags.includes(idx) ? 'on' : ''}`} onClick={() => toggleFlag(idx)} aria-pressed={flags.includes(idx)} title="Flag this question to come back to it (F)">
          <Flag size={15} /> {flags.includes(idx) ? 'Flagged' : 'Flag'}
        </button>
        {idx < total - 1 ? (
          answers[idx] === null
            // not answered yet: a quiet "Skip" — answering is the main thing to do here
            ? <button type="button" className="btn btn-ghost" onClick={() => go(1)} title="Skip for now — you can come back to it">Skip <ArrowRight size={16} /></button>
            : <button type="button" className="btn btn-primary" onClick={() => go(1)}>Next <ArrowRight size={16} /></button>
        ) : (
          <button type="button" className="btn btn-primary btn-lg" onClick={() => setReviewing(true)}>
            <ListChecks size={18} /> Review &amp; submit
          </button>
        )}
      </div>
      </>
      )}
      <p className="muted small center quiz-keys"><kbd>1</kbd>–<kbd>4</kbd> answer · <kbd>Enter</kbd> next · <kbd>F</kbd> flag · <kbd>←</kbd> <kbd>→</kbd> move · <span className="nowrap"><Shuffle size={12} /> Every attempt gets a fresh {what === 'quiz' ? 'order' : 'mix of questions'}.</span></p>
      <button className="link-btn center-block" onClick={() => navigate(lessonLink)}>← Back to the {isExam ? 'track' : isTest ? 'module' : 'lesson'}</button>
    </Page>
  )
}

// Exam questions taken from a module test refer to that module's dataset / scenario.
function ScenarioData({ md }) {
  return (
    <details className="test-intro card q-context">
      <summary><Table2 size={16} /> This question uses the module's scenario &amp; data — show it</summary>
      <Markdown>{md}</Markdown>
    </details>
  )
}
