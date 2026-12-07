// Admin → Courses → Preview: the course as learners will see it — the course page, every lesson and its quiz,
// and each module test — straight from the builder, so drafts and unsaved edits can be checked before publishing.
// It reuses the learner pages' styles (topic hero, roadmap, lesson card, quiz options); nothing is saved or scored.
import { useState } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, ClipboardCheck, Clock, Eye, Lock, RotateCcw, Target, Trophy, XCircle } from 'lucide-react'
import { Icon } from './ui'
import Markdown from './Markdown'

const passNeeded = (n, mark = 70) => Math.ceil((n * mark) / 100)

export default function CoursePreview({ course }) {
  const [view, setView] = useState({ kind: 'course' })     // course | lesson {m, s} | quiz {m, s} | test {m}
  const go = (v) => { setView(v); window.scrollTo({ top: 0 }) }
  const color = (mi) => [course.gradient[0], course.gradient[1]][mi % 2]

  return (
    <div className="cbp">
      <div className="cbp-note small"><Eye size={14} /> Preview — what learners see. Locks are lifted so you can open everything; answers aren’t saved.</div>
      <div className="cbp-layout">
        <aside className="cbp-nav card" aria-label="Preview pages">
          <button type="button" className={`cb-node ${view.kind === 'course' ? 'on' : ''}`} onClick={() => go({ kind: 'course' })}><Icon name={course.icon} size={15} /> Course page</button>
          {course.modules.map((m, mi) => (
            <div key={m._k || mi} className="cb-mod">
              <div className="cbp-mod-title"><span className="cb-num">{mi + 1}</span> <span className="cb-ellipsis">{m.title || 'Untitled module'}</span></div>
              {m.sections.map((s, si) => (
                <button key={s._k || si} type="button" className={`cb-node cb-node-sub ${['lesson', 'quiz'].includes(view.kind) && view.m === mi && view.s === si ? 'on' : ''}`} onClick={() => go({ kind: 'lesson', m: mi, s: si })}>
                  <BookOpen size={13} /> <span className="grow cb-ellipsis">{s.title || 'Untitled lesson'}</span>
                </button>
              ))}
              <button type="button" className={`cb-node cb-node-sub ${view.kind === 'test' && view.m === mi ? 'on' : ''}`} onClick={() => go({ kind: 'test', m: mi })}>
                <ClipboardCheck size={13} /> <span className="grow">{m.test.title || 'Module test'}</span>
              </button>
            </div>
          ))}
        </aside>
        <div className="cbp-main">
          {view.kind === 'course' && <CoursePage course={course} go={go} color={color} />}
          {view.kind === 'lesson' && <LessonPage course={course} mi={view.m} si={view.s} go={go} color={color(view.m)} />}
          {view.kind === 'quiz' && (
            <QuizPreview key={`q${view.m}-${view.s}`} title={course.modules[view.m].sections[view.s].title} kind="Quiz" color={color(view.m)}
              questions={course.modules[view.m].sections[view.s].quiz} passMark={70}
              back={() => go({ kind: 'lesson', m: view.m, s: view.s })} backLabel="Back to the lesson" />
          )}
          {view.kind === 'test' && (
            <QuizPreview key={`t${view.m}`} title={course.modules[view.m].test.title || 'Module test'} kind={`Module ${view.m + 1} test`} color={color(view.m)}
              intro={course.modules[view.m].test.intro} questions={course.modules[view.m].test.questions} passMark={course.modules[view.m].test.pass_mark}
              back={() => go({ kind: 'course' })} backLabel="Back to the course page" />
          )}
        </div>
      </div>
    </div>
  )
}

