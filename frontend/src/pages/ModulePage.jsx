import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, BookOpen, GraduationCap, CheckCircle2, ClipboardCheck, Clock, Eye, FlaskConical, Lock, RotateCcw, Target, Trophy } from 'lucide-react'
import { useEnroll } from '../components/useEnroll'
import { api } from '../api'
import { Crumbs, ErrorState, Icon, Loader, Page, ProgressRing } from '../components/ui'

export default function ModulePage() {
  const { topic, module } = useParams()
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => { setData(null); api.module(topic, module).then(setData).catch(setError) }, [topic, module])

  if (error) return <ErrorState error={error} back={`/learn/${topic}`} />
  if (!data) return <Loader />

  const totalMin = data.sections.reduce((a, s) => a + s.minutes, 0)
  const p = data.project
  const next = data.view_mode ? null : data.sections.find((s) => s.unlocked && !s.passed)      // the one lesson to do now

  return (
    <Page>
      <Crumbs items={[{ label: 'Dashboard', to: '/' }, { label: data.topic.title, to: `/learn/${topic}` }, { label: `Module ${data.index}` }]} />
      <section className="module-hero card" style={{ '--mc': data.color }}>
        <div className="module-hero-glow" />
        <div className="module-icon"><Icon name={data.icon} size={34} /></div>
        <div className="grow">
          <p className="eyebrow">Module {data.index} of {data.modules_total}</p>
          <h1 className="page-title">{data.title}</h1>
          <p className="lead">{data.description}</p>
          <div className="hero-stats">
            <span><BookOpen size={15} /> {data.sections.length} sections</span>
            <span><Clock size={15} /> ~{totalMin} min</span>
            <span><Target size={15} /> {data.quizzes_passed}/{data.sections.length} quizzes passed</span>
          </div>
        </div>
        <ProgressRing percent={data.percent} size={120} stroke={10} color={data.color} sub="module" />
      </section>

      {!data.enrolled && <EnrollBanner topic={topic} title={data.topic.title} onEnrolled={() => api.module(topic, module).then(setData)} />}

      {data.view_mode && (
        <div className="preview-banner card view-mode-banner" role="note">
          <div className="empty-icon"><Eye size={22} /></div>
          <div className="grow">
            <h2>View mode — read every lesson</h2>
            <p className="muted">All lessons in this topic are open to read. Quizzes, the module {data.test ? 'test' : 'project'} and the final exam are paused until you turn view mode off on the <Link to={`/learn/${topic}`}>topic page</Link>. Your progress is kept.</p>
          </div>
        </div>
      )}

      {data.locked && !data.view_mode && (
        <div className="preview-banner card" role="note">
          <div className="empty-icon locked"><Eye size={22} /></div>
          <div className="grow">
            <h2>Preview — this module is locked</h2>
            <p className="muted">
              Look around: the outline, outcomes and project brief are all here. Lessons and quizzes open once you
              complete {data.previous ? <>Module {data.previous.index}: <strong>{data.previous.title}</strong> ({data.previous.percent}% done)</> : 'the previous module'}.
            </p>
          </div>
          {data.previous && <Link className="btn btn-primary" to={`/learn/${topic}/${data.previous.slug}`}><ArrowLeft size={16} /> Go to Module {data.previous.index}</Link>}
        </div>
      )}

      {data.completed && (
        <div className="complete-banner card"><Trophy size={22} /> Module complete! You can move on to the next module whenever you're ready.</div>
      )}

      <div className="module-grid">
        <section>
          <h2 className="section-title">Sections</h2>
          <div className="section-list">
            {data.sections.map((s, i) => (
              <motion.div key={s.slug} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}
                className={`section-item card ${s.passed ? 'passed' : s.unlocked ? 'open' : 'locked'} ${s === next ? 'next' : ''}`}>
                <div className="section-num">{s.passed ? <CheckCircle2 size={22} /> : s.unlocked ? i + 1 : <Lock size={18} />}</div>
                <div className="grow">
                  <h3>{s.title}{s === next && <span className="next-badge">Up next</span>}</h3>
                  <p className="muted small">{s.summary}</p>
                  <div className="section-meta">
                    <span><Clock size={13} /> {s.minutes} min</span>
                    <span>🧠 {s.questions} questions</span>
                    {s.problems_total > 0 && <span className={s.problems_solved === s.problems_total ? 'ok-text' : ''}>🎯 {s.problems_solved}/{s.problems_total} problems</span>}
                    {s.best_score != null && <span className={`score-pill ${s.passed ? 'ok' : 'bad'}`}>Best {s.best_score}/{s.questions}</span>}
                    {s.attempts > 0 && <span className="muted">{s.attempts} attempt{s.attempts > 1 ? 's' : ''}</span>}
                  </div>
                </div>
                {data.view_mode ? (
                  <div className="section-actions">
                    <Link className="btn btn-ghost btn-sm" to={`/learn/${topic}/${module}/${s.slug}`}><Eye size={14} /> Read</Link>
                    <span className="muted small lock-note">Quiz paused</span>
                  </div>
                ) : s.unlocked ? (
                  <div className="section-actions">
                    {/* one bright button per page: start the next lesson, or its quiz once you've tried it */}
                    <Link className={`btn btn-sm ${s === next && !s.attempts ? 'btn-primary' : 'btn-ghost'}`} to={`/learn/${topic}/${module}/${s.slug}`}><BookOpen size={14} /> {s.passed ? 'Review' : 'Learn'}</Link>
                    <Link className={`btn btn-sm ${s === next && s.attempts ? 'btn-primary' : 'btn-ghost'}`} to={`/learn/${topic}/${module}/${s.slug}/quiz`}>
                      {s.passed ? <><RotateCcw size={14} /> Retake</> : <>Quiz <ArrowRight size={14} /></>}
                    </Link>
                  </div>
                ) : <span className="muted small lock-note">{data.locked ? 'Locked' : 'Pass the previous quiz'}</span>}
              </motion.div>
            ))}
          </div>
        </section>

        <aside>
          {data.test ? (
            <>
              <h2 className="section-title">Module test</h2>
              <div className={`project-card card ${data.test.unlocked ? '' : 'locked'}`} style={{ '--mc': data.color }}>
                <div className="project-badge"><ClipboardCheck size={18} /> Knowledge test</div>
                <h3>{data.test.title}</h3>
                <p className="muted">{data.test.summary}</p>
                <div className="muted small">{data.test.questions} scenario questions · pass with {data.test.pass_mark}%</div>
                {data.test.best_score != null && (
                  <div className="project-score">
                    <ProgressRing percent={Math.round(100 * data.test.best_score / data.test.questions)} size={72} stroke={7} color={data.test.passed ? 'var(--ok)' : 'var(--bad)'} label={`${data.test.best_score}/${data.test.questions}`} sub="best" />
                    <div>
                      <strong>{data.test.passed ? 'Passed ✅' : 'Not passed yet'}</strong>
                      <div className="muted small">{data.test.attempts} attempt{data.test.attempts !== 1 ? 's' : ''}</div>
                    </div>
                  </div>
                )}
                {data.view_mode ? (
                  <div className="road-locked"><Eye size={14} /> Paused in view mode</div>
                ) : data.test.unlocked ? (
                  <Link className="btn btn-primary" to={`/learn/${topic}/${module}/test`}>
                    {data.test.passed ? 'Retake the test' : data.test.attempts ? 'Try the test again' : 'Take the module test'} <ArrowRight size={16} />
                  </Link>
                ) : (
                  <div className="road-locked"><Lock size={14} /> {data.locked ? `Unlocks after Module ${data.index - 1}, then all ${data.sections.length} section quizzes` : `Pass all ${data.sections.length} section quizzes to unlock`}</div>
                )}
              </div>
            </>
          ) : (<>
          <h2 className="section-title">Module project</h2>
          <div className={`project-card card ${p.unlocked ? '' : 'locked'}`} style={{ '--mc': data.color }}>
            <div className="project-badge"><FlaskConical size={18} /> Capstone</div>
            <h3>{p.title}</h3>
            <p className="muted">{p.summary}</p>
            {p.best_score != null && (
              <div className="project-score">
                <ProgressRing percent={p.best_score} size={72} stroke={7} color={p.passed ? 'var(--ok)' : 'var(--bad)'} label={p.best_score} sub="best" />
                <div>
                  <strong>{p.passed ? 'Passed ✅' : 'Not passed yet'}</strong>
                  <div className="muted small">Pass mark {p.pass_mark}/100 · {p.attempts} submission{p.attempts !== 1 ? 's' : ''}</div>
                </div>
              </div>
            )}
            {p.skipped && <div className="skip-box deferred small">You chose to do this project later — the next module is unlocked. Come back any time.</div>}
            {data.view_mode ? (
              <>
                <div className="road-locked"><Eye size={14} /> Submissions paused in view mode</div>
                <Link className="btn btn-ghost btn-sm" to={`/learn/${topic}/${module}/project`}><Eye size={14} /> Read the brief &amp; rubric</Link>
              </>
            ) : p.unlocked ? (
              <Link className="btn btn-primary" to={`/learn/${topic}/${module}/project`}>
                {p.skipped ? 'Do the project now' : p.best_score != null ? 'Open project' : 'Start the project'} <ArrowRight size={16} />
              </Link>
            ) : (
              <>
                <div className="road-locked"><Lock size={14} /> {data.locked ? `Unlocks after Module ${data.index - 1}, then all ${data.sections.length} section quizzes` : `Pass all ${data.sections.length} section quizzes to unlock`}</div>
                <Link className="btn btn-ghost btn-sm" to={`/learn/${topic}/${module}/project`}><Eye size={14} /> Read the brief &amp; rubric</Link>
              </>
            )}
          </div>
          </>)}

          <h2 className="section-title">You will learn to</h2>
          <ul className="outcomes card">
            {data.outcomes.map((o) => <li key={o}><CheckCircle2 size={16} /> {o}</li>)}
          </ul>
        </aside>
      </div>
    </Page>
  )
}

/** Not enrolled yet: the outline is open, the lessons aren't — enroll right here. */
function EnrollBanner({ topic, title, onEnrolled }) {
  const { enroll, busy, error: err, dialog } = useEnroll(topic, onEnrolled)
  return (
    <div className="preview-banner card enroll-banner" role="note">
      <div className="empty-icon"><GraduationCap size={22} /></div>
      <div className="grow">
        <h2>Enroll in {title} to start this module</h2>
        <p className="muted">You can read the outline, outcomes and project brief now. Lessons, quizzes and projects open once you enroll, and you can leave any time.</p>
        {err && <div className="form-error">{err}</div>}
      </div>
      <button type="button" className="btn btn-primary" onClick={enroll} disabled={busy}><GraduationCap size={16} /> Enroll</button>
      {dialog}
    </div>
  )
}
