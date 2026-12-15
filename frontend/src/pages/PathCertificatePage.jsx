import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Award, BadgeCheck, Check, Copy, Printer, Route } from 'lucide-react'
import { api } from '../api'
import ThemeSwitch from '../components/ThemeSwitch'
import { FullPageLoader } from '../components/ui'

// Public, shareable learning-path certificate (no sign-in): the learner finished every course on a path and holds
// each course's certificate — linked below so anyone can check them. Shows the name, never the email.
export default function PathCertificatePage() {
  const { code } = useParams()
  const [cert, setCert] = useState(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  useEffect(() => { api.pathCertificate(code).then(setCert).catch((e) => setError(e.message)) }, [code])
  if (error) return <div className="cert-page"><p className="cert-missing">{error}. <Link to="/">Go to SkillForge</Link></p></div>
  if (!cert) return <FullPageLoader />
  const issued = new Date(cert.issued_at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
  const copy = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setCopied(true); setTimeout(() => setCopied(false), 1800) } catch { /* not allowed */ }
  }
  return (
    <div className="cert-page path-cert-page">
      <div className="cert-toolbar no-print">
        <Link to="/" className="brand"><span className="brand-mark">⚡</span><span>Skill<span className="grad-text">Forge</span></span></Link>
        <span className="grow" />
        <button type="button" className="btn btn-ghost btn-sm" onClick={copy}>{copied ? <Check size={15} /> : <Copy size={15} />} {copied ? 'Link copied' : 'Copy link'}</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}><Printer size={15} /> Print or save as PDF</button>
        <ThemeSwitch />
      </div>
      <article className="path-certificate" aria-label={`${cert.title} path certificate`}>
        <p className="pc-eyebrow"><Route size={16} /> Learning path certificate</p>
        <p className="pc-small">This certifies that</p>
        <h1 className="pc-name">{cert.name}</h1>
        <p className="pc-small">has completed the SkillForge learning path</p>
        <h2 className="pc-path">{cert.title}</h2>
        {cert.blurb && <p className="pc-blurb">{cert.blurb}</p>}
        <ol className="pc-courses">
          {cert.courses.map((c) => (
            <li key={c.slug}>
              <Award size={15} /> <span className="grow">{c.title}</span>
              <Link to={`/certificate/${c.certificate}`} className="small">course certificate</Link>
            </li>
          ))}
        </ol>
        <div className="pc-foot">
          <span><BadgeCheck size={15} /> Issued {issued}</span>
          <span className="muted small">Certificate ID {cert.code}</span>
        </div>
      </article>
    </div>
  )
}
