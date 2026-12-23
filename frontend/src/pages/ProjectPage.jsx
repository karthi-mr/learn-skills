import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, BookOpen, Clock, CheckCircle2, ChevronDown, Code2, Columns2, Rows2, Compass, Maximize2, Minimize2, Eye, EyeOff, FileCode2, FlaskConical, History, ListChecks, Loader2, Lock, ScrollText, ShieldCheck, SkipForward, Trophy, UploadCloud, X, XCircle, Download } from 'lucide-react'
import { api, downloadFile } from '../api'
import CodeBlock from '../components/CodeBlock'
import HintShop from '../components/HintShop'
import Markdown from '../components/Markdown'
import Notebook from '../components/Notebook'
import WebLab from '../components/WebLab'
import ProjectEditor from '../components/ProjectEditor'
import SplitPane from '../components/SplitPane'
import { Crumbs, ErrorState, Loader, Page, ProgressRing, celebrate } from '../components/ui'

const GRADING_STEPS = ['Unpacking your files…', 'Inspecting your source code…', 'Running your code…', 'Firing requests & hidden tests…', 'Checking every criterion…', 'Calculating your score…']

const plural = (n) => `${n} more failed attempt${n === 1 ? '' : 's'}`

/** Extra help that grows each time the same check fails: a next step + lesson, then the exact check. */
function HintLadder({ hint, topic, module }) {
  const [reveal, setReveal] = useState(false)
  if (!hint) return null
  const toFocus = hint.focus_after - hint.failures
  const toReveal = hint.reveal_after - hint.failures
  return (
    <div className="hint-ladder">
      {hint.level === 0 && toFocus > 0 && (
        <div className="hint-teaser"><Compass size={14} /> Failed {hint.failures}×. If it fails {plural(toFocus)}, you'll get a smaller next step here.</div>
      )}
      {hint.level >= 1 && (
        <div className="hint-next">
          <div className="hint-next-head"><Compass size={16} /> Next step <span className="muted small">(failed {hint.failures}×)</span></div>
          <Markdown className="lesson-md">{hint.focus}</Markdown>
          {hint.lesson && (
            <Link className="hint-lesson small" to={`/learn/${topic}/${module}/${hint.lesson.slug}`}><BookOpen size={14} /> Revisit the lesson: {hint.lesson.title}</Link>
          )}
        </div>
      )}
      {hint.level === 1 && toReveal > 0 && (
        <div className="hint-teaser"><Eye size={14} /> After {plural(toReveal)} you can reveal the exact check the grader runs.</div>
      )}
      {hint.level >= 2 && hint.check && (
        <>
          <button type="button" className="btn btn-ghost btn-sm hint-reveal" aria-expanded={reveal} onClick={() => setReveal((r) => !r)}>
            {reveal ? <><EyeOff size={14} /> Hide the exact check</> : <><Eye size={14} /> Show the exact check</>}
          </button>
          {reveal && (
            <div>
              <p className="muted small hint-check-note">This is exactly what the grader runs for this criterion. Use it to understand the expected behaviour — then write the code yourself.</p>
              <CodeBlock code={hint.check} lang={hint.check_lang === 'text' ? 'text' : hint.check_lang} title="Grader check" />
            </div>
          )}
        </>
      )}
    </div>
  )
}

function CriterionRow({ c, i, hint, topic, module }) {
  const [open, setOpen] = useState(!c.passed)
  return (
    <motion.div className={`crit ${c.passed ? 'ok' : 'bad'}`} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.25 + i * 0.07 }}>
      <button className="crit-head" onClick={() => setOpen((o) => !o)} disabled={c.passed}>
        {c.passed ? <CheckCircle2 size={20} /> : <XCircle size={20} />}
        <span className="grow">{c.title}</span>
        <span className="crit-cat">{c.category}</span>
        <span className={`crit-pts ${c.passed ? 'ok' : 'bad'}`}>{c.earned}/{c.points}</span>
        {!c.passed && <ChevronDown size={16} className={open ? 'rot' : ''} />}
      </button>
      {!c.passed && open && (
        <div className="crit-body">
          {c.message && <pre>{c.message}</pre>}
          {c.hint && c.hint !== c.message && <div className="crit-hint">💡 {c.hint}</div>}
          <HintLadder hint={hint} topic={topic} module={module} />
          <HintShop topic={topic} module={module} criterion={c.id} message={c.message} />
        </div>
      )}
    </motion.div>
  )
}

