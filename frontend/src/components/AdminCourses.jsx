// Admin → Courses: build a new course in the app — course details, modules, lessons (markdown + quiz) and an
// end-of-module test per module. Saved as a draft; publishing puts it next to the file courses for every learner.
// The server checks a course exactly as learners will get it (backend/app/custom_courses.py).
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import {
  AlertTriangle, ArrowDown, ArrowRight, ArrowUp, BookOpen, CheckCircle2, ChevronLeft, ClipboardCheck, Copy, Download, ExternalLink, Eye, EyeOff, FilePlus2, GraduationCap, Layers,
  ImagePlus, Pencil, Plus, RotateCcw, Save, Trash2, Upload, X,
} from 'lucide-react'
import { api, downloadFile } from '../api'
import { ICONS, Icon, Loader } from './ui'
import Markdown from './Markdown'
import { confirmDialog } from './Dialog'
import Modal from './Modal'
import CoursePreview from './AdminCoursePreview'

const LEVELS = ['Beginner', 'Intermediate', 'Advanced', 'Beginner → Intermediate', 'Beginner → Advanced']
let seq = 0
const key = () => `k${++seq}`
const fmtDate = (s) => (s ? new Date(s).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—')

const newQuestion = () => ({ _k: key(), q: '', options: ['', ''], answer: 0, explain: '' })
const newLesson = () => ({ _k: key(), slug: '', title: '', summary: '', minutes: 10, content: '', quiz: [newQuestion()] })
const newModule = () => ({
  _k: key(), slug: '', title: '', subtitle: '', description: '', icon: 'book', outcomes: [],
  sections: [newLesson()], test: { title: 'Module test', summary: '', intro: '', pass_mark: 70, questions: [newQuestion()] },
})
const newCourse = () => ({
  slug: '', title: '', tagline: '', description: '', icon: 'book', level: 'Beginner', tags: [], order: 200,
  gradient: ['#7c5cff', '#00d4ff'], modules: [newModule(), newModule()],
})

/** Give every list item a React key (stored courses don't have them). */
function withKeys(c) {
  const q = (x) => ({ ...x, _k: key() })
  return {
    ...c,
    modules: c.modules.map((m) => ({
      ...q(m), outcomes: m.outcomes || [],
      sections: m.sections.map((s) => ({ ...q(s), quiz: (s.quiz || []).map(q) })),
      test: { ...m.test, questions: m.test.questions.map(q) },
    })),
  }
}
/** A copy of a module or lesson with new React keys and no addresses (the server gives the copy its own). */
function freshCopy(x) {
  const c = structuredClone(x)
  const walk = (v) => {
    if (Array.isArray(v)) v.forEach(walk)
    else if (v && typeof v === 'object') { if ('_k' in v) v._k = key(); if ('slug' in v) v.slug = ''; Object.values(v).forEach(walk) }
  }
  walk(c)
  return c
}

// ---- autosave: a copy of unsaved work on this computer, offered back if the tab closes or the sign-in expires
const draftKey = (slug) => `skillforge_course_draft:${slug || 'new'}`
const localDraft = {
  read: (slug) => { try { return JSON.parse(localStorage.getItem(draftKey(slug)) || 'null') } catch { return null } },
  write: (slug, course) => { try { localStorage.setItem(draftKey(slug), JSON.stringify({ at: Date.now(), course: stripKeys(course) })) } catch { /* storage full or off */ } },
  clear: (slug) => { try { localStorage.removeItem(draftKey(slug)) } catch { /* ignore */ } },
}

/** The course as the API wants it (no React keys). */
function stripKeys(v) {
  if (Array.isArray(v)) return v.map(stripKeys)
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([k]) => k !== '_k').map(([k, x]) => [k, stripKeys(x)]))
  return v
}

// ---- problems: { where, what, sel } — `sel` opens that part of the course in the editor
const FIELD = {
  title: 'Title', slug: 'Address', tagline: 'Tagline', description: 'Description', icon: 'Icon', level: 'Level', tags: 'Tags',
  order: 'Position', gradient: 'Colours', modules: 'Modules', subtitle: 'Subtitle', outcomes: '“What learners can do” list',
  sections: 'Lessons', summary: 'Summary', minutes: 'Minutes', content: 'Lesson text', quiz: 'Quiz', q: 'Question text',
  options: 'Options', answer: 'Right answer', explain: 'Explanation', intro: 'Introduction', pass_mark: 'Pass mark', questions: 'Questions',
}
const lessonName = (c, mi, si) => `Module ${mi + 1} › Lesson ${si + 1}${c.modules[mi]?.sections[si]?.title ? ` “${c.modules[mi].sections[si].title}”` : ''}`
const moduleName = (c, mi) => `Module ${mi + 1}${c.modules[mi]?.title ? ` “${c.modules[mi].title}”` : ''}`

