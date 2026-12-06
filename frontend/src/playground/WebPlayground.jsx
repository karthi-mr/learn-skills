// Playground → HTML & CSS: two editors and a live preview, with Mobile / Tablet / Laptop widths to test
// responsive layouts. Runs in the sandboxed web runner (scripts don't run; links and forms stay in the preview).
// Saved in this browser; lessons can open their examples here; Share sends a copy; Download saves one .html file.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Code2, Download, Monitor, Paintbrush, Plus, Smartphone, Tablet, Maximize } from 'lucide-react'
import CodeEditor from '../components/CodeEditor'
import WebPreview, { previewNote } from '../components/WebPreview'
import { HandoffBanner, useHandoff } from './HandoffBanner'
import { confirmDialog } from '../components/Dialog'
import SplitPane from '../components/SplitPane'
import { toHtmlFile } from '../lib/webRunner'
import { BLANK, WEB_EXAMPLES } from './web-examples'
import EditorSettingsButton from '../components/EditorSettings'
import FocusView, { FocusButton, useFocusShortcut } from './FocusView'

const STORE = 'skillforge.playground.web'
const loadSaved = () => { try { const s = JSON.parse(localStorage.getItem(STORE) || 'null'); return s && typeof s.html === 'string' ? s : null } catch { return null } }
const DEVICE_BUTTONS = [
  ['fit', 'Fit', Maximize], ['mobile', 'Mobile · 375', Smartphone], ['tablet', 'Tablet · 768', Tablet], ['laptop', 'Laptop · 1280', Monitor],
]