function Results({ r, onClose, topic, module, hints }) {
  return (
    <motion.section className="card grade-result" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
      <div className={`grade-hero ${r.passed ? 'pass' : 'fail'}`}>
        <ProgressRing percent={r.score} size={150} stroke={13} color={r.passed ? 'var(--ok)' : 'var(--bad)'} label={r.score} sub="/ 100" />
        <div className="grow">
          <h2 className="page-title">{r.score === 100 ? 'Flawless! 🏆' : r.passed ? 'Project passed! 🎉' : 'Not there yet 🔧'}</h2>
          <p className="lead">
            {r.module_newly_completed
              ? r.topic_completed ? 'You completed the whole track. Incredible work!' : 'Module complete — the next module is unlocked!'
              : r.passed ? `You scored ${r.score}/100 (pass mark ${r.pass_mark}).` : `You need ${r.pass_mark}/100 to pass. Fix the failing checks below and resubmit.`}
          </p>
          <div className="row gap-sm wrap">
            {r.next_module && <Link className="btn btn-primary btn-lg" to={`/learn/${topic}/${r.next_module}`}>Next module <ArrowRight size={18} /></Link>}
            {r.topic_completed && <Link className="btn btn-primary btn-lg" to={`/learn/${topic}`}><Trophy size={18} /> View track</Link>}
            <button className="btn btn-ghost" onClick={onClose}>Submit again</button>
          </div>
          {r.files?.length > 0 && <div className="muted small mt"><FileCode2 size={13} /> Graded files: {r.files.join(', ')}</div>}
        </div>
      </div>
      {r.import_error && (
        <div className="import-error">
          <strong>⚠️ Your app failed to start, so HTTP checks could not run:</strong>
          <pre>{r.import_error}</pre>
        </div>
      )}
      <div className="crit-list">
        {r.criteria.map((c, i) => <CriterionRow key={c.id} c={c} i={i} hint={hints?.[c.id]} topic={topic} module={module} />)}
      </div>
    </motion.section>
  )
}

/** "Check my code" result: the same report as a graded submission, but nothing is saved. */
function PracticeCheck({ r, onClose, topic, module, hints }) {
  return (
    <section className="practice-check" aria-label="Practice check results">
      <div className={`pc-head ${r.passed ? 'pass' : 'fail'}`}>
        <ShieldCheck size={18} />
        <strong>Practice check: {r.score}/100</strong>
        <span className="muted small">{r.passed ? `that would pass (pass mark ${r.pass_mark}) — submit it to record the score` : `pass mark ${r.pass_mark} — fix the failing checks, then check again`} · not saved</span>
        <span className="grow" />
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close the practice results"><X size={14} /></button>
      </div>
      {r.import_error && <div className="import-error"><strong>⚠️ Your code failed to start:</strong><pre>{r.import_error}</pre></div>}
      <div className="crit-list">
        {r.criteria.map((c, i) => <CriterionRow key={c.id} c={c} i={i} hint={hints?.[c.id]} topic={topic} module={module} />)}
      </div>
    </section>
  )
}

