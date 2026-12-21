// "Was this lesson helpful?" under every lesson: a thumbs up or down (click again to take it back), and after a
// thumbs down, a box for what could be better. Answers feed Admin → Insights → Lesson feedback.
import { useEffect, useState } from 'react'
import { MessageSquareText, ThumbsDown, ThumbsUp } from 'lucide-react'
import { api } from '../api'

export default function LessonFeedback({ topic, module, section }) {
  const [state, setState] = useState(null)          // { helpful, comment }
  const [draft, setDraft] = useState('')
  const [open, setOpen] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    setState(null); setOpen(false); setSaved(false); setError('')
    api.lessonFeedback(topic, module, section).then((r) => { if (live) { setState(r); setDraft(r.comment || '') } }).catch(() => {})
    return () => { live = false }
  }, [topic, module, section])

  const send = async (body) => {
    setError('')
    try {
      const r = await api.saveLessonFeedback(topic, module, section, body)
      setState(r)
      return r
    } catch (e) { setError(e.message); return null }
  }
  const vote = async (helpful) => {
    const taking = state?.helpful === helpful
    const r = await send({ helpful: taking ? null : helpful })
    if (!r) return
    setSaved(false)
    setOpen(r.helpful === false || (r.helpful === true && !!r.comment))
    if (r.helpful === null) setDraft('')
  }
  const saveComment = async (e) => {
    e.preventDefault()
    const r = await send({ helpful: state?.helpful ?? false, comment: draft })
    if (r) setSaved(true)
  }

  if (!state) return null
  const h = state.helpful
  return (
    <section className={`lesson-feedback card${h === true ? ' is-up' : h === false ? ' is-down' : ''}`} aria-label="Lesson feedback">
      <div className="lf-row">
        <span className="lf-q">{h === true ? 'Thanks — glad it helped!' : h === false ? 'Thanks for telling us.' : 'Was this lesson helpful?'}</span>
        <div className="lf-votes" role="group" aria-label="Was this lesson helpful?">
          <button type="button" className={`lf-vote up${h === true ? ' on' : ''}`} aria-pressed={h === true} onClick={() => vote(true)}
            title={h === true ? 'Take back your answer' : 'Yes, it helped'}><ThumbsUp size={16} /> Yes</button>
          <button type="button" className={`lf-vote down${h === false ? ' on' : ''}`} aria-pressed={h === false} onClick={() => vote(false)}
            title={h === false ? 'Take back your answer' : 'No, it could be better'}><ThumbsDown size={16} /> No</button>
        </div>
        {h === true && !open && (
          <button type="button" className="btn btn-ghost btn-sm lf-add" onClick={() => setOpen(true)}><MessageSquareText size={14} /> Add a comment</button>
        )}
      </div>
      {open && h !== null && (
        <form className="lf-form" onSubmit={saveComment}>
          <label htmlFor="lf-comment" className="small muted">{h === false ? 'What could be better? (confusing part, missing example, a mistake…)' : 'Anything you liked or would add?'}</label>
          <textarea id="lf-comment" rows={3} maxLength={1000} value={draft} onChange={(e) => { setDraft(e.target.value); setSaved(false) }}
            placeholder="Optional — only the course team sees this" />
          <div className="lf-actions">
            <span className="small muted">{draft.length}/1000</span>
            {saved && <span className="small ok-text">Sent — thank you!</span>}
            <button type="submit" className="btn btn-primary btn-sm" disabled={draft.trim() === (state.comment || '').trim()}>Send</button>
          </div>
        </form>
      )}
      {error && <p className="small form-error">{error}</p>}
    </section>
  )
}
