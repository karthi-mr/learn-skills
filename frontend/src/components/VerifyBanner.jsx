// "Confirm your email" — shown under the top bar until the learner opens the link from their sign-up email.
// Everything keeps working meanwhile; "Later" hides it for this browser session.
import { useState } from 'react'
import { Loader2, MailCheck, X } from 'lucide-react'
import { api } from '../api'

const HIDE_KEY = 'skillforge.verifyBannerHidden'
const hidden = () => { try { return sessionStorage.getItem(HIDE_KEY) === '1' } catch { return false } }

export default function VerifyBanner({ user }) {
  const [hide, setHide] = useState(hidden)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)        // { text, bad }
  if (!user || user.email_verified !== false || hide) return null

  const resend = async () => {
    setBusy(true)
    try { setNote({ text: (await api.resendVerification()).detail }) } catch (err) { setNote({ text: err.message, bad: true }) } finally { setBusy(false) }
  }
  const later = () => { try { sessionStorage.setItem(HIDE_KEY, '1') } catch { /* ignore */ } setHide(true) }

  return (
    <div className="verify-banner" role="status">
      <MailCheck size={17} aria-hidden />
      <span className="grow">
        {note ? <span className={note.bad ? 'verify-bad' : undefined}>{note.text}</span>
          : <>Please confirm your email: open the link we sent to <strong>{user.email}</strong>.</>}
      </span>
      <button type="button" className="btn btn-ghost btn-sm" onClick={resend} disabled={busy}>{busy && <Loader2 size={14} className="spin" />} Resend email</button>
      <button type="button" className="icon-btn" onClick={later} title="Hide until next time" aria-label="Hide until next time"><X size={16} /></button>
    </div>
  )
}