/** A pydantic message in plain words. */
function plain(msg, field) {
  const m = String(msg).replace(/^Value error, /, '')
  let r
  if ((r = /should have at least (\d+) characters?/.exec(m))) return r[1] === '1' ? `${field} is empty — type something in it.` : `${field} is too short — use at least ${r[1]} characters.`
  if ((r = /should have at most (\d+) characters?/.exec(m))) return `${field} is too long — keep it under ${Number(r[1]).toLocaleString()} characters.`
  if ((r = /should have at least (\d+) items?/.exec(m))) return r[1] === '1' ? `Add at least one to ${field.toLowerCase()}.` : `${field} needs at least ${r[1]}.`
  if ((r = /should have at most (\d+) items?/.exec(m))) return `${field}: ${r[1]} at most — remove some.`
  if ((r = /should be (greater|less) than or equal to (\d+)/.exec(m))) return `${field} must be ${r[1] === 'greater' ? 'at least' : 'at most'} ${r[2]}.`
  if (/Field required/.test(m)) return `${field} is missing.`
  if (/valid integer/.test(m)) return `${field} must be a whole number.`
  return /[.!?]$/.test(m) ? m : `${m}.`
}

/** Problems the server found (422 / 409), in the same shape as the ones found here. */
function serverProblems(err, c) {
  const detail = err?.body?.detail
  if (!Array.isArray(detail)) {
    const where = err?.status === 409 ? 'Course details › Address' : 'The course'
    return [{ where, what: err.message, sel: { kind: 'course' } }]
  }
  return detail.map((d) => {
    const loc = (d.loc || []).slice(1)
    let mi = null; let si = null; let test = false; let qn = null; let on = null; let field = 'course'
    for (let i = 0; i < loc.length; i++) {
      const [k, n] = [loc[i], loc[i + 1]]
      if (k === 'modules' && typeof n === 'number') { mi = n; i++ } else if (k === 'sections' && typeof n === 'number') { si = n; i++ }
      else if (k === 'test') test = true
      else if ((k === 'quiz' || k === 'questions') && typeof n === 'number') { qn = n; i++ }
      else if (k === 'options' && typeof n === 'number') { on = n; i++ }
      else if (typeof k === 'string') field = k
    }
    let where = 'Course details'
    let sel = { kind: 'course' }
    if (mi != null && si != null) { where = lessonName(c, mi, si); sel = { kind: 'lesson', m: mi, s: si } }
    else if (mi != null && test) { where = `${moduleName(c, mi)} › Module test`; sel = { kind: 'test', m: mi } }
    else if (mi != null) { where = moduleName(c, mi); sel = { kind: 'module', m: mi } }
    if (qn != null) where += ` › Question ${qn + 1}`
    if (on != null) where += ` › Option ${on + 1}`
    const label = on != null ? 'This option' : qn != null && field === 'course' ? 'This question' : FIELD[field] || field
    return { where, what: plain(d.msg, label), sel }
  })
}

/** Problems to fix before saving, found on this side (the server checks everything again). */
function problems(c) {
  const out = []
  const add = (where, what, sel) => out.push({ where, what, sel })
  const checkQuestion = (q, where, sel) => {
    if (!q.q.trim()) add(where, 'The question text is empty — type the question.', sel)
    q.options.forEach((o, oi) => {
      if (!o.trim()) add(where, q.options.length > 2 ? `Option ${oi + 1} is empty — fill it in or remove it with ×.` : `Option ${oi + 1} is empty — fill it in (a question needs at least 2 options).`, sel)
    })
    const seen = q.options.map((o) => o.trim().toLowerCase()).filter(Boolean)
    if (new Set(seen).size !== seen.length) add(where, 'Two options are the same — every option needs different text.', sel)
  }
  if (c.title.trim().length < 3) add('Course details', 'The course needs a title of at least 3 characters.', { kind: 'course' })
  if (c.modules.length < 2) add('Course outline', 'Add a second module — module 1 is always the free preview, so a one-module course would give the whole course away.', { kind: 'course' })
  if (c.slug && !/^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/.test(c.slug)) add('Course details › Address', 'The address can use a–z, 0–9 and dashes, and can’t start or end with a dash.', { kind: 'course' })
  c.modules.forEach((m, mi) => {
    if (!m.title.trim()) add(moduleName(c, mi), 'The module needs a title.', { kind: 'module', m: mi })
    m.sections.forEach((s, si) => {
      const where = lessonName(c, mi, si)
      const sel = { kind: 'lesson', m: mi, s: si }
      if (!s.title.trim()) add(where, 'The lesson needs a title.', sel)
      if (!s.quiz.length) add(where, 'Add at least one quiz question — passing the quiz is what unlocks the next lesson.', sel)
      s.quiz.forEach((q, qi) => checkQuestion(q, `${where} › Question ${qi + 1}`, sel))
    })
    const tsel = { kind: 'test', m: mi }
    if (!m.test.questions.length) add(`${moduleName(c, mi)} › Module test`, 'The module test needs at least one question.', tsel)
    m.test.questions.forEach((q, qi) => checkQuestion(q, `${moduleName(c, mi)} › Module test › Question ${qi + 1}`, tsel))
  })
  return out
}

