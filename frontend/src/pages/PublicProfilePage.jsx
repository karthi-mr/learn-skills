import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Award, Check, Copy, ExternalLink, Eye, FlaskConical, Printer, Route, Trophy } from 'lucide-react'
import { api } from '../api'
import ThemeSwitch from '../components/ThemeSwitch'
import { FullPageLoader, Icon } from '../components/ui'

const day = (iso) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
const PREVIEW = 'preview'          // /profile/preview: the learner's own page, even while it's off (a reserved address)

// A learner's public page (no sign-in): certificates, finished projects and badges. People share it as /u/<name>, which
// has the link preview and redirects here. The server decides what's in it (app/public_profile.py).
export default function PublicProfilePage() {
  const { handle } = useParams()
  const preview = handle === PREVIEW
  const [p, setP] = useState(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    let on = true
    setP(null); setError('')
    ;(preview ? api.previewPublicProfile() : api.publicProfile(handle)).then((d) => on && setP(d)).catch((e) => on && setError(e.message))
    return () => { on = false }
  }, [handle, preview])
  useEffect(() => {                 // ask search engines not to list profiles
    const meta = Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex' })
    document.head.append(meta)
    return () => meta.remove()
  }, [])
  useEffect(() => {
    if (!p) return undefined
    const before = document.title
    document.title = `${p.name} | SkillForge`
    return () => { document.title = before }
  }, [p])

  if (error) {
    return (
      <main className="cert-page"><div className="cert-missing card">
        <h1 className="page-title">{error === 'Profile not found' ? 'This profile isn’t available' : 'Couldn’t open this profile'}</h1>
        <p className="muted">{error === 'Profile not found' ? 'The address may be wrong, or its owner has turned the page off.' : error}</p>
        <Link to="/" className="btn btn-primary">Go to SkillForge</Link>
      </div></main>
    )
  }
  if (!p) return <FullPageLoader />
  const copy = async () => {
    try { await navigator.clipboard.writeText(`${window.location.origin}/u/${p.handle}`); setCopied(true); setTimeout(() => setCopied(false), 1800) } catch { /* not allowed */ }
  }
  const empty = !p.certificates.length && !p.projects.length && !p.badges.length
  return (
    <div className="public-profile">
      <div className="cert-toolbar no-print">
        <Link to="/" className="brand"><span className="brand-mark">⚡</span><span>Skill<span className="grad-text">Forge</span></span></Link>
        <span className="grow" />
        {!preview && <button type="button" className="btn btn-ghost btn-sm" onClick={copy}>{copied ? <Check size={15} /> : <Copy size={15} />} {copied ? 'Link copied' : 'Copy link'}</button>}
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => window.print()}><Printer size={15} /> Print or save as PDF</button>
        <ThemeSwitch />
      </div>
      <main>
        {preview && <p className="pp-preview no-print" role="status"><Eye size={15} /> <span className="grow">Preview: this is what others see when your profile is on.</span> <Link to="/account#public-profile">Back to settings</Link></p>}
        <header className="pp-head card">
          <span className="pp-avatar" aria-hidden="true">{(p.name.trim()[0] || '?').toUpperCase()}</span>
          <div className="grow">
            <h1>{p.name}</h1>
            {p.bio && <p className="pp-bio">{p.bio}</p>}
            {p.link && <a href={p.link} target="_blank" rel="nofollow ugc noopener noreferrer" className="pp-link"><ExternalLink size={14} /> {p.link.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '')}</a>}
          </div>
        </header>
        {empty && <p className="card pp-empty muted">Nothing here yet. Certificates and finished projects show up as they’re earned.</p>}
        {p.certificates.length > 0 && (
          <section className="card pp-section">
            <h2><Award size={18} /> Certificates <span className="muted small">{p.certificates.length}</span></h2>
            <ul className="pp-list">
              {p.certificates.map((c) => (
                <li key={c.code}>
                  {c.kind === 'path' ? <Route size={16} /> : <Award size={16} />}
                  <span className="grow"><strong>{c.title}</strong><span className="muted small">{c.kind === 'path' ? 'Learning path' : `Final exam ${c.exam_percent}%`} · {day(c.issued_at)}</span></span>
                  <Link to={`/${c.kind === 'path' ? 'path-certificate' : 'certificate'}/${c.code}`} className="small" aria-label={`View the ${c.title} certificate`}>View certificate</Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        {p.projects.length > 0 && (
          <section className="card pp-section">
            <h2><FlaskConical size={18} /> Finished projects <span className="muted small">{p.projects.length}</span></h2>
            <ul className="pp-list pp-projects">
              {p.projects.map((x) => (
                <li key={`${x.course}/${x.title}`}>
                  <span className="grow"><strong>{x.title}</strong><span className="muted small">{x.course} · {day(x.finished_at)}</span></span>
                  <span className="pp-score" aria-label={`Score ${x.score} out of 100`}>{x.score}/100</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {p.badges.length > 0 && (
          <section className="card pp-section">
            <h2><Trophy size={18} /> Badges <span className="muted small">{p.badges.length}</span></h2>
            <div className="achievements">
              {p.badges.map((a) => (
                <div key={a.id} className="achievement on">
                  <span className="achievement-icon"><Icon name={a.icon} size={18} /></span>
                  <span className="grow"><strong>{a.title}</strong><span className="muted small">{a.description}</span></span>
                </div>
              ))}
            </div>
          </section>
        )}
        <p className="pp-foot muted small">Projects are graded automatically by SkillForge. {!preview && <Link to="/contact" className="no-print">Report this profile</Link>}</p>
      </main>
    </div>
  )
}