function CoursePage({ course, go, color }) {
  const lessons = course.modules.reduce((n, m) => n + m.sections.length, 0)
  const questions = course.modules.reduce((n, m) => n + m.sections.reduce((a, s) => a + s.quiz.length, 0), 0)
  return (
    <>
      <section className="topic-hero card" style={{ '--g1': course.gradient[0], '--g2': course.gradient[1] }}>
        <div className="topic-hero-bg" />
        <div className="topic-hero-content">
          <div className="topic-icon xl"><Icon name={course.icon} size={32} /></div>
          <div className="grow">
            <p className="eyebrow">Learning track · {course.level}</p>
            <h1 className="page-title">{course.title || 'Untitled course'}</h1>
            {course.tagline && <p className="cbp-tagline">{course.tagline}</p>}
            <p className="lead topic-desc open">{course.description || <span className="muted">No description yet.</span>}</p>
            <div className="hero-stats">
              <span><strong>{course.modules.length}</strong> modules</span>
              <span><strong>{lessons}</strong> sections</span>
              <span><strong>{questions}</strong> quiz questions</span>
              <span><strong>{course.modules.length}</strong> module tests</span>
            </div>
            {course.tags.filter((t) => t.trim()).length > 0 && (
              <div className="cbp-tags">{course.tags.filter((t) => t.trim()).map((t) => <span key={t} className="chip">{t.trim()}</span>)}</div>
            )}
          </div>
        </div>
      </section>

      <h2 className="section-title">Course outline</h2>
      <div className="roadmap">
        {course.modules.map((m, mi) => (
          <div key={m._k || mi} className="road-item status-available" style={{ '--mc': color(mi) }}>
            <div className="road-node">{mi === 0 ? <Icon name={m.icon || 'book'} size={24} /> : <Lock size={22} />}</div>
            <div className="road-card card">
              <div className="road-head">
                <div>
                  <div className="eyebrow">Module {mi + 1}{mi === 0 && <span className="status-pill sp-preview">Free preview</span>}</div>
                  <h3>{m.title || 'Untitled module'}</h3>
                  {m.subtitle && <p className="muted">{m.subtitle}</p>}
                </div>
                <div className="road-pct">0%</div>
              </div>
              {m.description && <p className="cbp-mod-desc">{m.description}</p>}
              {m.outcomes.filter((o) => o.trim()).length > 0 && (
                <ul className="cbp-outcomes">{m.outcomes.filter((o) => o.trim()).map((o, i) => <li key={i}><Target size={13} /> {o}</li>)}</ul>
              )}
              <div className="road-steps">
                {m.sections.map((s, si) => (
                  <button key={s._k || si} type="button" className="mini-step open cbp-step" onClick={() => go({ kind: 'lesson', m: mi, s: si })} title="Open this lesson">
                    <BookOpen size={13} /> {s.title || 'Untitled lesson'}
                  </button>
                ))}
                <button type="button" className="mini-step project open cbp-step" onClick={() => go({ kind: 'test', m: mi })}>
                  <ClipboardCheck size={13} /> Module test · {m.test.questions.length} questions
                </button>
              </div>
              <button type="button" className="road-cta link-btn" onClick={() => go({ kind: 'lesson', m: mi, s: 0 })}>Open module <ArrowRight size={16} /></button>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}

function LessonPage({ course, mi, si, go, color }) {
  const m = course.modules[mi]
  const s = m.sections[si]
  const n = s.quiz.length
  return (
    <article className="lesson card cbp-lesson">
      <div className="muted small cbp-crumbs">{course.title || 'Untitled course'} › Module {mi + 1} › Section {si + 1}</div>
      <div className="lesson-meta">
        <span className="chip" style={{ '--chip': color }}>Section {si + 1} of {m.sections.length}</span>
        <span className="muted small lesson-time"><Clock size={13} /> ~{s.minutes} min read</span>
      </div>
      <h1 className="page-title cbp-lesson-title">{s.title || 'Untitled lesson'}</h1>
      {s.summary && <p className="lead">{s.summary}</p>}
      {s.content.trim() ? <Markdown className="lesson-md">{s.content}</Markdown> : <p className="muted">This lesson has no text yet.</p>}
      <div className="quiz-cta" style={{ '--mc': color }}>
        <div className="quiz-cta-icon"><Trophy size={30} /></div>
        <div className="grow">
          <h3>Ready to prove it?</h3>
          <p className="muted">{n === 1 ? '1 question · answer it right' : `${n} questions · pass with ${passNeeded(n)} or more`} to {si + 1 < m.sections.length ? 'unlock the next section' : 'unlock the module test'}.</p>
        </div>
        <button type="button" className="btn btn-primary btn-lg" onClick={() => go({ kind: 'quiz', m: mi, s: si })} disabled={!n}>Take the quiz <ArrowRight size={18} /></button>
      </div>
      <div className="lesson-pager">
        {si > 0 ? <button type="button" className="btn btn-ghost" onClick={() => go({ kind: 'lesson', m: mi, s: si - 1 })}><ArrowLeft size={16} /> Previous</button> : <span />}
        {si + 1 < m.sections.length
          ? <button type="button" className="btn btn-ghost" onClick={() => go({ kind: 'lesson', m: mi, s: si + 1 })}>Next <ArrowRight size={16} /></button>
          : <button type="button" className="btn btn-ghost" onClick={() => go({ kind: 'test', m: mi })}>Module test <ArrowRight size={16} /></button>}
      </div>
    </article>
  )
}

/** Every question on one page; pick an answer to see right / wrong and the explanation, as the answer review shows. */
function QuizPreview({ title, kind, intro, questions, passMark, color, back, backLabel }) {
  const [picked, setPicked] = useState({})
  const answered = Object.keys(picked).length
  const right = questions.filter((q, i) => picked[i] === q.answer).length
  return (
    <div className="cbp-quiz">
      <div className="quiz-head">
        <div>
          <p className="eyebrow">{kind} · {questions.length} question{questions.length === 1 ? '' : 's'} · pass with {passNeeded(questions.length, passMark)} or more</p>
          <h1 className="page-title">{title}</h1>
        </div>
        <div className="quiz-count"><strong>{right}</strong>/{answered} right</div>
      </div>
      <p className="muted small">Learners get these one at a time in a shuffled order and see the answers after submitting. Here you can click an option to check it.</p>
      {intro?.trim() && <div className="card cbp-intro"><Markdown>{intro}</Markdown></div>}
      {questions.map((q, i) => {
        const p = picked[i]
        return (
          <div key={q._k || i} className="question card cbp-question">
            <div className="q-num" style={{ '--mc': color }}>Question {i + 1} of {questions.length}</div>
            {q.q.trim() ? <Markdown className="q-text">{q.q}</Markdown> : <p className="muted">No question text yet.</p>}
            <div className="q-options">
              {q.options.map((o, j) => {
                const state = p == null ? '' : j === q.answer ? 'right' : j === p ? 'wrong' : ''
                return (
                  <button key={j} type="button" className={`q-opt cbp-opt ${state}`} style={{ '--mc': color }} onClick={() => setPicked({ ...picked, [i]: j })} disabled={p != null}>
                    <span className="opt-letter">{String.fromCharCode(65 + j)}</span>
                    {o.trim() ? <Markdown className="inline-md">{o}</Markdown> : <span className="muted">(empty option)</span>}
                    {state === 'right' && <CheckCircle2 size={17} className="cbp-mark" />}
                    {state === 'wrong' && <XCircle size={17} className="cbp-mark" />}
                  </button>
                )
              })}
            </div>
            {p != null && q.explain?.trim() && <div className="review-explain">💡 <Markdown className="inline-md">{q.explain}</Markdown></div>}
          </div>
        )
      })}
      <div className="quiz-foot">
        <button type="button" className="btn btn-ghost" onClick={back}><ArrowLeft size={16} /> {backLabel}</button>
        <button type="button" className="btn btn-ghost" onClick={() => setPicked({})} disabled={!answered}><RotateCcw size={16} /> Try again</button>
      </div>
    </div>
  )
}
