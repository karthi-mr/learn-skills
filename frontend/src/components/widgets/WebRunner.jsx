// ```web-run lesson block: an editable HTML + CSS example with a live preview.
//
//   ```web-run
//   title: Optional title
//   height: 220            (preview height; it grows with the page up to a limit)
//   --- html
//   <h1>Hello</h1>
//   --- css
//   h1 { color: tomato; }
//   ```
import { useMemo, useState } from 'react'
import { CheckCircle2, Code2, Eye, Lightbulb, Paintbrush, RotateCcw, Target, XCircle } from 'lucide-react'
import CodeEditor from '../CodeEditor'
import EditorSettingsButton from '../EditorSettings'
import WebPreview, { previewNote } from '../WebPreview'
import SplitPane from '../SplitPane'
import Markdown from '../Markdown'
import { gradeWeb, parseBlock, parseCheck } from '../../lib/webRunner'
import { OpenInPlayground } from '../../playground/HandoffBanner'
import { useLocation } from 'react-router'

export function WebEditors({ html, css, onHtml, onCss, hasHtml = true, hasCss = true, minHeight = 120, onRun }) {
  const [tab, setTab] = useState(hasHtml ? 'html' : 'css')
  return (
    <div className="web-editors">
      <div className="web-tabs" role="tablist" aria-label="Code"
        onKeyDown={(e) => { if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && hasHtml && hasCss) { e.preventDefault(); setTab((t) => (t === 'html' ? 'css' : 'html')) } }}>
        {hasHtml && <button type="button" role="tab" aria-selected={tab === 'html'} tabIndex={tab === 'html' ? 0 : -1} className={tab === 'html' ? 'on' : ''} onClick={() => setTab('html')}><Code2 size={13} /> HTML</button>}
        {hasCss && <button type="button" role="tab" aria-selected={tab === 'css'} tabIndex={tab === 'css' || !hasHtml ? 0 : -1} className={tab === 'css' ? 'on' : ''} onClick={() => setTab('css')}><Paintbrush size={13} /> CSS</button>}
      </div>
      <div className="pg-editor web-editor">
        {tab === 'html'
          ? <CodeEditor key="html" value={html} onChange={onHtml} lang="html" tabSize={2} minHeight={minHeight} label="HTML" onRun={onRun} />
          : <CodeEditor key="css" value={css} onChange={onCss} lang="css" tabSize={2} minHeight={minHeight} label="CSS" onRun={onRun} />}
      </div>
    </div>
  )
}

export default function WebRunner({ source }) {
  const { meta, parts } = useMemo(() => parseBlock(source), [source])
  const start = { html: parts.html ?? '', css: parts.css ?? '' }
  const [html, setHtml] = useState(start.html)
  const [css, setCss] = useState(start.css)
  const [note, setNote] = useState('')
  const changed = html !== start.html || css !== start.css
  return (
    <div className="card web-run">
      <div className="web-run-head">
        <span className="sc-badge"><Eye size={14} /> Live HTML &amp; CSS</span>
        <strong className="grow">{meta.title || ''}</strong>
        {changed && <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setHtml(start.html); setCss(start.css) }}><RotateCcw size={12} /> Reset</button>}
        <OpenInPlayground tab="web" payload={{ html, css }} />
        <EditorSettingsButton compact />
      </div>
      <SplitPane id="web-lesson" stackBelow={620} label="Resize the code and preview"
        left={<WebEditors html={html} css={css} onHtml={setHtml} onCss={setCss} hasHtml={parts.html !== undefined} hasCss={parts.css !== undefined || parts.html === undefined} />}
        right={(
          <div className="web-run-out">
            <WebPreview html={html} css={css} autoHeight height={Number(meta.height) || 180} maxHeight={Number(meta.height) ? Math.max(Number(meta.height), 420) : 420} onEvent={(m) => setNote(previewNote(m))} newTab />
            {note && <p className="muted small web-note">{note}</p>}
          </div>
        )} />
      <p className="muted small web-run-tip">Edit the code — the preview updates as you type.</p>
    </div>
  )
}

