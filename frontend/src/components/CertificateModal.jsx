// Certificates open in a modal over the current page — no navigation:
//
//   openCertificate({ code })            a learner's real certificate
//   openCertificate({ sample: topic })   what that track's certificate looks like (made-up learner, SAMPLE)
//
// <CertificateHost /> is mounted once (main.jsx). Esc, the close button or a click on the backdrop closes it; focus
// stays inside and returns afterwards. Download PDF / Image save the certificate directly (no print dialog). The public /certificate/:code page still
// exists for shared links; "Copy link" copies /c/<code>, which also shows a preview card when pasted.
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Loader2, UserRound, X } from 'lucide-react'
import { api } from '../api'
import { useAuth } from '../auth'

const CertificateBody = lazy(() => import('../pages/CertificatePage').then((m) => ({ default: m.CertificateView })))
const Actions = lazy(() => import('../pages/CertificatePage').then((m) => ({ default: m.CertificateActions })))

let show = null

export function openCertificate(request) {
  show?.(request)
}

export function CertificateHost() {
  const { user } = useAuth()
  const [request, setRequest] = useState(null)
  const [cert, setCert] = useState(null)
  const [error, setError] = useState('')
  const [mine, setMine] = useState(false)
  const panel = useRef(null)
  const certRef = useRef(null)
  const restore = useRef(null)

  useEffect(() => { show = (r) => setRequest(r); return () => { show = null } }, [])

  useEffect(() => {
    if (!request) return undefined
    setCert(null); setError(''); setMine(false)
    let live = true
    ;(request.sample ? api.sampleCertificate(request.sample) : api.publicCertificate(request.code))
      .then((c) => { if (live) setCert(c) })
      .catch((e) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [request])

  const close = () => setRequest(null)

  useEffect(() => {
    if (!request) return undefined
    restore.current = document.activeElement
    document.body.classList.add('cert-modal-open')
    setTimeout(() => panel.current?.querySelector('[data-autofocus]')?.focus(), 0)
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() }
      else if (e.key === 'Tab') {                      // keep focus inside the modal
        const items = [...(panel.current?.querySelectorAll('button, a[href]') || [])]
        if (!items.length) return
        const i = items.indexOf(document.activeElement)
        const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : (i === items.length - 1 ? 0 : i + 1)
        e.preventDefault(); items[next].focus()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      document.body.classList.remove('cert-modal-open')
      const el = restore.current
      setTimeout(() => { if (el && document.contains(el)) el.focus({ preventScroll: true }) }, 0)
    }
  }, [request])

  if (!request) return null
  const sample = !!request.sample

  return (
    <div className="cert-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) close() }}>
      <div ref={panel} className="cert-modal-panel" role="dialog" aria-modal="true"
        aria-label={cert ? `${cert.topic.title} certificate${sample ? ' — sample' : ''}` : 'Certificate'}>
        <div className="cert-modal-bar no-print">
          <strong className="grow">{cert ? `${cert.topic.title} certificate${sample ? ' · sample' : ''}` : 'Certificate'}</strong>
          {cert && sample && user?.name && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMine((m) => !m)} aria-pressed={mine}>
              <UserRound size={15} /> {mine ? 'Show the sample name' : 'Show my name'}
            </button>
          )}
          {cert && !sample && <Suspense fallback={null}><Actions cert={cert} certRef={certRef} compact /></Suspense>}
          <button type="button" className="icon-btn" onClick={close} aria-label="Close" title="Close (Esc)" data-autofocus><X size={18} /></button>
        </div>
        <div className="cert-modal-body">
          {error && <p className="form-error">{error}</p>}
          {!cert && !error && <div className="cert-modal-loading"><Loader2 size={28} className="spin" /></div>}
          {cert && (
            <Suspense fallback={<div className="cert-modal-loading"><Loader2 size={28} className="spin" /></div>}>
              <CertificateBody cert={cert} sample={sample} certRef={certRef} name={sample && mine && user?.name ? user.name : cert.name}
                action={sample && <Link className="btn btn-primary btn-sm" to={`/learn/${cert.topic.slug}`} onClick={close}>Start earning it</Link>} />
            </Suspense>
          )}
        </div>
      </div>
    </div>
  )
}
