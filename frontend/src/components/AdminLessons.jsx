import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Eye, FilePenLine, Loader2, RotateCcw, Save, SquarePen } from 'lucide-react'
import { api } from '../api'
import Markdown from './Markdown'
import { confirmDialog } from './Dialog'

// Admin → Lessons: edit the text of a built-in lesson (title, summary and the lesson) without touching the course
// files (app/lesson_edits.py). Saved edits show up for everyone at once; "Reset to the file" puts the original back.
// Quizzes, projects and exercises stay in the course files — they're graded.
export default function AdminLessons() {
  const [courses, setCourses] = useState(null)
  const [course, setCourse] = useState('')
  const [pick, setPick] = useState(null)          // { t, m, s }
  const [lesson, setLesson] = useState(null)
  const [draft, setDraft] = useState(null)
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const loadTree = () => api.adminLessons().then((c) => { setCourses(c); setCourse((cur) => cur || c[0]?.slug || '') }).catch((e) => setError(e.message))
  useEffect(() => { loadTree() }, [])

  useEffect(() => {
    if (!pick) return
    setLesson(null); setDraft(null); setMsg(''); setError(''); setPreview(false)
    api.adminLesson(pick.t, pick.m, pick.s).then((l) => { setLesson(l); setDraft({ title: l.title, summary: l.summary, content: l.content }) }).catch((e) => setError(e.message))
  }, [pick])

  const topic = useMemo(() => courses?.find((c) => c.slug === course), [courses, course])
  const dirty = lesson && draft && (draft.title !== lesson.title || draft.summary !== lesson.summary || draft.content !== lesson.content)

  const choose = async (next) => {
    if (dirty && !(await confirmDialog({ title: 'Discard your changes?', message: "This lesson's edits aren't saved yet.", confirmLabel: 'Discard', danger: true }))) return
    setPick(next)
  }
  const save = async () => {
    setBusy(true); setError(''); setMsg('')
    try {
      const l = await api.adminSaveLesson(pick.t, pick.m, pick.s, draft)
      setLesson(l); setDraft({ title: l.title, summary: l.summary, content: l.content })
      setMsg(l.edited ? 'Saved — learners see the new text now.' : 'Saved — the text matches the course file again, so the edit was removed.')
      loadTree()
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const reset = async () => {
    if (!(await confirmDialog({ title: 'Reset to the course file?', message: 'Your edit of this lesson is deleted and learners see the text from the course file again.', confirmLabel: 'Reset', danger: true }))) return
    setBusy(true); setError(''); setMsg('')
    try {
      const l = await api.adminResetLesson(pick.t, pick.m, pick.s)
      setLesson(l); setDraft({ title: l.title, summary: l.summary, content: l.content }); setMsg('Back to the course file.')
      loadTree()
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  if (!courses) return error ? <p className="error">{error}</p> : <Loader2 className="spin" />
  return (
    <section className="admin-lessons">
      <p className="muted small">Edit the text of the built-in lessons. Quizzes, projects and exercises stay in the course files.
        Your edits are kept in the database and survive updates; <strong>Reset to the file</strong> brings back the original.</p>
      <div className="al-grid">
        <aside className="card al-tree" aria-label="Lessons">
          <label className="al-course"><span className="muted small">Course</span>
            <select value={course} onChange={(e) => setCourse(e.target.value)}>
              {courses.map((c) => <option key={c.slug} value={c.slug}>{c.title}{c.modules.some((m) => m.sections.some((s) => s.edited)) ? ' ✎' : ''}</option>)}
            </select>
          </label>
          {topic?.modules.map((m, i) => (
            <div key={m.slug} className="al-module">
              <p className="al-module-title">{i + 1}. {m.title}</p>
              <ul>
                {m.sections.map((s) => {
                  const on = pick && pick.t === topic.slug && pick.m === m.slug && pick.s === s.slug
                  return (
                    <li key={s.slug}>
                      <button type="button" className={`al-lesson ${on ? 'on' : ''}`} onClick={() => choose({ t: topic.slug, m: m.slug, s: s.slug })}>
                        <span className="grow">{s.title}</span>{s.edited && <SquarePen size={13} aria-label="edited" className="al-edited" />}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </aside>
        <div className="card al-editor">
          {!pick ? <p className="muted al-empty"><FilePenLine size={18} /> Pick a lesson on the left to edit it.</p>
            : !draft ? (error ? <p className="error">{error}</p> : <Loader2 className="spin" />)
              : <>
                <div className="al-head">
                  <span className="grow muted small">
                    {lesson.edited ? <>Edited{lesson.updated_by ? ` by ${lesson.updated_by}` : ''}{lesson.updated_at ? ` · ${new Date(lesson.updated_at).toLocaleString()}` : ''}</> : 'Same as the course file'}
                  </span>
                  <Link className="btn btn-ghost btn-sm" to={`/learn/${pick.t}/${pick.m}/${pick.s}`} target="_blank" rel="noopener">Open the lesson</Link>
                  <button type="button" className={`btn btn-ghost btn-sm ${preview ? 'on' : ''}`} onClick={() => setPreview((p) => !p)}><Eye size={14} /> {preview ? 'Edit' : 'Preview'}</button>
                </div>
                <label className="al-field"><span>Title</span>
                  <input value={draft.title} maxLength={200} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
                </label>
                <label className="al-field"><span>Summary</span>
                  <input value={draft.summary} maxLength={1000} onChange={(e) => setDraft({ ...draft, summary: e.target.value })} />
                </label>
                {preview
                  ? <div className="al-preview"><h2>{draft.title}</h2><Markdown>{draft.content}</Markdown></div>
                  : <label className="al-field"><span>Lesson (Markdown — the same format as the course files, widgets included)</span>
                    <textarea className="al-content" value={draft.content} spellCheck onChange={(e) => setDraft({ ...draft, content: e.target.value })} />
                  </label>}
                {error && <p className="error">{error}</p>}
                {msg && <p className="ok-text">{msg}</p>}
                <div className="al-actions">
                  {lesson.edited && <button type="button" className="btn btn-ghost" disabled={busy} onClick={reset}><RotateCcw size={15} /> Reset to the file</button>}
                  <span className="grow" />
                  {dirty && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setDraft({ title: lesson.title, summary: lesson.summary, content: lesson.content })}>Undo changes</button>}
                  <button type="button" className="btn btn-primary" disabled={busy || !dirty || !draft.title.trim()} onClick={save}>
                    {busy ? <Loader2 size={15} className="spin" /> : <Save size={15} />} Save
                  </button>
                </div>
              </>}
        </div>
      </div>
    </section>
  )
}