/** The centred "can't save yet" dialog: every problem, where it is, and a button that goes there. */
function ProblemsDialog({ title, lead, items, onGo, onClose }) {
  return (
    <Modal title={title} icon={AlertTriangle} onClose={onClose} wide
      footer={<button type="button" className="btn btn-primary" onClick={onClose} data-autofocus>OK, I'll fix them</button>}>
      <p className="muted cb-problems-lead">{items.length === 1 ? 'One thing needs fixing' : `${items.length} things need fixing`} {lead ? `. ${lead}` : ' before the course can be saved. Nothing was saved yet — your work is still here.'}</p>
      <ol className="cb-problems">
        {items.slice(0, 30).map((p, i) => (
          <li key={i}>
            <div className="grow">
              <div className="cb-problem-where">{p.where}</div>
              <div>{p.what}</div>
            </div>
            {p.sel && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onGo(p.sel)}>Go to it <ArrowRight size={14} /></button>}
          </li>
        ))}
      </ol>
      {items.length > 30 && <p className="muted small">…and {items.length - 30} more.</p>}
    </Modal>
  )
}

const move = (list, i, d) => {
  const j = i + d
  if (j < 0 || j >= list.length) return list
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]]
  return next
}

// ------------------------------------------------------------------ list
export default function AdminCourses() {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(null)        // 'new' | slug
  const [issues, setIssues] = useState(null)          // { title, lead, items } — the centred problems dialog
  const [busy, setBusy] = useState('')
  const fileRef = useRef(null)
  const load = () => api.adminCourses().then(setRows).catch((e) => setError(e.message))
  useEffect(() => { load() }, [])

  if (editing) return <CourseBuilder slug={editing === 'new' ? null : editing} onClose={() => { setEditing(null); load() }} onCreated={(s) => setEditing(s)} />

  const togglePublish = async (r) => {
    if (r.published && !(await confirmDialog({ title: `Unpublish ${r.title}?`, message: 'Learners stop seeing it straight away. Their progress is kept and comes back if you publish it again.', confirmLabel: 'Unpublish' }))) return
    try { await api.adminPublishCourse(r.slug, !r.published); load() } catch (e) {
      setIssues({ title: `${r.title} couldn’t be published`, lead: 'Fix this in the editor, save, then publish again.', items: serverProblems(e, { modules: [] }).map((p) => ({ ...p, sel: null })) })
    }
  }
  const duplicate = async (r) => {
    setBusy(`dup:${r.slug}`)
    try { const c = await api.adminDuplicateCourse(r.slug); setEditing(c.slug) } catch (e) { setError(e.message) } finally { setBusy('') }
  }
  const exportCourse = async (r) => {
    try { await downloadFile(`/admin/courses/${r.slug}/export`, `${r.slug}.course.yaml`) } catch (e) { setError(e.message) }
  }
  const importFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > 1_500_000) { setIssues({ title: 'That file is too big', lead: 'Course files are at most 1.5 MB.', items: [{ where: file.name, what: 'Pick a .course.yaml file exported from SkillForge.' }] }); return }
    setBusy('import'); setError('')
    try {
      const c = await api.adminImportCourse(await file.text())
      setEditing(c.slug)
    } catch (err) {
      setIssues({ title: `${file.name} couldn’t be imported`, lead: 'Nothing was imported — fix these in the file and import it again.', items: serverProblems(err, { modules: [] }).map((p) => ({ ...p, sel: null })) })
    } finally { setBusy('') }
  }
  const remove = async (r) => {
    if (!(await confirmDialog({ title: `Delete ${r.title}?`, message: 'The draft and everything in it is deleted. This can’t be undone.', confirmLabel: 'Delete', danger: true }))) return
    try { await api.adminDeleteCourse(r.slug); load() } catch (e) { setError(e.message) }
  }

  return (
    <section className="card insights-card">
      <div className="row between center-v wrap admin-users-head">
        <h2 className="section-title"><GraduationCap size={18} /> Courses you've built {rows && <span className="muted small">· {rows.length}</span>}</h2>
        <div className="row center-v cb-list-tools">
          <input ref={fileRef} type="file" accept=".yaml,.yml,application/x-yaml,text/yaml" hidden onChange={importFile} />
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => fileRef.current?.click()} disabled={busy === 'import'} title="Make a draft from a .course.yaml file exported from SkillForge">
            <Upload size={15} /> {busy === 'import' ? 'Importing…' : 'Import'}
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing('new')}><FilePlus2 size={15} /> New course</button>
        </div>
      </div>
      {issues && <ProblemsDialog {...issues} onClose={() => setIssues(null)} onGo={() => setIssues(null)} />}
      <p className="muted small cb-lead">Write lessons in markdown, add quiz questions and a test for each module. A new course starts as a draft only admins can see; publish it when it's ready. Module 1 is the free preview, like every course — set its price under Overview → Course prices.</p>
      {error && <div className="form-error">{error}</div>}
      {!rows ? <Loader variant="inline" /> : rows.length ? (
        <div className="admin-table-wrap">
          <table className="insights-table">
            <thead><tr><th>Course</th><th>Status</th><th className="num">Modules</th><th className="num">Lessons</th><th className="num">Questions</th><th className="num">Learners</th><th>Last saved</th><th /></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.slug}>
                <td><strong>{r.title}</strong><div className="muted small mono">/learn/{r.slug}</div></td>
                <td>{r.published ? <span className="cb-status live"><CheckCircle2 size={12} /> Live</span> : <span className="cb-status">Draft</span>}</td>
                <td className="num">{r.modules}</td><td className="num">{r.lessons}</td><td className="num">{r.questions}</td><td className="num">{r.enrolled}</td>
                <td className="admin-nowrap">{fmtDate(r.updated_at)}</td>
                <td>
                  <div className="admin-row-actions">
                    {r.live && <Link className="btn btn-ghost btn-sm" to={`/learn/${r.slug}`}><Eye size={14} /> View</Link>}
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(r.slug)}><Pencil size={14} /> Edit</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => togglePublish(r)}>{r.published ? <><EyeOff size={14} /> Unpublish</> : <><CheckCircle2 size={14} /> Publish</>}</button>
                    <button type="button" className="icon-btn" onClick={() => duplicate(r)} disabled={!!busy} aria-label={`Duplicate ${r.title}`} title="Duplicate — a draft copy to start a new course from"><Copy size={15} /></button>
                    <button type="button" className="icon-btn" onClick={() => exportCourse(r)} aria-label={`Export ${r.title}`} title="Export as a .course.yaml file (a backup, or to import on another server)"><Download size={15} /></button>
                    {!r.published && <button type="button" className="icon-btn" onClick={() => remove(r)} aria-label={`Delete ${r.title}`} title="Delete this draft"><Trash2 size={15} /></button>}
                  </div>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : (
        <div className="cb-empty">
          <BookOpen size={28} />
          <p>No courses built here yet. The courses that ship with SkillForge live in course files; new ones you make here show up next to them.</p>
          <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}><FilePlus2 size={16} /> Build your first course</button>
        </div>
      )}
    </section>
  )
}

