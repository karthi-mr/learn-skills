import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { motion } from 'framer-motion'
import { ArrowRight, Award, BadgeCheck, BadgePercent, CalendarDays, CheckCircle2, Circle, ClipboardCheck, Clock, Compass, Eye, FlaskConical, Database, GraduationCap, Lock, PlayCircle, Timer, Trophy } from 'lucide-react'
import { api } from '../api'
import { Bar, Crumbs, ErrorState, Icon, Loader, Page, ProgressRing } from '../components/ui'
import LessonLinks from '../components/LessonLinks'
import TimeToFinish from '../components/TimeToFinish'
import { fmtDuration } from '../lib/studyTime'
import { confirmDialog } from '../components/Dialog'
import { openCertificate } from '../components/CertificateModal'
import { useEnroll } from '../components/useEnroll'
import { clearCourseWork, hasProgress } from '../lib/courseReset'
import UnlockDialog, { bestOffer, rupees, useOffers, xpText } from '../components/UnlockDialog'

const STATUS_LABEL = { completed: 'Completed', in_progress: 'In progress', available: 'Ready to start', locked: 'Locked', deferred: 'Project deferred', placed: 'Skipped (placement test)' }

export default function TopicPage() {
  const { topic } = useParams()
  const [data, setData] = useState(null)
  const [moreDesc, setMoreDesc] = useState(false)
  const [error, setError] = useState(null)
  const [enrolling, setEnrolling] = useState(false)
  const [enrollError, setEnrollError] = useState('')
  const [unlockOpen, setUnlockOpen] = useState(false)
  const [resetDone, setResetDone] = useState(false)
  const offers = useOffers()

  const reload = () => api.topic(topic).then(setData).catch(setError)
  useEffect(() => { setResetDone(false); reload() }, [topic]) // eslint-disable-line react-hooks/exhaustive-deps

  const joining = useEnroll(topic, reload)
  const leave = async () => {
    if (!(await confirmDialog({ title: `Leave ${data.title}?`, message: 'Your progress, notes and certificate are kept — enroll again any time to carry on where you left off.', confirmLabel: 'Leave course', danger: true }))) return
    setEnrolling(true); setEnrollError('')
    try {
      const r = await api.leaveCourse(topic)
      setData((d) => ({ ...d, enrolled: r.enrolled, enrolled_at: r.enrolled_at ?? null }))
      reload()
      window.dispatchEvent(new Event('skillforge:progress'))
    } catch (e) { setEnrollError(e.message) } finally { setEnrolling(false) }
  }

  const startOver = async () => {
    if (!(await confirmDialog({
      title: `Start ${data.title} over?`,
      message: `This clears your quiz, test and exam results, projects, saved code, flashcards and study plan in this course${data.xp > 0 ? `, and the ${data.xp.toLocaleString('en-IN')} XP they earned` : ''}. Your level and badges can drop. It can't be undone. You keep your ${data.exam?.certificate ? 'certificate, ' : ''}notes, bookmarks, streak and access to the course.`,
      confirmLabel: 'Start over', danger: true,
    }))) return
    setEnrolling(true); setEnrollError(''); setResetDone(false)
    try {
      await api.resetCourse(topic)
      clearCourseWork(topic)
      await reload()
      setResetDone(true)
      window.dispatchEvent(new Event('skillforge:progress'))
    } catch (e) { setEnrollError(e.message) } finally { setEnrolling(false) }
  }

  if (error) return <ErrorState error={error} back="/" />
  if (!data) return <Loader />

  const current = data.modules.find((m) => m.unlocked && !m.completed && !m.project?.skipped)
  const deferred = data.modules.filter((m) => m.project?.skipped)
  const access = data.access || { unlocked: true, free: true }
  const locked = !access.unlocked && !access.free
  const openUnlock = () => setUnlockOpen(true)

  return (
    <Page>
      <Crumbs items={[{ label: 'Dashboard', to: '/' }, { label: data.title }]} />
      <section className="topic-hero card" style={{ '--g1': data.gradient[0], '--g2': data.gradient[1] }}>
        <div className="topic-hero-bg" />
        <div className="topic-hero-content">
          <div className="topic-icon xl"><Icon name={data.icon} size={32} /></div>
          <div className="grow">
            <p className="eyebrow">Learning track · {data.level}</p>
            <h1 className="page-title">{data.title}</h1>
            <p className={`lead topic-desc ${moreDesc ? 'open' : ''}`}>{data.description}</p>
            {data.description.length > 180 && (
              <button type="button" className="link-btn small topic-desc-more" onClick={() => setMoreDesc((v) => !v)} aria-expanded={moreDesc}>{moreDesc ? 'Less' : 'More about this track'}</button>
            )}
            <div className="hero-stats">
              <span><strong>{data.modules_total}</strong> modules</span>
              <span><strong>{data.sections_total}</strong> sections</span>
              <span><strong>{data.modules.reduce((n, m) => n + m.sections.reduce((a, s) => a + (s.questions || 0), 0), 0)}</strong> quiz questions</span>
              {data.projects_total > 0 && <span><strong>{data.projects_total}</strong> graded projects</span>}
              {data.tests_total > 0 && <span><strong>{data.tests_total}</strong> module tests</span>}
              {data.problems_total > 0 && <span><strong>{data.problems_solved}/{data.problems_total}</strong> LeetCode problems solved</span>}
            </div>
            <div className="topic-actions">
              {!data.enrolled && (
                <button type="button" className="btn btn-primary btn-lg" onClick={joining.enroll} disabled={joining.busy}>
                  <GraduationCap size={18} /> Enroll in this course{locked && <> · {rupees(access.price_paise)}</>}
                </button>
              )}
              {data.enrolled && current && !current.paywalled && (
                <Link className="btn btn-primary btn-lg" to={`/learn/${topic}/${current.slug}`}>
                  <PlayCircle size={18} /> {current.status === 'available' ? 'Start' : 'Continue'} module {current.index}: {current.title}
                </Link>
              )}
              {locked && data.enrolled && (
                <button type="button" className={`btn ${current?.paywalled ? 'btn-primary' : 'btn-ghost'} btn-lg unlock-cta`} onClick={openUnlock}>
                  <Lock size={17} /> Unlock full course · {rupees(access.price_paise)}
                </button>
              )}
              {data.enrolled && !data.completed && (
                <Link className="btn btn-ghost" to={`/planner?topic=${topic}`}><CalendarDays size={16} /> Plan this topic</Link>
              )}
              {data.playground && (
                <Link className="btn btn-ghost" to={data.playground.path}><Database size={16} /> {data.playground.label}</Link>
              )}
              {data.enrolled && <ViewModeSwitch topic={topic} on={data.view_mode} onChange={(v) => setData((d) => ({ ...d, view_mode: v }))} />}
            </div>
            {data.enrolled ? (
              <p className="enrolled-line small">
                <CheckCircle2 size={14} /> Enrolled{data.enrolled_at && <> since {new Date(data.enrolled_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</>}
                {' · '}<button type="button" className="link-btn small" onClick={leave} disabled={enrolling}>Leave course</button>
                {hasProgress(data) && <>{' · '}<button type="button" className="link-btn small" onClick={startOver} disabled={enrolling}>Start over</button></>}
              </p>
            ) : (
              <p className="muted small enroll-note">{locked ? 'One payment for the whole course. You can try module 1 free first.' : 'Free · enroll to open the lessons, quizzes, projects and final exam.'} The outline below is open to everyone.</p>
            )}
            {locked ? (
              <p className="access-line small">
                <Lock size={13} /> Module 1 free · unlock all {data.modules_total} modules, the final exam and certificate for <strong>{rupees(access.price_paise)}</strong>
                {access.xp_cost > 0 && <> or <strong>{xpText(access.xp_cost)}</strong></>} · one-time, yours for good
              </p>
            ) : null}
            {locked && (() => {
              const offer = bestOffer(offers, topic, access.price_paise)
              return offer && (
                <p className="access-line offer small">
                  <BadgePercent size={14} /> Offer: use <strong className="mono">{offer.code}</strong> for {offer.short} — <s>{rupees(access.price_paise)}</s> <strong>{rupees(offer.final)}</strong>
                  {offer.valid_until && <span className="muted"> · until {new Date(offer.valid_until).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>}
                </p>
              )
            })()}
            {locked ? null : !access.free ? (
              <p className="access-line owned small"><BadgeCheck size={14} /> Full course unlocked</p>
            ) : null}
            {resetDone && <p className="small" role="status">Your progress is cleared. You're back at module 1.</p>}
            {(enrollError || joining.error) && <div className="form-error">{enrollError || joining.error}</div>}
            {deferred.length > 0 && (
              <div className="deferred-note">
                <Clock size={16} /> {deferred.length} project{deferred.length > 1 ? 's' : ''} saved for later:{' '}
                {deferred.map((m, i) => <span key={m.slug}>{i > 0 && ', '}<Link to={`/learn/${topic}/${m.slug}/project`}>Module {m.index}</Link></span>)}
              </div>
            )}
            {data.completed && <div className="trophy-banner"><Trophy size={20} /> You've mastered {data.title}! 🎉</div>}
          </div>
          <ProgressRing percent={data.percent} size={108} stroke={10} color={data.gradient[0]} sub="complete" />
        </div>
      </section>

      <TimeToFinish time={data.time} enrolled={data.enrolled} color={data.gradient[0]} />

      {data.placement?.available && (
        <section className="card placement-cta" aria-label="Placement test">
          <Compass size={22} className="placement-cta-icon" />
          <div className="grow">
            <strong>Already know some of this?</strong>
            <p className="muted small">Take the placement test — 3 questions per module — and skip the modules you already know.</p>
          </div>
          <Link className="btn btn-ghost" to={`/learn/${topic}/placement`}>Take the placement test <ArrowRight size={15} /></Link>
        </section>
      )}
      {data.placement?.taken && data.placement.placed > 0 && (
        <p className="placement-done small"><Compass size={14} /> The placement test skipped {data.placement.placed} module{data.placement.placed === 1 ? '' : 's'} — marked <em>Skipped</em> below.</p>
      )}

      <CertificateCard topic={topic} title={data.title} gradient={data.gradient} modules={data.modules_total} exam={data.exam} />

      <h2 className="section-title">{data.enrolled ? 'Your roadmap' : 'Course outline'}</h2>
      <div className="roadmap">
        {data.modules.map((m, i) => (
          <motion.div
            key={m.slug}
            className={`road-item status-${m.status}`}
            style={{ '--mc': m.color }}
            initial={{ opacity: 0, x: -16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: i * 0.07 }}
          >
            <div className="road-node">
              {m.completed ? <CheckCircle2 size={26} /> : m.project?.skipped ? <Clock size={24} /> : m.unlocked ? <Icon name={m.icon} size={24} /> : <Lock size={22} />}
            </div>
            <div className="road-card card">
              <div className="road-head">
                <div>
                  <div className="eyebrow">Module {m.index} · <span className={`status-pill sp-${m.status}`}>{STATUS_LABEL[m.status]}</span>
                    {locked && m.index === 1 && <span className="status-pill sp-preview">Free preview</span>}</div>
                  <h3>{m.title}</h3>
                  <p className="muted">{m.subtitle}</p>
                </div>
                <div className="road-side">
                  <div className="road-pct">{m.percent}%</div>
                  {(() => {
                    const t = data.time?.modules?.find((x) => x.slug === m.slug)
                    if (!t) return null
                    return (
                      <div className="road-time small" title={`About ${fmtDuration(t.total_minutes)} for the whole module`}>
                        <Clock size={12} /> {t.remaining_minutes === 0 ? `${fmtDuration(t.total_minutes)} · done`
                          : t.remaining_minutes < t.total_minutes ? `${fmtDuration(t.remaining_minutes)} left` : `~${fmtDuration(t.total_minutes)}`}
                      </div>
                    )
                  })()}
                </div>
              </div>
              <Bar percent={m.percent} color={m.color} />
              <div className="road-steps">
                {m.sections.map((s) => (
                  <span key={s.slug} className={`mini-step ${s.passed ? 'done' : s.unlocked ? 'open' : ''}`} title={s.title}>
                    {s.passed ? <CheckCircle2 size={13} /> : s.unlocked ? <Circle size={13} /> : <Lock size={12} />} {s.title}
                  </span>
                ))}
                {m.test ? (
                  <span className={`mini-step project ${m.test.passed ? 'done' : m.test.unlocked ? 'open' : ''}`}>
                    <ClipboardCheck size={13} /> Module test{m.test.best_score != null ? ` · ${m.test.best_score}/${m.test.questions}` : ''}
                  </span>
                ) : (
                  <span className={`mini-step project ${m.project.passed ? 'done' : m.project.skipped ? 'later' : m.project.unlocked ? 'open' : ''}`}>
                    <FlaskConical size={13} /> Project{m.project.best_score != null ? ` · ${m.project.best_score}/100` : ''}{m.project.skipped ? ' · do later' : ''}
                  </span>
                )}
              </div>
              {m.paywalled ? (
                <div className="road-locked-row">
                  <div className="road-locked"><Lock size={14} /> Part of the full course — unlock for {rupees(access.price_paise)}{access.xp_cost > 0 ? ` or ${xpText(access.xp_cost)}` : ''}</div>
                  <button type="button" className="road-preview link-btn" onClick={openUnlock}><Lock size={15} /> Unlock course</button>
                </div>
              ) : m.unlocked || data.view_mode ? (
                <Link className="road-cta" to={`/learn/${topic}/${m.slug}`}>
                  {m.completed ? 'Review module' : !m.unlocked ? <><Eye size={15} /> Read module</> : 'Open module'} <ArrowRight size={16} />
                </Link>
              ) : (
                <div className="road-locked-row">
                  <div className="road-locked"><Lock size={14} /> {data.modules[m.index - 2]?.test ? `Pass module ${m.index - 1}'s test to unlock` : `Complete module ${m.index - 1} (or pass its quizzes and skip its project) to unlock`}</div>
                  <Link className="road-preview" to={`/learn/${topic}/${m.slug}`}><Eye size={15} /> Preview module</Link>
                </div>
              )}
            </div>
          </motion.div>
        ))}
      </div>
      {data.exam && <FinalExam topic={topic} exam={data.exam} title={data.title} viewMode={data.view_mode} paywalled={locked} onUnlock={openUnlock} onClaim={(cert) => setData({ ...data, exam: { ...data.exam, certificate: cert } })} />}
      <LessonLinks reading={data.further_reading} topic={topic} />
      {joining.dialog}
      {unlockOpen && <UnlockDialog topic={topic} onClose={() => setUnlockOpen(false)} onUnlocked={reload} />}
    </Page>
  )
}

function ViewModeSwitch({ topic, on, onChange }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const flip = async () => {
    setBusy(true); setError('')
    try { await api.setViewMode(topic, !on); onChange(!on) } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return (
    <div className={`view-mode compact ${on ? 'on' : ''}`}
      title={on ? 'Every lesson in every module is open to read. Quizzes, module tests, projects and the final exam are paused — your progress is kept.'
        : 'Read every lesson in every module without unlocking them. Quizzes, tests and projects pause while it’s on.'}>
      <button type="button" role="switch" aria-checked={!!on} className="switch" onClick={flip} disabled={busy} aria-label="View mode: read every lesson without unlocking"
        aria-describedby={`vm-help-${topic}`}>
        <span className="switch-knob" />
      </button>
      <span><Eye size={15} /> View mode {on ? 'on' : 'off'}</span>
      <span id={`vm-help-${topic}`} className="sr-only">Reads every lesson in every module without unlocking them; quizzes, tests and projects pause while it's on.</span>
      {error && <span className="form-error small">{error}</span>}
    </div>
  )
}

/** Every topic: what you earn at the end — a mini certificate and a link to the full sample (or your own). */
function CertificateCard({ topic, title, gradient, modules, exam }) {
  const cert = exam?.certificate
  return (
    <section className="cert-card card" style={{ '--c1': gradient[0], '--c2': gradient[1] }} aria-label={`${title} certificate`}>
      <button type="button" className="cert-mini" aria-hidden tabIndex={-1} onClick={() => openCertificate(cert ? { code: cert.code } : { sample: topic })}>
        <div className="cert-mini-inner">
          <span className="cert-mini-brand">⚡ SkillForge</span>
          <span className="cert-mini-eyebrow">Certificate of completion</span>
          <span className="cert-mini-name">{cert ? 'Your name' : 'Your name here'}</span>
          <span className="cert-mini-topic">{title}</span>
          <span className="cert-mini-rule" />
          <Award size={14} />
        </div>
      </button>
      <div className="grow">
        <p className="eyebrow"><Award size={13} /> {cert ? 'Certificate earned' : 'Earn a certificate'}</p>
        <h2>{cert ? `You earned the ${title} certificate` : `Your ${title} certificate`}</h2>
        <p className="muted">
          {cert
            ? 'It has its own link you can share on LinkedIn or in your portfolio, and prints as a PDF.'
            : `Complete all ${modules} modules and pass the final exam with ${exam?.pass_mark ?? 70}% or more. You'll get a certificate with your name, your final exam score and the skills you learned — with a link you can share or print.`}
        </p>
        <button type="button" className="btn btn-ghost" onClick={() => openCertificate(cert ? { code: cert.code } : { sample: topic })}>
          <Award size={16} /> {cert ? 'View your certificate' : 'See the certificate'}
        </button>
      </div>
    </section>
  )
}

function FinalExam({ topic, exam, title, onClaim, viewMode, paywalled, onUnlock }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const claim = async () => {
    setBusy(true); setError('')
    try { onClaim(await api.claimCertificate(topic)) } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const cert = exam.certificate
  return (
    <section className={`final-exam card ${cert ? 'done' : exam.unlocked ? 'open' : 'locked'}`}>
      <div className="final-exam-icon">{cert ? <Award size={30} /> : exam.unlocked ? <GraduationCap size={30} /> : <Lock size={26} />}</div>
      <div className="grow">
        <p className="eyebrow">Final exam &amp; certificate</p>
        <h2>{title} final exam</h2>
        <p className="muted">
          {exam.questions} questions drawn from every module, a fresh mix each attempt · pass with {exam.pass_mark}%
          {exam.best_score != null && <> · best <strong>{exam.best_score}/{exam.total}</strong> ({exam.attempts} attempt{exam.attempts === 1 ? '' : 's'})</>}
        </p>
        {paywalled && !cert && <p className="muted small"><Lock size={12} /> Part of the full course. <button type="button" className="link-btn" onClick={onUnlock}>Unlock the course</button></p>}
        {!exam.unlocked && !paywalled && <p className="muted small"><Lock size={12} /> Unlocks when every module is cleared.</p>}
        {exam.passed && !cert && !exam.certificate_ready && <p className="muted small">Exam passed ✓ — finish your deferred projects to receive the certificate.</p>}
        {!cert && <p className="small cert-preview-link"><button type="button" className="link-btn" onClick={() => openCertificate({ sample: topic })}><Award size={13} /> See what your certificate will look like</button></p>}
        {error && <div className="form-error">{error}</div>}
      </div>
      <div className="final-exam-cta">
        {cert ? (
          <button type="button" className="btn btn-primary" onClick={() => openCertificate({ code: cert.code })}><Award size={16} /> View certificate</button>
        ) : exam.certificate_ready ? (
          <button className="btn btn-primary" onClick={claim} disabled={busy}><Award size={16} /> Get your certificate</button>
        ) : viewMode ? (
          <span className="muted small"><Eye size={13} /> Paused in view mode</span>
        ) : exam.unlocked ? (
          <div className="row gap-sm">
            <Link className="btn btn-primary" to={`/learn/${topic}/exam`}><GraduationCap size={16} /> {exam.attempts ? 'Retake the exam' : 'Take the exam'}</Link>
            <Link className="btn btn-ghost" to={`/learn/${topic}/exam?timed=1`} title={`${exam.questions} questions in ${Math.round(exam.questions * 1.5)} minutes — the clock starts when the exam opens`}><Timer size={16} /> Timed · {Math.round(exam.questions * 1.5)} min</Link>
          </div>
        ) : null}
        {cert && !viewMode && (
          <span className="small">
            <Link className="link-btn" to={`/learn/${topic}/exam`}>Retake for a better score</Link>
            {!cert.timed && <> · <Link className="link-btn" to={`/learn/${topic}/exam?timed=1`}><Timer size={12} /> Try it timed</Link></>}
          </span>
        )}
      </div>
    </section>
  )
}
