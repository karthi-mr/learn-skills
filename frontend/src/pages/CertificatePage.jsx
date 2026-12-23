import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Award, BadgeCheck, Check, Copy, Download, FileDown, Loader2, Sparkles, Timer, UserRound } from 'lucide-react'
import { api } from '../api'
import { useAuth } from '../auth'
import ThemeSwitch from '../components/ThemeSwitch'
import { FullPageLoader } from '../components/ui'
import { downloadPdf, downloadPng, linkedInUrl, qrDataUrl, shareUrl } from '../lib/certificateExport'

// lucide-react 1.x has no brand logos.
function LinkedInLogo({ size }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-4 0v7h-4v-7a6 6 0 0 1 6-6z" />
      <rect width="4" height="12" x="2" y="9" />
      <circle cx="4" cy="4" r="2" />
    </svg>
  )
}

/** Copy the certificate's share link (/c/<code>, which shows a preview card when pasted); true when it worked. */
export async function copyCertificateLink(cert) {
  try { await navigator.clipboard.writeText(shareUrl(cert)); return true } catch { return false }
}

/** Download PDF / image, Copy link and Add to LinkedIn — for a real certificate (page and modal). */
export function CertificateActions({ cert, certRef, compact = false }) {
  const [busy, setBusy] = useState('')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const size = compact ? 15 : 16
  const cls = compact ? 'btn-sm' : ''
  const run = async (kind) => {
    setBusy(kind); setError('')
    try { await (kind === 'pdf' ? downloadPdf : downloadPng)(certRef.current, cert) }
    catch { setError('Could not create the file — please try again.') }
    finally { setBusy('') }
  }
  const copy = async () => { if (await copyCertificateLink(cert)) { setCopied(true); setTimeout(() => setCopied(false), 1800) } }
  return (
    <>
      <button type="button" className={`btn btn-primary ${cls}`} onClick={() => run('pdf')} disabled={!!busy}>
        {busy === 'pdf' ? <Loader2 size={size} className="spin" /> : <FileDown size={size} />} Download PDF
      </button>
      <button type="button" className={`btn btn-ghost ${cls}`} onClick={() => run('png')} disabled={!!busy}>
        {busy === 'png' ? <Loader2 size={size} className="spin" /> : <Download size={size} />} Image
      </button>
      <a className={`btn btn-ghost ${cls} btn-linkedin`} href={linkedInUrl(cert)} target="_blank" rel="noopener noreferrer"
        title="Opens LinkedIn's Add licence or certification form, already filled in">
        <LinkedInLogo size={size} /> Add to LinkedIn
      </a>
      <button type="button" className={`btn btn-ghost ${cls}`} onClick={copy}>{copied ? <Check size={size} /> : <Copy size={size} />} {copied ? 'Link copied' : 'Copy link'}</button>
      {error && <span className="form-error small">{error}</span>}
    </>
  )
}

// Public, shareable page: anyone with the link can view it (no login). Shows the learner's name, never their email.
// With `sample`, /certificate/sample/:topic previews what that track's certificate looks like — a made-up learner,
// stamped SAMPLE, with "Show my name" for signed-in learners — so people can see what they're working towards.
// Inside the app, certificates open in a modal instead (components/CertificateModal.jsx) — both use CertificateView.
export default function CertificatePage({ sample = false }) {
  const { code, topic } = useParams()
  const { user } = useAuth()
  const [cert, setCert] = useState(null)
  const [error, setError] = useState(null)
  const [mine, setMine] = useState(false)
  const certRef = useRef(null)

  useEffect(() => {
    setCert(null); setError(null)
    ;(sample ? api.sampleCertificate(topic) : api.publicCertificate(code)).then(setCert).catch(setError)
  }, [sample, code, topic])
  useEffect(() => {
    if (cert) document.title = sample ? `${cert.topic.title} certificate — sample · SkillForge` : `${cert.name} — ${cert.topic.title} certificate · SkillForge`
  }, [cert, sample])

  if (error) return (
    <div className="cert-shell"><div className="card cert-missing"><h1>{sample ? 'No such track' : 'Certificate not found'}</h1><p className="muted">The link may be mistyped, or the account that earned it was deleted.</p><Link className="btn btn-primary" to="/">Go to SkillForge</Link></div></div>
  )
  if (!cert) return <FullPageLoader />

  return (
    <div className="cert-shell">
      <div className="cert-actions no-print">
        {user ? <Link to={`/learn/${cert.topic.slug}`} className="link-btn">← Back to {sample ? cert.topic.title : 'SkillForge'}</Link> : <Link to="/login" className="link-btn">SkillForge</Link>}
        <div className="row gap-sm">
          {sample ? (
            user?.name && (
              <button className="btn btn-ghost" onClick={() => setMine((m) => !m)} aria-pressed={mine}>
                <UserRound size={16} /> {mine ? 'Show the sample name' : 'Show my name'}
              </button>
            )
          ) : (
            <CertificateActions cert={cert} certRef={certRef} />
          )}
          <ThemeSwitch />
        </div>
      </div>
      <CertificateView cert={cert} sample={sample} certRef={certRef} name={sample && mine && user?.name ? user.name : cert.name}
        action={sample && (user ? <Link className="btn btn-primary btn-sm" to={`/learn/${cert.topic.slug}`}>Start earning it</Link>
          : <Link className="btn btn-primary btn-sm" to="/login">Sign up to start</Link>)} />
    </div>
  )
}