export default function ProjectPage() {
  const { topic, module } = useParams()
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [tab, setTab] = useState('brief')
  const [file, setFile] = useState(null)
  const [drag, setDrag] = useState(false)
  const [grading, setGrading] = useState(false)
  const [gradeStep, setGradeStep] = useState(0)
  const [result, setResult] = useState(null)
  const [uploadErr, setUploadErr] = useState('')
  const [confirmSkip, setConfirmSkip] = useState(false)
  const [skipping, setSkipping] = useState(false)
  const [mode, setMode] = useState(() => { try { return localStorage.getItem('skillforge.project.mode') || 'editor' } catch { return 'editor' } })
  const [layout, setLayout] = useState(() => { try { return localStorage.getItem('skillforge.project.layout') || 'split' } catch { return 'split' } })
  const [full, setFull] = useState(false)                // full screen: only the brief and your work, nothing else
  const inputRef = useRef(null)
  const mainRef = useRef(null)
  const navigate = useNavigate()

  const load = () => api.project(topic, module).then(setData).catch(setError)
  useEffect(() => { load() }, [topic, module]) // eslint-disable-line react-hooks/exhaustive-deps -- reload when the project changes

  useEffect(() => {                                     // full screen covers the app's top bar, navigation and footer
    document.body.classList.toggle('proj-fullscreen', full)
    return () => document.body.classList.remove('proj-fullscreen')
  }, [full])
  useEffect(() => { setFull(false) }, [topic, module])

  useEffect(() => {
    if (!grading) return
    const t = setInterval(() => setGradeStep((s) => Math.min(s + 1, GRADING_STEPS.length - 1)), 700)
    return () => clearInterval(t)
  }, [grading])

  if (error) return <ErrorState error={error} back={`/learn/${topic}/${module}`} />
  if (!data) return <Loader />

  const base = `/learn/${topic}/${module}`
  const st = data.status
  const isZip = data.entrypoint.includes('/')
  const ext = ((data?.entrypoint || '').match(/\.([a-z]+)$/) || [null, 'py'])[1]
  const accept = isZip ? '.zip' : `.${ext},.zip`

  const pick = (f) => {
    setUploadErr('')
    if (!f) return
    const ok = isZip ? f.name.endsWith('.zip') : new RegExp(`\\.(${ext}|zip)$`).test(f.name)
    if (!ok) { setUploadErr(`Please choose a ${isZip ? '.zip' : `.${ext} or .zip`} file`); return }
    setFile(f)
  }

  const submit = async () => {
    if (!file) return
    setGrading(true); setGradeStep(0); setResult(null); setUploadErr('')
    try {
      const r = await api.submitProject(topic, module, file)
      setResult(r)
      window.dispatchEvent(new Event('skillforge:progress'))
      if (r.module_newly_completed) celebrate(true)
      else if (r.passed) celebrate(false)
      load()
    } catch (e) {
      setUploadErr(e.message)
    } finally {
      setGrading(false)
    }
  }

  const chooseLayout = (l) => { setLayout(l); try { localStorage.setItem('skillforge.project.layout', l) } catch { /* not remembered */ } }
  const splitable = st.unlocked && !data.web && !data.notebook
  const toTop = () => (full ? mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' }) : window.scrollTo({ top: 0, behavior: 'smooth' }))
  const fullButton = (
    <button type="button" className="btn btn-ghost btn-sm proj-full-btn" onClick={() => setFull(true)} title="Only the brief and your work, filling the window">
      <Maximize2 size={14} /> Full screen
    </button>
  )
  const chooseMode = (m) => { setMode(m); setUploadErr(''); try { localStorage.setItem('skillforge.project.mode', m) } catch { /* not remembered */ } }
  const submitCode = async (files) => {
    setGrading(true); setGradeStep(0); setResult(null); setUploadErr('')
    try {
      const r = await api.submitProjectCode(topic, module, files)
      setResult(r)
      window.dispatchEvent(new Event('skillforge:progress'))
      if (r.module_newly_completed) celebrate(true)
      else if (r.passed) celebrate(false)
      load()
    } catch (e) {
      setUploadErr(e.message)
    } finally {
      setGrading(false)
    }
  }

  const skip = async () => {
    setSkipping(true); setUploadErr('')
    try {
      const r = await api.skipProject(topic, module)
      window.dispatchEvent(new Event('skillforge:progress'))
      navigate(r.next_module ? `/learn/${topic}/${r.next_module}` : `/learn/${topic}`)
    } catch (e) {
      setUploadErr(e.message); setSkipping(false); setConfirmSkip(false)
    }
  }

  const download = (name, content) => {
    const blob = new Blob([content], { type: 'text/plain' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = name.split('/').pop()
    a.click()
    URL.revokeObjectURL(a.href)
  }
  const starterFiles = Object.entries(data.starter_files || {})
  const downloadStarter = () => downloadFile(`/topics/${topic}/modules/${module}/project/starter`, `${module}-starter.zip`).catch((e) => setUploadErr(e.message))

  const byCat = data.criteria.reduce((acc, c) => { (acc[c.category] ||= []).push(c); return acc }, {})

  const nextSection = data.sections.find((s) => !s.passed)
  const lockedCard = (
      <div className="card empty-state">
        <div className="empty-icon locked"><Lock size={34} /></div>
        <h2>{data.module_locked ? 'Module locked — preview only' : 'Project locked'}</h2>
        <p className="muted">
          {data.module_locked
            ? <>Complete the previous module, then pass every section quiz here to unlock submissions. Until then you can read the brief and rubric below. <Link to={base}>Back to the module preview</Link></>
            : 'Pass every section quiz in this module to unlock the project. You can still read the brief below.'}
        </p>
        <div className="mini-steps-row">
          {data.sections.map((s) => <span key={s.slug} className={`mini-step ${s.passed ? 'done' : ''}`}>{s.passed ? <CheckCircle2 size={13} /> : <Lock size={12} />} {s.title}</span>)}
        </div>
        {!data.module_locked && nextSection && (
          <div className="row gap-sm locked-next">
            <Link className="btn btn-ghost" to={`${base}/${nextSection.slug}`}><BookOpen size={16} /> Read the lesson</Link>
            <Link className="btn btn-primary" to={`${base}/${nextSection.slug}/quiz`}>Go to the next quiz <ArrowRight size={16} /></Link>
          </div>
        )}
      </div>
  )
  const work = (
      <AnimatePresence mode="wait">
        {result ? (
          <Results key="res" r={result} onClose={() => { setResult(null); setFile(null) }} topic={topic} module={module} hints={result.hints || data.hints} />
        ) : data.web ? (
          <motion.div key="web" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <WebLab data={data} topic={topic} module={module} onSubmitted={(r) => {
              setResult(r)
              window.dispatchEvent(new Event('skillforge:progress'))
              if (r.module_newly_completed) celebrate(true)
              else if (r.passed) celebrate(false)
              toTop()
              load()
            }} />
          </motion.div>
        ) : data.notebook ? (
          <motion.div key="nb" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <Notebook data={data} topic={topic} module={module} onSubmitted={(r) => {
              setResult(r)
              window.dispatchEvent(new Event('skillforge:progress'))
              if (r.module_newly_completed) celebrate(true)
              else if (r.passed) celebrate(false)
              toTop()
              load()
            }} />
          </motion.div>
        ) : (
          <motion.section key="up" className="card upload-card" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            {grading ? (
              <div className="grading">
                <div className="grading-orb"><Loader2 size={42} className="spin" /></div>
                <h3>Grading your project…</h3>
                <div className="grading-steps">
                  {GRADING_STEPS.map((g, i) => (
                    <div key={g} className={`gstep ${i < gradeStep ? 'done' : i === gradeStep ? 'cur' : ''}`}>
                      {i < gradeStep ? <CheckCircle2 size={15} /> : <span className="gdot" />} {g}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <div className="seg submit-mode" role="tablist" aria-label="How to submit">
                  <button type="button" role="tab" aria-selected={mode === 'editor'} className={mode === 'editor' ? 'on' : ''} onClick={() => chooseMode('editor')}><Code2 size={14} /> Write code here</button>
                  <button type="button" role="tab" aria-selected={mode === 'upload'} className={mode === 'upload' ? 'on' : ''} onClick={() => chooseMode('upload')}><UploadCloud size={14} /> Upload a file</button>
                </div>
                {mode === 'editor' ? (
                  <>
                    <ProjectEditor data={data} topic={topic} module={module} onSubmit={submitCode} tall={full || layout === 'split'}
                      renderCheck={(r, close) => <PracticeCheck r={r} onClose={close} topic={topic} module={module} hints={data.hints} />} />
                    {uploadErr && <div className="form-error">{uploadErr}</div>}
                  </>
                ) : (
                <>
                <div
                  className={`dropzone ${drag ? 'drag' : ''} ${file ? 'has-file' : ''}`}
                  onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
                  onDragLeave={() => setDrag(false)}
                  onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]) }}
                  onClick={() => inputRef.current?.click()}
                >
                  <input ref={inputRef} type="file" accept={accept} hidden onChange={(e) => pick(e.target.files[0])} />
                  <UploadCloud size={44} />
                  {file ? (
                    <><strong>{file.name}</strong><span className="muted small">{(file.size / 1024).toFixed(1)} KB — click to choose another</span></>
                  ) : (
                    <><strong>Drop your {isZip ? '.zip' : data.entrypoint} here</strong><span className="muted small">or click to browse · {data.deliverable.replace(/`/g, '')}</span></>
                  )}
                </div>
                {uploadErr && <div className="form-error">{uploadErr}</div>}
                <button className="btn btn-primary btn-lg full" disabled={!file} onClick={submit}><FlaskConical size={18} /> Submit for grading</button>
                </>
                )}
                {st.skipped && (
                  <div className="skip-box deferred">
                    <Clock size={18} />
                    <div><strong>You chose to do this project later.</strong> The next module is already unlocked. Submit here
                      any time; passing it ({data.pass_mark}/100) completes this module.</div>
                  </div>
                )}
                {st.can_skip && (
                  <div className="skip-box">
                    <SkipForward size={18} />
                    <div className="grow">
                      <strong>Not ready to build it yet?</strong> Skip the project for now and keep learning. The next module
                      unlocks right away; this project stays here, marked <em>deferred</em>, until you come back and pass it.
                    </div>
                    {confirmSkip ? (
                      <div className="skip-actions">
                        <button className="btn btn-primary btn-sm" disabled={skipping} onClick={skip}>{skipping ? <Loader2 size={14} className="spin" /> : <SkipForward size={14} />} Yes, do it later</button>
                        <button className="btn btn-ghost btn-sm" disabled={skipping} onClick={() => setConfirmSkip(false)}>Cancel</button>
                      </div>
                    ) : (
                      <button className="btn btn-ghost btn-sm" onClick={() => setConfirmSkip(true)}><SkipForward size={14} /> Skip for now</button>
                    )}
                  </div>
                )}
              </>
            )}
          </motion.section>
        )}
      </AnimatePresence>
  )
  const info = (
    <>
        <div className="tabs big-tabs">
          <button className={tab === 'brief' ? 'on' : ''} onClick={() => setTab('brief')}><ScrollText size={16} /> Brief</button>
          <button className={tab === 'rubric' ? 'on' : ''} onClick={() => setTab('rubric')}><ListChecks size={16} /> Grading rubric</button>
          <button className={tab === 'history' ? 'on' : ''} onClick={() => setTab('history')}><History size={16} /> Submissions ({data.submissions.length})</button>
        </div>

        {tab === 'brief' && (
          <section className="card lesson">
            {full && data.summary && <p className="proj-summary">{data.summary}</p>}
            <Markdown className="lesson-md">{data.brief}</Markdown>
            {data.guide && <div className="project-guide"><Markdown className="lesson-md">{data.guide}</Markdown></div>}
            {data.has_sample_tests && <SampleTests topic={topic} module={module} />}
            {data.starter && (
              <>
                <div className="row between center-v"><h3>Starter code</h3>
                  <div className="row gap-sm">
                    {starterFiles.length > 0 && <button className="btn btn-ghost btn-sm" onClick={downloadStarter}><Download size={14} /> Download all (.zip)</button>}
                    <button className="btn btn-ghost btn-sm" onClick={() => download(data.entrypoint, data.starter)}>Download {data.entrypoint}</button>
                  </div>
                </div>
                <CodeBlock code={data.starter} lang={ext === "sh" ? "bash" : ext === "py" ? "python" : ext} title={data.entrypoint} />
              </>
            )}
            {starterFiles.length > 0 && (
              <>
                <h3>Starter files</h3>
                <p className="muted small">They are already in the editor. Working locally? Recreate them at exactly these paths — or use <strong>Download all (.zip)</strong> above.</p>
                {starterFiles.map(([path, content]) => (
                  <div key={path}>
                    <div className="row between center-v starter-file-head">
                      <code>{path}</code>
                      <button className="btn btn-ghost btn-sm" onClick={() => download(path, content)}>Download</button>
                    </div>
                    <CodeBlock code={content || "# (empty file)"} lang={(path.match(/\.([a-z]+)$/) || [null, "text"])[1].replace(/^sh$/, "bash").replace(/^py$/, "python")} title={path} />
                  </div>
                ))}
              </>
            )}
          </section>
        )}
        {tab === 'rubric' && (
          <section className="card rubric">
            {Object.entries(byCat).map(([cat, items]) => (
              <div key={cat} className="rubric-group">
                <h4>{cat}</h4>
                {items.map((c) => (
                  <div key={c.id} className="rubric-row">
                    <span className={`rubric-type t-${c.type}`}>{c.type === 'notebook' ? 'Notebook task' : c.type === 'web' ? 'Skills check' : c.type === 'http' ? 'HTTP test' : c.type === 'pytest' ? 'pytest' : c.type === 'unit' || c.type === 'vitest' ? 'Hidden tests' : c.type === 'mypy' ? 'mypy' : c.type === 'tsc' ? 'Type check' : 'Code check'}</span>
                    <span className="grow">{c.title}</span>
                    <span className="crit-pts">{c.points} pts</span>
                  </div>
                ))}
              </div>
            ))}
            <div className="rubric-total">Total <strong>100 pts</strong> · pass mark {data.pass_mark}</div>
          </section>
        )}
        {tab === 'history' && (
          <section className="card">
            {data.submissions.length === 0 && <p className="muted center pad">No submissions yet.</p>}
            {data.submissions.map((s) => (
              <div key={s.id} className="activity-row">
                <div className={`activity-icon ${s.passed ? 'ok' : 'bad'}`}>{s.passed ? <CheckCircle2 size={16} /> : <XCircle size={16} />}</div>
                <div className="grow">
                  <div className="activity-label">{s.filename}</div>
                  <div className="muted small">{new Date(s.created_at).toLocaleString()} · {s.criteria.filter((c) => c.passed).length}/{s.criteria.length} criteria passed</div>
                </div>
                <button className="btn btn-ghost btn-sm" onClick={() => { setResult(s); toTop() }}>View</button>
                <div className={`score-pill ${s.passed ? 'ok' : 'bad'}`}>{s.score}/100</div>
              </div>
            ))}
          </section>
        )}
    </>
  )

  // One element tree for every view (normal, side by side, stacked, full screen), so switching never resets the editor,
  // its output or a running app: the brief is the left pane and your work the right one; stacked, the work comes first.
  const split = full || (splitable && layout === 'split')
  const kind = data.notebook ? 'Notebook lab' : data.web ? 'Skills test' : 'Project'
  return (
    <Page className={`${splitable || full ? 'proj-page' : ''} ${full ? 'proj-full' : ''}`}>
      {full && (
        <header className="proj-ws-bar" style={{ '--mc': data.module.color }}>
          <span className="proj-ws-kind"><FlaskConical size={14} /> {kind}</span>
          <h1 className="proj-ws-title" title={data.summary}>{data.title}</h1>
          <span className="grow" />
          <span className="proj-ws-meta muted small">
            <span><ListChecks size={14} /> {data.criteria.length} criteria</span>
            <span><Trophy size={14} /> pass {data.pass_mark}/100</span>
            {st.best_score != null && <span className={`score-pill ${st.passed ? 'ok' : 'bad'}`} title="Your best score">best {st.best_score}</span>}
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFull(false)} title="Back to the normal page"><Minimize2 size={14} /> Exit full screen</button>
        </header>
      )}
      {!full && <Crumbs items={[{ label: data.topic.title, to: `/learn/${topic}` }, { label: `Module ${data.module.index}`, to: base }, { label: data.notebook ? 'Notebook' : data.web ? 'Skills test' : 'Project' }]} />}
      {!full && (
      <section className="project-hero card" style={{ '--mc': data.module.color }}>
        <div className="module-hero-glow" />
        <div className="module-icon"><FlaskConical size={34} /></div>
        <div className="grow">
          <p className="eyebrow">Module {data.module.index} {data.notebook ? 'notebook lab' : data.web ? 'HTML & CSS skills test' : 'capstone project'}</p>
          <h1 className="page-title">{data.title}</h1>
          <p className="lead">{data.summary}</p>
          <div className="hero-stats">
            <span><ListChecks size={15} /> {data.criteria.length} graded criteria</span>
            <span><Trophy size={15} /> Pass mark {data.pass_mark}/100</span>
            <span><FileCode2 size={15} /> {data.deliverable.replace(/`/g, '')}</span>
          </div>
        </div>
        {st.best_score != null && <ProgressRing percent={st.best_score} size={110} stroke={10} color={st.passed ? 'var(--ok)' : 'var(--bad)'} label={st.best_score} sub="best" />}
        <div className="proj-hero-actions">{fullButton}</div>
      </section>
      )}

      <div className="proj-work">
        {!full && splitable && (
          <div className="row center-v proj-layout-bar">
            <span className="muted small grow">{layout === 'split' ? 'The brief on the left, your code on the right — drag the divider to resize.' : 'The brief and rubric are below your code.'}</span>
            <div className="seg" role="group" aria-label="Layout">
              <button type="button" className={layout === 'split' ? 'on' : ''} aria-pressed={layout === 'split'} onClick={() => chooseLayout('split')}><Columns2 size={14} /> Side by side</button>
              <button type="button" className={layout === 'stacked' ? 'on' : ''} aria-pressed={layout === 'stacked'} onClick={() => chooseLayout('stacked')}><Rows2 size={14} /> Stacked</button>
            </div>
            {fullButton}
          </div>
        )}
        <SplitPane id="project" className="proj-split" stack={!split} initial={0.4} min={0.22} max={0.65} stackBelow={full ? 700 : 900} label="Resize the brief and the editor"
          left={<div className="proj-side">{info}</div>}
          right={<div className="proj-main" ref={mainRef}>{st.unlocked ? work : lockedCard}</div>} />
      </div>
    </Page>
  )
}

/** "Download sample tests": a zip with one real test from every hidden check, and how to run them locally. */
function SampleTests({ topic, module }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const get = async () => {
    setBusy(true); setError('')
    try { await downloadFile(`/topics/${topic}/modules/${module}/project/sample-tests`, `sample-tests-${module}.zip`) }
    catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return (
    <div className="sample-tests card">
      <FlaskConical size={22} />
      <div className="grow">
        <strong>Sample tests</strong>
        <p className="muted small">One real test from every hidden check, ready to run on your own machine (pytest or Vitest), plus
          the requests each API check sends. Passing them is a good sign — the grader runs more cases.</p>
        {error && <div className="form-error">{error}</div>}
      </div>
      <button type="button" className="btn btn-ghost" onClick={get} disabled={busy}>
        {busy ? <Loader2 size={16} className="spin" /> : <Download size={16} />} Download sample tests
      </button>
    </div>
  )
}
