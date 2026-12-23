// Dashboard → "My courses": every course the learner is enrolled in, with progress and a way back in.
// Courses with progress come first (most complete first), then newly enrolled ones; finished courses go last.
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ArrowRight, Award, BookOpen, GraduationCap } from 'lucide-react'
import { api } from '../api'
import { Bar, Icon } from './ui'
import { fmtDuration } from '../lib/studyTime'

export default function MyCourses({ hideEmpty = false }) {
  const [topics, setTopics] = useState(null)
  useEffect(() => {
    const load = () => api.topics().then(setTopics).catch(() => setTopics([]))
    load()
    window.addEventListener('skillforge:progress', load)
    return () => window.removeEventListener('skillforge:progress', load)
  }, [])
  if (!topics) return null
  const mine = topics.filter((t) => t.enrolled)
    .sort((a, b) => Number(a.completed) - Number(b.completed) || b.percent - a.percent || (b.enrolled_at || '').localeCompare(a.enrolled_at || ''))
  if (hideEmpty && !mine.length) return null
  return (
    <section className="card dash-card my-courses" aria-labelledby="my-courses-title">
      <div className="dash-card-head">
        <h2 className="section-title" id="my-courses-title"><GraduationCap size={18} /> My courses</h2>
        <Link className="link-btn small" to="/topics">{mine.length ? 'Browse more' : 'Browse courses'} <ArrowRight size={13} /></Link>
      </div>
      {mine.length === 0 ? (
        <p className="muted">You haven't enrolled in a course yet. Pick one on the <Link to="/topics">Topics</Link> page and press <strong>Enroll</strong> — it's free.</p>
      ) : (
        <div className="my-courses-grid">
          {mine.map((t) => (
            <Link key={t.slug} to={`/learn/${t.slug}`} className="my-course" style={{ '--g1': t.gradient[0], '--g2': t.gradient[1] }}>
              <span className="topic-icon sm"><Icon name={t.icon} size={18} /></span>
              <span className="grow my-course-body">
                <strong>{t.title}</strong>
                <span className="muted small">
                  {t.completed ? <><Award size={12} /> Completed</> : t.percent === 0 ? <><BookOpen size={12} /> Not started yet{t.time ? ` · ~${fmtDuration(t.time.total_minutes)}` : ''}</>
                    : <>{t.modules_completed}/{t.modules_total} modules{t.time ? ` · ${fmtDuration(t.time.remaining_minutes)} left` : ''}</>}
                </span>
                <span className="my-course-bar"><Bar percent={t.percent} color={t.gradient[0]} /><span className="small">{t.percent}%</span></span>
              </span>
              <span className="my-course-cta small">{t.completed ? 'Review' : t.percent === 0 ? 'Start' : 'Continue'} <ArrowRight size={13} /></span>
            </Link>
          ))}
        </div>
      )}
    </section>
  )
}