/** The certificate itself (and, for samples, the note above it). `action` is the sample note's button. */
export function CertificateView({ cert, sample = false, name, action = null, certRef = null }) {
  const [c1, c2] = cert.topic.gradient
  const [qr, setQr] = useState(null)
  useEffect(() => {
    let live = true
    if (!sample && cert.code) qrDataUrl(shareUrl(cert)).then((u) => { if (live) setQr(u) }).catch(() => {})
    return () => { live = false }
  }, [cert, sample])
  const issued = new Date(cert.issued_at).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
  return (
    <>
      {sample && (
        <div className="cert-sample-note no-print">
          <Sparkles size={18} />
          <div className="grow">
            <strong>This is what your {cert.topic.title} certificate will look like.</strong>
            <span> Complete every module ({cert.modules.length} in this track) and pass the final exam with
              70% or more, and you'll get one with your name, your own scores and a link you can share or print.</span>
          </div>
          {action}
        </div>
      )}

      <article ref={certRef} className={`certificate ${sample ? 'is-sample' : ''}`} style={{ '--c1': c1, '--c2': c2 }}>
        {sample && <div className="cert-watermark" aria-hidden>SAMPLE</div>}
        <div className="cert-border">
          <div className="cert-brand"><span className="brand-mark">⚡</span> Skill<span className="grad-text">Forge</span></div>
          <p className="cert-eyebrow">Certificate of completion</p>
          <p className="cert-small">This certifies that</p>
          <h1 className="cert-name">{name ?? cert.name}</h1>
          <p className="cert-small">has completed every module of</p>
          <h2 className="cert-topic">{cert.topic.title}</h2>
          {cert.topic.tagline && <p className="cert-tagline">{cert.topic.tagline}</p>}
          {cert.topic.level && <p className="cert-level">Level: <strong>{cert.topic.level}</strong></p>}
          {cert.timed && <span className="cert-timed"><Timer size={14} /> Final exam passed in timed mode</span>}

          <div className="cert-stats">
            <div><strong>{cert.exam_percent}%</strong><span>final exam ({cert.exam_score}/{cert.exam_total})</span></div>
            <div><strong>{cert.modules?.length ?? 0}</strong><span>modules</span></div>
            <div><strong>{cert.sections}</strong><span>lessons &amp; quizzes</span></div>
            <div><strong>{cert.hours}h</strong><span>of lessons</span></div>
          </div>

          {cert.topic.skills?.length > 0 && (
            <div className="cert-skills">
              <span className="cert-small">Skills covered</span>
              <ul>{cert.topic.skills.map((t) => <li key={t}>{t}</li>)}</ul>
            </div>
          )}

          <div className="cert-foot">
            <div><Award size={28} /></div>
            <div><span className="cert-small">Issued</span><strong>{issued}</strong></div>
            <div><span className="cert-small">Certificate ID</span><code>{sample ? 'SAMPLE — not a real certificate' : cert.code}</code></div>
            {!sample && (
              <div className="cert-verify">
                {qr && <img src={qr} alt="QR code that opens this certificate" width="84" height="84" />}
                <span className="cert-verified"><BadgeCheck size={15} /> Verified by SkillForge</span>
                <span className="cert-small cert-verify-url">{shareUrl(cert).replace(/^https?:\/\//, '')}</span>
              </div>
            )}
          </div>
        </div>
      </article>
    </>
  )
}