// ```web-challenge lesson block: a task checked automatically in the preview.
//
//   ```web-challenge
//   title: Style the button
//   task: Make the **button** have a green background and white text.
//   hint: background-color and color
//   --- html
//   <button class="buy">Buy now</button>
//   --- css
//   .buy { }
//   --- checks
//   sameColor(css('.buy', 'color'), 'white') :: The text should be white
//   @375 rect('.buy').width <= 375 :: …
//   --- solution-css
//   .buy { background: green; color: white; }
//   ```
export function WebChallenge({ source }) {
  const { meta, parts } = useMemo(() => parseBlock(source), [source])
  const { pathname } = useLocation()
  const key = `skillforge.webchallenge.${pathname}.${meta.title}`
  const saved = useMemo(() => { try { return JSON.parse(localStorage.getItem(key) || 'null') } catch { return null } }, [key])
  const start = { html: parts.html ?? '', css: parts.css ?? '' }
  const [html, setHtml] = useState(saved?.html ?? start.html)
  const [css, setCss] = useState(saved?.css ?? start.css)
  const [solved, setSolved] = useState(!!saved?.solved)
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [tries, setTries] = useState(0)
  const [showHint, setShowHint] = useState(false)
  const [note, setNote] = useState('')
  const checks = useMemo(() => (parts.checks || '').split('\n').filter((l) => l.trim()).map(parseCheck), [parts.checks])
  const remember = (next) => { try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* not remembered */ } }

  const check = async () => {
    setBusy(true)
    const r = await gradeWeb({ html, css, checks })
    setBusy(false); setResult(r); setTries((t) => t + 1)
    if (r.ok) setSolved(true)
    remember({ html, css, solved: solved || r.ok })
  }
  const edit = (setter, field) => (v) => { setter(v); setResult(null); remember({ html, css, [field]: v, solved }) }
  const showSolution = () => {
    if (parts['solution-html'] !== undefined) setHtml(parts['solution-html'])
    if (parts['solution-css'] !== undefined) setCss(parts['solution-css'])
    setResult(null)
  }
  return (
    <div className={`card sheet-challenge web-challenge ${solved ? 'done' : ''}`}>
      <div className="sc-head">
        <span className="sc-badge"><Target size={14} /> HTML &amp; CSS challenge</span>
        <strong className="grow">{meta.title}</strong>
        {solved && <span className="sc-solved"><CheckCircle2 size={14} /> Solved</span>}
        <OpenInPlayground tab="web" payload={{ html, css }} />
        <EditorSettingsButton compact />
      </div>
      <div className="sc-task"><Markdown className="inline-md">{meta.task || ''}</Markdown></div>
      <SplitPane id="web-lesson" stackBelow={620} label="Resize the code and preview"
        left={<WebEditors html={html} css={css} onHtml={edit(setHtml, 'html')} onCss={edit(setCss, 'css')} hasHtml={parts.html !== undefined} hasCss={parts.css !== undefined} onRun={check} />}
        right={(
          <div className="web-run-out">
            <WebPreview html={html} css={css} autoHeight height={Number(meta.height) || 180} maxHeight={420} onEvent={(m) => setNote(previewNote(m))} newTab />
            {note && <p className="muted small web-note">{note}</p>}
          </div>
        )} />
      <div className="web-check-bar">
        <button type="button" className="btn btn-primary btn-sm" onClick={check} disabled={busy}>{busy ? 'Checking…' : 'Check my page'}</button>
        <span className="muted small">{checks.length} automatic check{checks.length === 1 ? '' : 's'}{checks.some((c) => c.width) ? ', some at phone or tablet width' : ''} · ⌘/Ctrl + Enter</span>
      </div>
      {result && <CheckList items={result.items} />}
      {result?.ok && <div className="sc-done">🎉 All {result.total} checks pass.</div>}
      <div className="sc-help">
        {meta.hint && <button type="button" className="btn btn-ghost btn-xs" onClick={() => setShowHint((v) => !v)}><Lightbulb size={13} /> Hint</button>}
        {(tries > 0 || solved) && (parts['solution-html'] !== undefined || parts['solution-css'] !== undefined) && (
          <button type="button" className="btn btn-ghost btn-xs" onClick={showSolution}><Eye size={13} /> Show a solution</button>
        )}
      </div>
      {showHint && <p className="sc-hint small"><Lightbulb size={13} /> {meta.hint}</p>}
    </div>
  )
}

export function CheckList({ items }) {
  return (
    <ul className="sc-results">
      {items.map((r, i) => (
        <li key={i} className={r.ok ? 'ok' : 'bad'}>
          {r.ok ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
          <span className="grow">{r.message}{r.width ? <span className="muted"> · at {r.width}px wide</span> : null}</span>
        </li>
      ))}
    </ul>
  )
}
