import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Award, Check, Copy, Printer, Timer } from 'lucide-react'
import { api } from '../api'
import { useAuth } from '../auth'
import ThemeSwitch from '../components/ThemeSwitch'
import { FullPageLoader } from '../components/ui'

// Public, shareable page: anyone with the link can view it (no login). Shows the learner's name, never their email.
export default function CertificatePage() {
  const { code } = useParams()
  const { user } = useAuth()
  const [cert, setCert] = useState(null)
  const [error, setError] = useState(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => { api.publicCertificate(code).then(setCert).catch(setError) }, [code])
  useEffect(() => { if (cert) document.title = `${cert.name} — ${cert.topic.title} certificate · SkillForge` }, [cert])

  if (error) return (
    <div className="cert-shell"><div className="card cert-missing"><h1>Certificate not found</h1><p className="muted">The link may be mistyped, or the account that earned it was deleted.</p><Link className="btn btn-primary" to="/">Go to SkillForge</Link></div></div>
  )
  if (!cert) return <FullPageLoader />

  const [c1, c2] = cert.topic.gradient
  const issued = new Date(cert.issued_at).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
  const copy = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setCopied(true); setTimeout(() => setCopied(false), 1800) } catch { /* ignore */ }
  }

  return (
    <div className="cert-shell">
      <div className="cert-actions no-print">
        {user ? <Link to={`/learn/${cert.topic.slug}`} className="link-btn">← Back to SkillForge</Link> : <Link to="/login" className="link-btn">SkillForge</Link>}
        <div className="row gap-sm">
          <button className="btn btn-ghost" onClick={copy}>{copied ? <Check size={16} /> : <Copy size={16} />} {copied ? 'Link copied' : 'Copy link'}</button>
          <button className="btn btn-primary" onClick={() => window.print()}><Printer size={16} /> Print / save PDF</button>
          <ThemeSwitch />
        </div>
      </div>

      <article className="certificate" style={{ '--c1': c1, '--c2': c2 }}>
        <div className="cert-border">
          <div className="cert-brand"><span className="brand-mark">⚡</span> Skill<span className="grad-text">Forge</span></div>
          <p className="cert-eyebrow">Certificate of completion</p>
          <p className="cert-small">This certifies that</p>
          <h1 className="cert-name">{cert.name}</h1>
          <p className="cert-small">has completed every module of</p>
          <h2 className="cert-topic">{cert.topic.title}</h2>
          {cert.topic.tagline && <p className="cert-tagline">{cert.topic.tagline}</p>}
          {cert.timed && <span className="cert-timed"><Timer size={14} /> Final exam passed in timed mode</span>}

          <div className="cert-stats">
            <div><strong>{cert.exam_percent}%</strong><span>final exam ({cert.exam_score}/{cert.exam_total})</span></div>
            <div><strong>{cert.modules?.length ?? 0}</strong><span>modules</span></div>
            <div><strong>{cert.sections}</strong><span>lessons &amp; quizzes</span></div>
            <div><strong>{cert.hours}h</strong><span>of lessons</span></div>
          </div>

          {cert.modules?.length > 0 && (
            <ol className="cert-modules">
              {cert.modules.map((m) => <li key={m.title}><span>{m.title}</span><em>{m.result}</em></li>)}
            </ol>
          )}

          <div className="cert-foot">
            <div><Award size={28} /></div>
            <div><span className="cert-small">Issued</span><strong>{issued}</strong></div>
            <div><span className="cert-small">Certificate ID</span><code>{cert.code}</code></div>
          </div>
        </div>
      </article>
    </div>
  )
}