// ------------------------------------------------------------------ builder
function CourseBuilder({ slug, onClose, onCreated }) {
  const [course, setCourse] = useState(slug ? null : newCourse)
  const [meta, setMeta] = useState(null)              // { published, live, slug }
  const [sel, setSel] = useState({ kind: 'course' })
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState(null)                // { text, bad } — the small note in the bar (successes)
  const [issues, setIssues] = useState(null)          // { title, items } — the centred problems dialog
  const [preview, setPreview] = useState(false)       // show the course as learners will see it
  const [restore, setRestore] = useState(null)        // { at, course } — unsaved work found on this computer

  useEffect(() => {
    const offer = (server) => {
      const local = localDraft.read(slug)
      if (local?.course && JSON.stringify(local.course) !== JSON.stringify(server)) setRestore(local)
      else localDraft.clear(slug)
    }
    if (!slug) { offer(stripKeys(newCourse())); return }
    api.adminCourse(slug).then((r) => { setCourse(withKeys(r.data)); setMeta(r); offer(r.data) }).catch((e) => setMsg({ text: e.message, bad: true }))
  }, [slug])
  // keep a copy of unsaved work on this computer (a second after the last change)
  useEffect(() => {
    if (!dirty || !course) return undefined
    const t = setTimeout(() => localDraft.write(slug, course), 800)
    return () => clearTimeout(t)
  }, [course, dirty, slug])

  const update = (fn) => { setCourse((c) => fn(structuredClone(c))); setDirty(true); setMsg(null) }
  const todo = useMemo(() => (course ? problems(course) : []), [course])

  if (!course) return msg ? <div className="form-error">{msg.text}</div> : <Loader variant="inline" />

  const save = async () => {
    if (todo.length) { setIssues({ title: 'Can’t save yet', items: todo }); return }
    setBusy('save'); setMsg(null)
    try {
      const body = stripKeys(course)
      body.tags = body.tags.map((t) => t.trim()).filter(Boolean).slice(0, 10)
      body.modules.forEach((mod) => { mod.outcomes = mod.outcomes.map((o) => o.trim()).filter(Boolean) })
      const r = slug ? await api.adminUpdateCourse(slug, body) : await api.adminCreateCourse(body)
      setDirty(false)
      localDraft.clear(slug)
      if (!slug) { onCreated(r.slug); return }
      setCourse(withKeys(r.data)); setMeta(r)
      setMsg({ text: r.published ? 'Saved — learners see the changes now.' : 'Draft saved.' })
    } catch (e) { setIssues({ title: 'The course couldn’t be saved', items: serverProblems(e, course) }) } finally { setBusy('') }
  }
  const publish = async () => {
    if (dirty) { setIssues({ title: 'Save before publishing', items: [{ where: 'Unsaved changes', what: 'You have changes that aren’t saved. Press Save first, then Publish — learners get the saved version.' }] }); return }
    setBusy('publish'); setMsg(null)
    try {
      const r = await api.adminPublishCourse(slug, !meta.published)
      setMeta(r)
      setMsg({ text: r.published ? 'Published — it’s on every learner’s course list now.' : 'Unpublished — only admins can see it.' })
    } catch (e) { setIssues({ title: 'The course couldn’t be published', items: serverProblems(e, course) }) } finally { setBusy('') }
  }
  const back = async () => {
    if (dirty && !(await confirmDialog({ title: 'Leave without saving?', message: 'Your changes since the last save will be lost.', confirmLabel: 'Leave', danger: true }))) return
    localDraft.clear(slug)
    onClose()
  }

  const m = sel.m != null ? course.modules[sel.m] : null
  const setModule = (fn) => update((c) => { fn(c.modules[sel.m], c); return c })

  return (
    <section className="cb">
      <div className="cb-bar card">
        <button type="button" className="btn btn-ghost btn-sm" onClick={back}><ChevronLeft size={15} /> All courses</button>
        <div className="cb-bar-title">
          <strong>{course.title || 'New course'}</strong>
          {meta ? (meta.published ? <span className="cb-status live"><CheckCircle2 size={12} /> Live</span> : <span className="cb-status">Draft</span>) : <span className="cb-status">Not saved yet</span>}
          {dirty && <span className="muted small">· unsaved changes</span>}
        </div>
        <div className="cb-bar-actions">
          {msg && <span className={`small cb-msg ${msg.bad ? 'verify-bad' : 'cb-ok'}`} role="status">{msg.text}</span>}
          <button type="button" className={`btn btn-ghost btn-sm ${preview ? 'on' : ''}`} onClick={() => setPreview((v) => !v)} aria-pressed={preview}>
            {preview ? <><Pencil size={14} /> Back to editing</> : <><Eye size={14} /> Preview</>}
          </button>
          {meta?.live && <Link className="btn btn-ghost btn-sm" to={`/learn/${meta.slug}`} target="_blank" title="The live course page, in a new tab"><ExternalLink size={14} /> Open live</Link>}
          {meta && <button type="button" className="btn btn-ghost btn-sm" onClick={publish} disabled={!!busy}>{meta.published ? <><EyeOff size={14} /> Unpublish</> : <><CheckCircle2 size={14} /> Publish</>}</button>}
          <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={!!busy || (!dirty && !!slug)}><Save size={14} /> {busy === 'save' ? 'Saving…' : slug ? 'Save' : 'Save draft'}</button>
        </div>
      </div>

      {restore && (
        <div className="cb-restore card" role="status">
          <RotateCcw size={16} />
          <span className="grow">Unsaved changes to this course from <strong>{new Date(restore.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</strong> were kept on this computer.</span>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => { setCourse(withKeys(restore.course)); setDirty(true); setRestore(null); setSel({ kind: 'course' }) }}>Restore them</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { localDraft.clear(slug); setRestore(null) }}>Discard</button>
        </div>
      )}
      {issues && <ProblemsDialog title={issues.title} items={issues.items} onClose={() => setIssues(null)}
        onGo={(where) => { setIssues(null); setPreview(false); setSel(where) }} />}

      {preview ? <CoursePreview course={course} /> : (
      <div className="cb-grid">
        <nav className="cb-outline card" aria-label="Course outline">
          <button type="button" className={`cb-node ${sel.kind === 'course' ? 'on' : ''}`} onClick={() => setSel({ kind: 'course' })}>
            <Icon name={course.icon} size={15} /> Course details
          </button>
          {course.modules.map((mod, mi) => (
            <div key={mod._k} className="cb-mod">
              <button type="button" className={`cb-node cb-node-mod ${sel.kind === 'module' && sel.m === mi ? 'on' : ''}`} onClick={() => setSel({ kind: 'module', m: mi })}>
                <Layers size={14} /> <span className="cb-num">{mi + 1}</span> <span className="grow cb-ellipsis">{mod.title || 'Untitled module'}</span>
              </button>
              {mod.sections.map((s, si) => (
                <button key={s._k} type="button" className={`cb-node cb-node-sub ${sel.kind === 'lesson' && sel.m === mi && sel.s === si ? 'on' : ''}`} onClick={() => setSel({ kind: 'lesson', m: mi, s: si })}>
                  <BookOpen size={13} /> <span className="grow cb-ellipsis">{s.title || 'Untitled lesson'}</span>{s.quiz.length > 0 && <span className="muted small">{s.quiz.length}Q</span>}
                </button>
              ))}
              <button type="button" className={`cb-node cb-node-sub ${sel.kind === 'test' && sel.m === mi ? 'on' : ''}`} onClick={() => setSel({ kind: 'test', m: mi })}>
                <ClipboardCheck size={13} /> <span className="grow">Module test</span><span className="muted small">{mod.test.questions.length}Q</span>
              </button>
              <button type="button" className="cb-add cb-node-sub" onClick={() => { update((c) => { c.modules[mi].sections.push(newLesson()); return c }); setSel({ kind: 'lesson', m: mi, s: mod.sections.length }) }}>
                <Plus size={13} /> Add lesson
              </button>
            </div>
          ))}
          <button type="button" className="cb-add" onClick={() => { update((c) => { c.modules.push(newModule()); return c }); setSel({ kind: 'module', m: course.modules.length }) }}>
            <Plus size={14} /> Add module
          </button>
          {todo.length > 0 && <button type="button" className="link-btn small cb-todo" onClick={() => setIssues({ title: 'Still to fill in', items: todo })}>{todo.length} thing{todo.length === 1 ? '' : 's'} to fill in before saving — show</button>}
        </nav>

        <div className="cb-pane card">
          {sel.kind === 'course' && <CourseForm course={course} isNew={!slug} update={update} />}
          {sel.kind === 'module' && m && (
            <ModuleForm module={m} index={sel.m} count={course.modules.length} setModule={setModule}
              onMove={(d) => { update((c) => { c.modules = move(c.modules, sel.m, d); return c }); setSel({ kind: 'module', m: Math.max(0, Math.min(course.modules.length - 1, sel.m + d)) }) }}
              onDelete={async () => {
                if (!(await confirmDialog({ title: `Delete module ${sel.m + 1}?`, message: 'Its lessons and test go with it (nothing is saved until you press Save).', confirmLabel: 'Delete', danger: true }))) return
                update((c) => { c.modules.splice(sel.m, 1); return c }); setSel({ kind: 'course' })
              }}
              onDuplicate={() => { update((c) => { const copy = freshCopy(c.modules[sel.m]); copy.title = `${copy.title} (copy)`.slice(0, 120); c.modules.splice(sel.m + 1, 0, copy); return c }); setSel({ kind: 'module', m: sel.m + 1 }) }} />
          )}
          {sel.kind === 'lesson' && m?.sections[sel.s] && (
            <LessonForm lesson={m.sections[sel.s]} where={`Module ${sel.m + 1} · Lesson ${sel.s + 1}`} count={m.sections.length} index={sel.s}
              setLesson={(fn) => setModule((mod) => fn(mod.sections[sel.s]))}
              onMove={(d) => { setModule((mod) => { mod.sections = move(mod.sections, sel.s, d) }); setSel({ ...sel, s: Math.max(0, Math.min(m.sections.length - 1, sel.s + d)) }) }}
              onDelete={() => { setModule((mod) => { mod.sections.splice(sel.s, 1) }); setSel({ kind: 'module', m: sel.m }) }}
              onDuplicate={() => { setModule((mod) => { const copy = freshCopy(mod.sections[sel.s]); copy.title = `${copy.title} (copy)`.slice(0, 120); mod.sections.splice(sel.s + 1, 0, copy) }); setSel({ ...sel, s: sel.s + 1 }) }} />
          )}
          {sel.kind === 'test' && m && <TestForm test={m.test} where={`Module ${sel.m + 1}`} setTest={(fn) => setModule((mod) => fn(mod.test))} />}
        </div>
      </div>
      )}
    </section>
  )
}