export default function WebPlayground({ onShareData }) {
  const stored = useMemo(loadSaved, [])
  const { handoff, backup, close } = useHandoff('web', stored)
  const first = (() => {
    const base = stored || BLANK
    const p = handoff?.payload
    if (!p) return base
    return { html: p.html ?? base.html, css: p.css ?? (p.html != null ? '' : base.css) }
  })()
  const [html, setHtml] = useState(first.html)
  const [css, setCss] = useState(first.css)
  const [device, setDevice] = useState(() => { try { return localStorage.getItem(`${STORE}.device`) || 'fit' } catch { return 'fit' } })
  const [note, setNote] = useState('')
  const [layout, setLayout] = useState('split')       // 'split' (editors left, preview right) | 'stack'
  const [focus, setFocus] = useState(false)
  const anchor = useRef(null)
  useFocusShortcut(anchor, focus, () => setFocus((f) => !f))

  useEffect(() => { try { localStorage.setItem(STORE, JSON.stringify({ html, css })) } catch { /* not remembered */ } }, [html, css])
  useEffect(() => { try { localStorage.setItem(`${STORE}.device`, device) } catch { /* not remembered */ } }, [device])
  useEffect(() => { onShareData?.(() => ({ html, css })) })
  useEffect(() => { if (!note) return undefined; const t = setTimeout(() => setNote(''), 6000); return () => clearTimeout(t) }, [note])

  const replace = async (next, title) => {
    const changed = html !== (stored?.html ?? BLANK.html) || css !== (stored?.css ?? BLANK.css)
    if ((html.trim() || css.trim()) && changed && !await confirmDialog({ title, message: 'It replaces the HTML and CSS in the editors. Download your page first if you want to keep it.', confirmLabel: 'Replace' })) return
    setHtml(next.html); setCss(next.css)
  }
  const download = () => {
    const blob = new Blob([toHtmlFile(html, css)], { type: 'text/html' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'my-page.html'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  const devices = (compact) => (
    <div className="wp-devices" role="group" aria-label="Preview width">
      {DEVICE_BUTTONS.map(([id, label, Icon]) => (
        <button key={id} type="button" className={device === id ? 'on' : ''} aria-pressed={device === id} onClick={() => setDevice(id)} title={label}><Icon size={14} />{!compact && <span> {label}</span>}</button>
      ))}
    </div>
  )

  if (focus) {
    return (
      <div className="pg-lang wp" ref={anchor}>
        <div className="pgf-placeholder card">
          <span className="muted">Focus view is on.</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFocus(false)}>Leave focus view</button>
        </div>
        <FocusView anchor={anchor} onClose={() => setFocus(false)} label="HTML and CSS focus view" kind="web" defaultShare={0.45}
          head={(
            <>
              <span className="pg-badge"><Code2 size={14} /> index.html + style.css</span>
              <span className="muted small">The preview updates as you type</span>
              <span className="grow" />
              <span className="muted small pgf-hint">⌘/Ctrl + Shift + F leaves</span>
              <button type="button" className="icon-btn" onClick={download} title="Download as one .html file" aria-label="Download as an .html file"><Download size={15} /></button>
              <EditorSettingsButton compact />
              <FocusButton on onToggle={() => setFocus(false)} />
            </>
          )}
          editor={(
            <div className="pgf-two">
              <section className="pgf-pane" aria-label="HTML">
                <div className="pgf-label"><Code2 size={13} /> HTML</div>
                <div className="pgf-pane-editor"><CodeEditor value={html} onChange={setHtml} lang="html" tabSize={2} minHeight={120} label="HTML" /></div>
              </section>
              <section className="pgf-pane" aria-label="CSS">
                <div className="pgf-label"><Paintbrush size={13} /> CSS</div>
                <div className="pgf-pane-editor"><CodeEditor value={css} onChange={setCss} lang="css" tabSize={2} minHeight={120} label="CSS" /></div>
              </section>
            </div>
          )}
          dock={(
            <section className="pgf-pane pgf-out pgf-preview" aria-label="Preview">
              <div className="pgf-label">Preview <span className="grow" />{devices(true)}</div>
              <div className="pgf-frame-box">
                <WebPreview html={html} css={css} device={device} height={480} onEvent={(m) => setNote(previewNote(m))} newTab />
              </div>
              {note && <p className="muted small web-note pgf-note">{note}</p>}
            </section>
          )} />
      </div>
    )
  }

  return (
    <div className="pg-lang wp" ref={anchor}>
      <HandoffBanner info={handoff} onClose={close} onRestore={backup?.html != null ? () => { setHtml(backup.html); setCss(backup.css ?? '') } : null} />
      <p className="muted small pg-note">
        Write HTML on the left and CSS below it — the preview updates as you type. Switch the preview to Mobile, Tablet
        or Laptop width to test responsive layouts. Scripts don't run here (this is for HTML &amp; CSS); links and forms
        show what they would do instead of leaving the page. Your page is saved in this browser.
      </p>
      <div className="pg-examples">
        <button type="button" className="chip-btn snb-blank" onClick={() => replace(BLANK, 'Start a new page?')}><Plus size={13} /> New page</button>
        <span className="muted small">Examples:</span>
        {WEB_EXAMPLES.map((ex) => <button key={ex.id} type="button" className="chip-btn" onClick={() => replace(ex, `Open the “${ex.label}” example?`)}>{ex.label}</button>)}
      </div>
      {layout === 'split' ? (
        <SplitPane id="web-playground" initial={0.46} min={0.25} max={0.75} stackBelow={860} className="wp-split" label="Resize the code and preview"
          left={(
        <div className="wp-editors">
          <section className="card wp-pane">
            <div className="wp-pane-head"><Code2 size={14} /> <strong>HTML</strong><span className="grow" /><span className="muted small">{html.split('\n').length} lines</span><EditorSettingsButton compact /><FocusButton on={false} onToggle={() => setFocus(true)} /></div>
            <div className="pg-editor"><CodeEditor value={html} onChange={setHtml} lang="html" tabSize={2} minHeight={layout === 'split' ? 260 : 200} label="HTML" /></div>
          </section>
          <section className="card wp-pane">
            <div className="wp-pane-head"><Paintbrush size={14} /> <strong>CSS</strong><span className="grow" /><span className="muted small">{css.split('\n').length} lines</span></div>
            <div className="pg-editor"><CodeEditor value={css} onChange={setCss} lang="css" tabSize={2} minHeight={layout === 'split' ? 220 : 180} label="CSS" /></div>
          </section>
        </div>
          )}
          right={(
        <section className="card wp-pane wp-out">
          <div className="wp-pane-head">
            <strong>Preview</strong>
            <div className="wp-devices" role="group" aria-label="Preview width">
              {DEVICE_BUTTONS.map(([id, label, Icon]) => (
                <button key={id} type="button" className={device === id ? 'on' : ''} aria-pressed={device === id} onClick={() => setDevice(id)} title={label}><Icon size={14} /> <span>{label}</span></button>
              ))}
            </div>
            <span className="grow" />
            <button type="button" className="btn btn-ghost btn-xs" onClick={() => setLayout((l) => (l === 'split' ? 'stack' : 'split'))} title="Preview beside or below the code">{layout === 'split' ? 'Preview below' : 'Preview beside'}</button>
            <button type="button" className="icon-btn" onClick={download} title="Download as one .html file" aria-label="Download as an .html file"><Download size={15} /></button>
          </div>
          <WebPreview html={html} css={css} device={device} height={layout === 'split' ? 560 : 480} onEvent={(m) => setNote(previewNote(m))} newTab />
          {note && <p className="muted small web-note">{note}</p>}
        </section>
          )} />
      ) : (
        <div className="wp-grid stack">
        <div className="wp-editors">
          <section className="card wp-pane">
            <div className="wp-pane-head"><Code2 size={14} /> <strong>HTML</strong><span className="grow" /><span className="muted small">{html.split('\n').length} lines</span><EditorSettingsButton compact /><FocusButton on={false} onToggle={() => setFocus(true)} /></div>
            <div className="pg-editor"><CodeEditor value={html} onChange={setHtml} lang="html" tabSize={2} minHeight={layout === 'split' ? 260 : 200} label="HTML" /></div>
          </section>
          <section className="card wp-pane">
            <div className="wp-pane-head"><Paintbrush size={14} /> <strong>CSS</strong><span className="grow" /><span className="muted small">{css.split('\n').length} lines</span></div>
            <div className="pg-editor"><CodeEditor value={css} onChange={setCss} lang="css" tabSize={2} minHeight={layout === 'split' ? 220 : 180} label="CSS" /></div>
          </section>
        </div>
        <section className="card wp-pane wp-out">
          <div className="wp-pane-head">
            <strong>Preview</strong>
            <div className="wp-devices" role="group" aria-label="Preview width">
              {DEVICE_BUTTONS.map(([id, label, Icon]) => (
                <button key={id} type="button" className={device === id ? 'on' : ''} aria-pressed={device === id} onClick={() => setDevice(id)} title={label}><Icon size={14} /> <span>{label}</span></button>
              ))}
            </div>
            <span className="grow" />
            <button type="button" className="btn btn-ghost btn-xs" onClick={() => setLayout((l) => (l === 'split' ? 'stack' : 'split'))} title="Preview beside or below the code">{layout === 'split' ? 'Preview below' : 'Preview beside'}</button>
            <button type="button" className="icon-btn" onClick={download} title="Download as one .html file" aria-label="Download as an .html file"><Download size={15} /></button>
          </div>
          <WebPreview html={html} css={css} device={device} height={layout === 'split' ? 560 : 480} onEvent={(m) => setNote(previewNote(m))} newTab />
          {note && <p className="muted small web-note">{note}</p>}
        </section>
        </div>
      )}
    </div>
  )
}
