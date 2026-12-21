// Dashboard: "You're 2 modules from your Python certificate" — enrolled courses that are well under way, closest
// first (backend/app/nudges.py), each with a progress bar and the next step.
import { Link } from 'react-router'
import { ArrowRight, GraduationCap, Lock } from 'lucide-react'

export default function CertificateNudges({ nudges }) {
  if (!nudges?.length) return null
  return (
    <section className="cert-nudges" aria-label="Certificates within reach">
      {nudges.map((n) => (
        <article key={n.slug} className="card cert-nudge" style={{ '--g': n.gradient || 'linear-gradient(135deg,#7c5cff,#00c9a7)' }}>
          <div className="cn-icon" aria-hidden><GraduationCap size={22} /></div>
          <div className="grow cn-text">
            <h2>{n.text}</h2>
            <div className="cn-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={n.percent}
              aria-label={`${n.title} progress`}><span style={{ width: `${n.percent}%` }} /></div>
            <p className="muted small">
              {n.percent}% of {n.title} done · {n.modules_total - n.modules_left} of {n.modules_total} modules
              {n.next && !n.locked && <> · next: <strong>{n.next.label}</strong></>}
            </p>
          </div>
          {n.next && (
            <Link className={`btn ${n.locked ? 'btn-ghost' : 'btn-primary'}`} to={n.next.path}>
              {n.locked ? <><Lock size={15} /> Unlock to finish</> : <>Keep going <ArrowRight size={15} /></>}
            </Link>
          )}
        </article>
      ))}
    </section>
  )
}
