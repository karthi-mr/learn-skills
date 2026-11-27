import { useEffect, useRef, useState } from 'react'
import { Bookmark, BookmarkCheck, Check, Loader2, NotebookPen } from 'lucide-react'
import { api } from '../api'

// Shared state for one lesson's bookmark + note, used by the bookmark button and the notes panel.
export function useLessonNote(topic, module, section) {
  const [state, setState] = useState({ loaded: false, bookmarked: false, note: '' })
  const [status, setStatus] = useState('idle')          // idle | saving | saved | error
  const timer = useRef(null)
  const latest = useRef({ topic, module, section })

  useEffect(() => {
    latest.current = { topic, module, section }
    setState({ loaded: false, bookmarked: false, note: '' }); setStatus('idle')
    let alive = true
    api.note(topic, module, section)
      .then((n) => { if (alive) setState({ loaded: true, bookmarked: n.bookmarked, note: n.note }) })
      .catch(() => { if (alive) setState((s) => ({ ...s, loaded: true })) })
    return () => { alive = false; clearTimeout(timer.current) }
  }, [topic, module, section])

  // a note saved elsewhere (the focus timer's break recall) → show it here instead of overwriting it later
  useEffect(() => {
    const onUpdate = (e) => {
      const d = e.detail || {}
      const cur = latest.current
      if (d.topic === cur.topic && d.module === cur.module && d.section === cur.section) {
        clearTimeout(timer.current)
        setState((st) => ({ ...st, note: d.note }))
      }
    }
    window.addEventListener('skillforge:note-updated', onUpdate)
    return () => window.removeEventListener('skillforge:note-updated', onUpdate)
  }, [])

  const save = async (patch) => {
    const { topic: t, module: m, section: s } = latest.current
    setStatus('saving')
    try {
      await api.saveNote(t, m, s, patch)
      setStatus('saved')
    } catch {
      setStatus('error')
    }
  }

  const toggleBookmark = () => {
    const bookmarked = !state.bookmarked
    setState((s) => ({ ...s, bookmarked }))
    save({ bookmarked })
  }

  const setNote = (note) => {
    setState((s) => ({ ...s, note }))
    setStatus('typing')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => save({ note }), 700)      // autosave after a short pause
  }

  return { ...state, status, toggleBookmark, setNote }
}

export function BookmarkButton({ note }) {
  return (
    <button type="button" className={`bookmark-btn ${note.bookmarked ? 'on' : ''}`} onClick={note.toggleBookmark}
      aria-pressed={note.bookmarked} disabled={!note.loaded} title={note.bookmarked ? 'Remove bookmark' : 'Bookmark this lesson'}>
      {note.bookmarked ? <BookmarkCheck size={15} /> : <Bookmark size={15} />} {note.bookmarked ? 'Bookmarked' : 'Bookmark'}
    </button>
  )
}

export function NotesPanel({ note }) {
  const label = { typing: 'Editing…', saving: 'Saving…', saved: 'Saved', error: "Couldn't save — check your connection" }[note.status]
  return (
    <section className="notes-panel">
      <div className="notes-head">
        <h3><NotebookPen size={17} /> My notes</h3>
        <span className={`notes-status small ${note.status}`} aria-live="polite">
          {note.status === 'saving' && <Loader2 size={13} className="spin" />}
          {note.status === 'saved' && <Check size={13} />} {label || 'Private to you · saved automatically'}
        </span>
      </div>
      <textarea
        value={note.note}
        onChange={(e) => note.setNote(e.target.value)}
        disabled={!note.loaded}
        maxLength={10000}
        rows={note.note ? Math.min(14, Math.max(4, note.note.split('\n').length + 1)) : 4}
        placeholder="Write down the key idea in your own words, a question to revisit, or an example from your work…"
        aria-label="My notes for this lesson"
      />
    </section>
  )
}