function Field({ label, hint, children, wide }) {
  return (
    <label className={`cb-field ${wide ? 'wide' : ''}`}>
      <span>{label}{hint && <em className="muted"> · {hint}</em>}</span>
      {children}
    </label>
  )
}

function CourseForm({ course, isNew, update }) {
  const set = (k) => (e) => { const v = e.target.value; update((c) => { c[k] = v; return c }) }
  return (
    <>
      <h3 className="cb-pane-title">Course details</h3>
      <div className="cb-preview" style={{ '--g1': course.gradient[0], '--g2': course.gradient[1] }}>
        <div className="cb-preview-icon"><Icon name={course.icon} size={22} /></div>
        <div><strong>{course.title || 'Course title'}</strong><div className="small">{course.tagline || 'A one-line pitch'}</div></div>
      </div>
      <div className="cb-form">
        <Field label="Title" wide><input value={course.title} onChange={set('title')} maxLength={120} placeholder="e.g. Git & GitHub" data-autofocus /></Field>
        <Field label="Address" hint={isNew ? 'made from the title if left empty' : 'fixed once saved'}>
          <div className="cb-slug"><span className="muted">/learn/</span><input value={course.slug} onChange={(e) => { const v = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'); update((c) => { c.slug = v; return c }) }} disabled={!isNew} maxLength={50} placeholder="git-github" /></div>
        </Field>
        <Field label="Level">
          <select value={course.level} onChange={set('level')}>{[...new Set([course.level, ...LEVELS])].map((l) => <option key={l}>{l}</option>)}</select>
        </Field>
        <Field label="Tagline" wide><input value={course.tagline} onChange={set('tagline')} maxLength={200} placeholder="Shown under the title on the course card" /></Field>
        <Field label="Description" wide><textarea rows={4} value={course.description} onChange={set('description')} maxLength={3000} placeholder="What learners will be able to do by the end" /></Field>
        <Field label="Tags" hint="comma separated">
          <input value={course.tags.join(', ')} onChange={(e) => { const v = e.target.value; update((c) => { c.tags = v.split(',').map((t) => t.trimStart()); return c }) }} placeholder="git, version control" />
        </Field>
        <Field label="Colours">
          <div className="cb-colors">
            {[0, 1].map((i) => <input key={i} type="color" value={course.gradient[i]} onChange={(e) => { const v = e.target.value; update((c) => { c.gradient[i] = v; return c }) }} aria-label={`Gradient colour ${i + 1}`} />)}
          </div>
        </Field>
        <Field label="Position" hint="lower comes first">
          <input type="number" min={1} max={10000} value={course.order} onChange={(e) => { const v = Number(e.target.value) || 200; update((c) => { c.order = v; return c }) }} />
        </Field>
        <Field label="Icon" wide>
          <div className="cb-icons" role="radiogroup" aria-label="Course icon">
            {Object.keys(ICONS).map((n) => (
              <button key={n} type="button" role="radio" aria-checked={course.icon === n} title={n} className={`cb-icon ${course.icon === n ? 'on' : ''}`} onClick={() => update((c) => { c.icon = n; return c })}><Icon name={n} size={16} /></button>
            ))}
          </div>
        </Field>
      </div>
    </>
  )
}

function ModuleForm({ module: m, index, count, setModule, onMove, onDelete, onDuplicate }) {
  const set = (k) => (e) => { const v = e.target.value; setModule((mod) => { mod[k] = v }) }
  return (
    <>
      <div className="row between center-v">
        <h3 className="cb-pane-title">Module {index + 1}{index === 0 && <span className="muted small"> · free preview</span>}</h3>
        <ItemTools index={index} count={count} onMove={onMove} onDelete={count > 1 ? onDelete : null} onDuplicate={count < 40 ? onDuplicate : null} what="module" />
      </div>
      <div className="cb-form">
        <Field label="Title" wide><input value={m.title} onChange={set('title')} maxLength={120} placeholder="e.g. Your first repository" /></Field>
        <Field label="Subtitle" wide><input value={m.subtitle} onChange={set('subtitle')} maxLength={200} placeholder="One line under the title" /></Field>
        <Field label="Description" wide><textarea rows={3} value={m.description} onChange={set('description')} maxLength={3000} /></Field>
        <Field label="What learners can do after it" hint="one per line" wide>
          <textarea rows={4} value={m.outcomes.join('\n')} onChange={(e) => { const v = e.target.value; setModule((mod) => { mod.outcomes = v.split('\n').slice(0, 12) }) }} placeholder={'Create a repository\nMake and inspect commits'} />
        </Field>
      </div>
      <p className="muted small">{m.sections.length} lesson{m.sections.length === 1 ? '' : 's'} and a {m.test.questions.length}-question module test — pick them in the outline to edit.</p>
    </>
  )
}

function LessonForm({ lesson: s, where, index, count, setLesson, onMove, onDelete, onDuplicate }) {
  const [preview, setPreview] = useState(false)
  const [pic, setPic] = useState(null)               // { busy } | { error }
  const area = useRef(null)
  const picInput = useRef(null)
  const set = (k, num) => (e) => { const v = num ? Number(e.target.value) || 1 : e.target.value; setLesson((l) => { l[k] = v }) }
  /** Upload a picture and put its markdown where the cursor is (on its own line). */
  const addPicture = async (file) => {
    if (!file) return
    if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) { setPic({ error: 'Use a PNG, JPEG, GIF or WebP picture.' }); return }
    if (file.size > 2 * 1024 * 1024) { setPic({ error: `${file.name} is over 2 MB — make it smaller (e.g. save it as a JPEG).` }); return }
    const at = area.current ? area.current.selectionStart : s.content.length
    setPic({ busy: true })
    try {
      const r = await api.adminUploadImage(file)
      setLesson((l) => {
        const before = l.content.slice(0, at)
        const after = l.content.slice(at)
        l.content = `${before}${before && !before.endsWith('\n\n') ? (before.endsWith('\n') ? '\n' : '\n\n') : ''}${r.markdown}\n\n${after.replace(/^\n+/, '')}`
      })
      setPic(null)
    } catch (e) { setPic({ error: e.message }) }
  }
  const onPaste = (e) => {
    const file = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith('image/'))
    if (file) { e.preventDefault(); addPicture(file) }
  }
  return (
    <>
      <div className="row between center-v">
        <h3 className="cb-pane-title">{where}</h3>
        <ItemTools index={index} count={count} onMove={onMove} onDelete={count > 1 ? onDelete : null} onDuplicate={count < 30 ? onDuplicate : null} what="lesson" />
      </div>
      <div className="cb-form">
        <Field label="Title" wide><input value={s.title} onChange={set('title')} maxLength={120} placeholder="e.g. What is a commit?" /></Field>
        <Field label="Summary" wide><input value={s.summary} onChange={set('summary')} maxLength={300} placeholder="One line shown in the lesson list" /></Field>
        <Field label="Minutes"><input type="number" min={1} max={240} value={s.minutes} onChange={set('minutes', true)} /></Field>
        <div className="cb-field wide">
          <div className="row between center-v">
            <span>Lesson <em className="muted">· markdown: # headings, **bold**, `code`, ```python fenced blocks```, lists, tables, pictures</em></span>
            <div className="row center-v cb-md-tools">
            <input ref={picInput} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(e) => { addPicture(e.target.files?.[0]); e.target.value = '' }} />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setPreview(false); picInput.current?.click() }} disabled={pic?.busy} title="Add a picture (PNG, JPEG, GIF or WebP, up to 2 MB) where the cursor is — you can also paste one">
              <ImagePlus size={14} /> {pic?.busy ? 'Uploading…' : 'Picture'}
            </button>
            <div className="seg" role="tablist">
              <button type="button" className={!preview ? 'on' : ''} onClick={() => setPreview(false)}>Write</button>
              <button type="button" className={preview ? 'on' : ''} onClick={() => setPreview(true)}>Preview</button>
            </div>
            </div>
          </div>
          {pic?.error && <div className="form-error small" role="alert">{pic.error}</div>}
          {preview
            ? <div className="cb-md-preview">{s.content.trim() ? <Markdown>{s.content}</Markdown> : <p className="muted">Nothing written yet.</p>}</div>
            : <textarea ref={area} className="cb-md" rows={16} value={s.content} onChange={set('content')} onPaste={onPaste} maxLength={60000} spellCheck placeholder={'## Why it matters\n\nExplain the idea, then show an example:\n\n```bash\ngit commit -m "First commit"\n```'} aria-label="Lesson text (markdown)" />}
        </div>
      </div>
      <QuestionList title="Quiz" hint="at least one · passing it unlocks the next lesson" questions={s.quiz} setQuestions={(fn) => setLesson((l) => fn(l.quiz))} max={30} min={1} />
    </>
  )
}

