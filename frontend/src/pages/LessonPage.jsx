import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { rememberLesson } from '../lib/resume'
import { ArrowLeft, ArrowRight, CheckCircle2, ClipboardCheck, Clock, Eye, FlaskConical, Lock, Search, SquareTerminal, Trophy, X } from 'lucide-react'
import { api } from '../api'
import Markdown from '../components/Markdown'
import ProblemList from '../components/ProblemList'
import LessonLinks from '../components/LessonLinks'
import LessonFeedback from '../components/LessonFeedback'
import { BookmarkButton, NotesPanel, useLessonNote } from '../components/LessonNotes'
import { clearHighlights, paintHighlights, searchTerms } from '../components/Highlight'
import { Crumbs, ErrorState, Loader, Page } from '../components/ui'
import { useFocus } from '../focus'
import { useSidePlayground } from '../playground/sideContext'
import { OnThisPage, useHeadings, useLessonKeys, useScrollMemory } from '../components/LessonAids'

/** "10 questions · pass with 7 or more" — quizzes pass at 70% (backend progress.quiz_passed). */
function quizLine(n = 10) {
  const need = Math.ceil((n * 7) / 10)
  return n === 1 ? '1 question · answer it right' : `${n} questions · pass with ${need} or more`
}

export default function LessonPage() {
  const { topic, module, section } = useParams()
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [read, setRead] = useState(0)
  const articleRef = useRef(null)
  const [params, setParams] = useSearchParams()
  const highlight = params.get('q') || ''
  const [matches, setMatches] = useState(null)
  const note = useLessonNote(topic, module, section)
  const focus = useFocus()
  const setFocusLesson = focus?.setPageLesson

  // the dashboard's "Pick up where you stopped" links back here
  useEffect(() => {
    if (!data?.section) return
    rememberLesson({ path: `/learn/${topic}/${module}/${section}`, title: data.section.title, topicTitle: data.topic.title, moduleTitle: data.module.title })
  }, [data, topic, module, section])

  // tell the focus timer which lesson is on screen, so sessions and break recalls link to it
  useEffect(() => {
    if (!setFocusLesson || !data?.section) return undefined
    setFocusLesson({ topic, module, section, title: data.section.title, topicTitle: data.topic.title })
    return () => setFocusLesson(null)
  }, [setFocusLesson, data, topic, module, section])

  useEffect(() => {
    setData(null); setError(null)
    api.section(topic, module, section).then(setData).catch(setError)
    window.scrollTo(0, 0)
  }, [topic, module, section])
  const headings = useHeadings(articleRef, data ? `${topic}/${module}/${section}` : null)
  useScrollMemory(`${topic}/${module}/${section}`, !!data, !!highlight)
  // J / K: next / previous lesson (only when the next one is open to you)
  useLessonKeys(
    data?.prev ? `/learn/${topic}/${module}/${data.prev}` : null,
    data?.next && (data.view_mode || data.sections[data.index]?.unlocked) ? `/learn/${topic}/${module}/${data.next}` : null,
  )

  useEffect(() => {
    const onScroll = () => {
      const el = articleRef.current
      if (!el) return
      const total = el.offsetTop + el.offsetHeight - window.innerHeight
      setRead(Math.max(0, Math.min(100, Math.round((window.scrollY / Math.max(1, total)) * 100))))
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
    return () => window.removeEventListener('scroll', onScroll)
  }, [data])

  // Search → lesson: paint every match (CSS Custom Highlight API, no DOM changes) and scroll to the first one.
  useEffect(() => {
    if (!data || !highlight) { clearHighlights(); setMatches(null); return undefined }
    const terms = searchTerms(highlight)
    let first = null
    const paint = () => { first = paintHighlights(articleRef.current, terms); setMatches(first ? CSS.highlights.get('lesson-search')?.size ?? 0 : 0) }
    const t1 = setTimeout(() => {
      paint()
      if (first) {
        const box = first.getBoundingClientRect()
        window.scrollTo({ top: window.scrollY + box.top - window.innerHeight / 3, behavior: 'smooth' })
      }
    }, 150)
    const t2 = setTimeout(paint, 1200) // repaint after diagrams/code blocks finish rendering
    return () => { clearTimeout(t1); clearTimeout(t2); clearHighlights() }
  }, [data, highlight])

  if (error) return <ErrorState error={error} back={`/learn/${topic}/${module}`} />
  if (!data) return <Loader />

  const base = `/learn/${topic}/${module}`
  const s = data.section
  const prog = data.progress

  return (
    <Page className="lesson-page">
      <div className="read-progress" style={{ width: `${read}%`, background: data.module.color }} />
      <div className="lesson-layout">
        <aside className="lesson-nav">
          <Link to={base} className="back-link"><ArrowLeft size={15} /> {data.module.title}</Link>
          <div className="lesson-nav-list">
            {data.sections.map((x, i) => (
              x.unlocked || data.view_mode ? (
                <Link key={x.slug} to={`${base}/${x.slug}`} className={`lnav ${x.slug === s.slug ? 'active' : ''} ${x.passed ? 'done' : ''}`} style={{ '--mc': data.module.color }}>
                  <span className="lnav-dot">{x.passed ? <CheckCircle2 size={15} /> : i + 1}</span>{x.title}
                </Link>
              ) : (
                <span key={x.slug} className="lnav locked"><span className="lnav-dot"><Lock size={12} /></span>{x.title}</span>
              )
            ))}
            {(() => {
              const fin = data.project || data.test
              const isTest = data.final === 'test'
              const label = isTest ? 'Module test' : 'Project'
              return fin.unlocked && !data.view_mode ? (
                <Link to={`${base}/${isTest ? 'test' : 'project'}`} className={`lnav ${fin.passed ? 'done' : ''}`}>
                  <span className="lnav-dot">{isTest ? <ClipboardCheck size={14} /> : <FlaskConical size={14} />}</span>{label}
                </Link>
              ) : (
                <span className="lnav locked"><span className="lnav-dot"><Lock size={12} /></span>{label}</span>
              )
            })()}
          </div>
          <OnThisPage items={headings.items} active={headings.active} />
          <p className="muted small lesson-keys"><kbd>J</kbd> next lesson · <kbd>K</kbd> previous</p>
        </aside>

        <article className="lesson card" ref={articleRef}>
          <Crumbs items={[{ label: data.topic.title, to: `/learn/${topic}` }, { label: `Module ${data.module.index}`, to: base }, { label: `Section ${data.index}` }]} />
          <div className="lesson-meta">
            <span className="chip" style={{ '--chip': data.module.color }}>Section {data.index} of {data.sections.length}</span>
            <span className="muted small lesson-time" title={`${read}% read`}><Clock size={13} /> {read >= 98 ? 'Finished reading' : read > 2 ? `~${Math.max(1, Math.ceil(s.minutes * (1 - read / 100)))} min left` : `${s.minutes} min read`}</span>
            {prog.passed && <span className="score-pill ok">Quiz passed · {prog.best_score}/10</span>}
            <span className="lesson-head-btns">
              <BookmarkButton note={note} />
              <SidePlaygroundToggle />
            </span>
          </div>
          {highlight && (
            <div className="search-banner small" role="status">
              <Search size={14} />
              <span className="grow">{matches == null ? 'Highlighting' : matches === 0 ? 'No exact matches for' : `${matches} match${matches === 1 ? '' : 'es'} for`} “{highlight}”</span>
              <Link to={`/search?q=${encodeURIComponent(highlight)}`}>Back to results</Link>
              <button type="button" className="icon-btn" onClick={() => setParams({}, { replace: true })} aria-label="Clear highlights"><X size={14} /></button>
            </div>
          )}
          <Markdown className="lesson-md">{s.content}</Markdown>
          {s.problems?.length > 0 && <ProblemList problems={s.problems} color={data.module.color} />}

          <LessonFeedback topic={topic} module={module} section={s.slug} />
          <NotesPanel note={note} />

          {data.view_mode ? (
            <div className="quiz-cta view-mode-cta">
              <div className="quiz-cta-icon"><Eye size={28} /></div>
              <div className="grow">
                <h3>View mode is on</h3>
                <p className="muted">This lesson's quiz is paused. Turn view mode off on the <Link to={`/learn/${topic}`}>topic page</Link> when you're ready to take quizzes and unlock the next sections.</p>
              </div>
            </div>
          ) : (
          <div className="quiz-cta" style={{ '--mc': data.module.color }}>
            <div className="quiz-cta-icon"><Trophy size={30} /></div>
            <div className="grow">
              <h3>{prog.passed ? 'Want to beat your score?' : 'Ready to prove it?'}</h3>
              <p className="muted">{quizLine(data.progress?.questions)} to {data.next ? 'unlock the next section' : 'move closer to the module project'}.</p>
            </div>
            <Link className="btn btn-primary btn-lg" to={`${base}/${s.slug}/quiz`}>{prog.passed ? 'Retake quiz' : 'Take the quiz'} <ArrowRight size={18} /></Link>
          </div>
          )}

          <div className="lesson-pager">
            {data.prev ? <Link className="btn btn-ghost" to={`${base}/${data.prev}`}><ArrowLeft size={16} /> Previous</Link> : <span />}
            {data.next && (data.view_mode || data.sections[data.index]?.unlocked) && <Link className="btn btn-ghost" to={`${base}/${data.next}`}>Next <ArrowRight size={16} /></Link>}
          </div>

          <LessonLinks related={data.related} reading={data.further_reading} topic={topic} />
        </article>
      </div>
    </Page>
  )
}

// Opens the Playground docked beside the lesson (the panel itself lives in playground/SidePlayground.jsx).
function SidePlaygroundToggle() {
  const side = useSidePlayground()
  if (!side?.available) return null
  return (
    <button type="button" className={`bookmark-btn side-pg-toggle ${side.visible ? 'on' : ''}`} onClick={side.toggle}
      aria-pressed={side.visible} title={side.visible ? 'Close the Playground beside this lesson' : 'Open the Playground beside this lesson'}>
      <SquareTerminal size={13} /> {side.visible ? 'Hide playground' : 'Playground beside'}
    </button>
  )
}