function TestForm({ test: t, where, setTest }) {
  return (
    <>
      <h3 className="cb-pane-title">{where} · Module test</h3>
      <div className="cb-form">
        <Field label="Title"><input value={t.title} onChange={(e) => { const v = e.target.value; setTest((x) => { x.title = v }) }} maxLength={120} /></Field>
        <Field label="Pass mark" hint="% right to pass">
          <input type="number" min={1} max={100} value={t.pass_mark} onChange={(e) => { const v = Math.min(100, Math.max(1, Number(e.target.value) || 70)); setTest((x) => { x.pass_mark = v }) }} />
        </Field>
        <Field label="Introduction" hint="optional, markdown" wide><textarea rows={3} value={t.intro} onChange={(e) => { const v = e.target.value; setTest((x) => { x.intro = v }) }} maxLength={10000} placeholder="Shown above the questions" /></Field>
      </div>
      <QuestionList title="Questions" hint="at least one · these also feed the course's final exam" questions={t.questions} setQuestions={(fn) => setTest((x) => fn(x.questions))} max={60} min={1} />
    </>
  )
}

function ItemTools({ index, count, onMove, onDelete, onDuplicate, what }) {
  return (
    <div className="row center-v cb-tools">
      <button type="button" className="icon-btn" onClick={() => onMove(-1)} disabled={index === 0} aria-label={`Move ${what} up`} title="Move up"><ArrowUp size={15} /></button>
      <button type="button" className="icon-btn" onClick={() => onMove(1)} disabled={index >= count - 1} aria-label={`Move ${what} down`} title="Move down"><ArrowDown size={15} /></button>
      {onDuplicate && <button type="button" className="icon-btn" onClick={onDuplicate} aria-label={`Duplicate ${what}`} title={`Duplicate this ${what} (the copy goes right after it)`}><Copy size={15} /></button>}
      {onDelete && <button type="button" className="icon-btn" onClick={onDelete} aria-label={`Delete ${what}`} title={`Delete ${what}`}><Trash2 size={15} /></button>}
    </div>
  )
}

function QuestionList({ title, hint, questions, setQuestions, max, min = 0 }) {
  return (
    <div className="cb-questions">
      <div className="row between center-v">
        <h4>{title} <span className="muted small">· {questions.length} · {hint}</span></h4>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQuestions((qs) => { qs.push(newQuestion()) })} disabled={questions.length >= max}><Plus size={14} /> Add question</button>
      </div>
      {questions.map((q, qi) => (
        <QuestionCard key={q._k} q={q} n={qi + 1}
          set={(fn) => setQuestions((qs) => fn(qs[qi]))}
          onDelete={questions.length > min ? () => setQuestions((qs) => { qs.splice(qi, 1) }) : null} />
      ))}
    </div>
  )
}

function QuestionCard({ q, n, set, onDelete }) {
  return (
    <div className="cb-q">
      <div className="row between center-v">
        <strong className="small">Question {n}</strong>
        {onDelete && <button type="button" className="icon-btn" onClick={onDelete} aria-label={`Delete question ${n}`} title="Delete question"><X size={15} /></button>}
      </div>
      <textarea rows={2} value={q.q} onChange={(e) => { const v = e.target.value; set((x) => { x.q = v }) }} maxLength={2000} placeholder="The question" aria-label={`Question ${n}`} />
      <div className="cb-options" role="radiogroup" aria-label={`Right answer to question ${n}`}>
        {q.options.map((o, oi) => (
          <div key={oi} className={`cb-option ${q.answer === oi ? 'right' : ''}`}>
            <input type="radio" name={`ans-${q._k}`} checked={q.answer === oi} onChange={() => set((x) => { x.answer = oi })} aria-label={`Option ${oi + 1} is the right answer`} title="The right answer" />
            <input value={o} onChange={(e) => { const v = e.target.value; set((x) => { x.options[oi] = v }) }} maxLength={500} placeholder={`Option ${oi + 1}`} aria-label={`Question ${n} option ${oi + 1}`} />
            {q.options.length > 2 && (
              <button type="button" className="icon-btn" aria-label={`Remove option ${oi + 1}`} title="Remove option"
                onClick={() => set((x) => { x.options.splice(oi, 1); if (x.answer >= oi && x.answer > 0) x.answer -= 1 })}><X size={14} /></button>
            )}
          </div>
        ))}
        {q.options.length < 6 && <button type="button" className="cb-add-option" onClick={() => set((x) => { x.options.push('') })}><Plus size={13} /> Add option</button>}
      </div>
      <input className="cb-explain" value={q.explain} onChange={(e) => { const v = e.target.value; set((x) => { x.explain = v }) }} maxLength={2000} placeholder="Why that's the answer (shown after answering) — optional" aria-label={`Explanation for question ${n}`} />
    </div>
  )
}
