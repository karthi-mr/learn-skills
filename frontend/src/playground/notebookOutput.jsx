// A notebook cell's outputs, in the order the kernel produced them (like Jupyter): printed text (stdout, and stderr
// in red), display() calls, the cell's result (Out[n]), charts, DataFrames as tables, Markdown, HTML and the error
// with its full traceback. HTML runs in a sandboxed frame with no scripts, so it can't touch the page.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Loader2 } from 'lucide-react'
import Markdown from '../components/Markdown'
import { Output } from '../components/Notebook'

export default function NotebookOutput({ out, running }) {
  if (running) return <div className="nb-out running"><Loader2 size={14} className="spin" /> Running…</div>
  if (!out) return null
  if (!Array.isArray(out.outputs)) return <Output out={out} />          // a result from before rich outputs
  const items = out.outputs
  if (out.pending && !items.length) return null                        // paused in input() before printing anything
  if (!items.length) return out.error ? <div className="nb-out"><pre className="nb-error">{out.error}</pre></div> : <div className="nb-out"><span className="muted small">✓ ran with no output</span></div>
  return (
    <div className="nb-out nb-rich">
      {items.map((o, i) => <OutputItem key={i} o={o} />)}
    </div>
  )
}

function OutputItem({ o }) {
  if (o.type === 'stream') return <pre className={o.name === 'stderr' ? 'nb-stderr' : 'nb-stdout'}>{o.text}</pre>
  if (o.type === 'error') return <Traceback o={o} />
  const body = o.table ? <DataTable t={o.table} />
    : o.png ? <img className="nb-figure" src={`data:image/png;base64,${o.png}`} alt="Output figure" style={o.width ? { width: o.width } : undefined} />
      : o.markdown != null ? <Markdown className="nb-md-out">{o.markdown}</Markdown>
        : o.html != null ? <HtmlFrame html={o.html} />
          : <pre className={o.help ? 'nb-help' : 'nb-display'}>{o.text}</pre>
  if (o.type === 'result') {
    return (
      <div className="nb-result">
        <span className="nb-out-prompt" aria-label={`Output ${o.count}`}>Out[{o.count}]:</span>
        <div className="nb-result-body">{body}</div>
      </div>
    )
  }
  return <div className="nb-display-item">{body}</div>
}

/** The error: its last line always, the frames (Cell In[3], line 2 …) one click away when there are any. */
function Traceback({ o }) {
  const tb = o.traceback || `${o.ename}: ${o.evalue}`
  const short = o.evalue ? `${o.ename}: ${o.evalue}` : o.ename
  const long = tb.trim() !== short.trim() && tb.includes('\n')
  const [open, setOpen] = useState(true)
  if (!long) return <pre className="nb-error">{tb}</pre>
  return (
    <div className="nb-tb">
      <button type="button" className="nb-tb-head" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}<strong>{o.ename}</strong>
        {!open && <span className="nb-tb-msg">{o.evalue}</span>}
      </button>
      {open && (
        <pre className="nb-error nb-tb-body">
          {tb.split('\n').map((line, i) => (
            <span key={i} className={/^-{4}> /.test(line) ? 'nb-tb-here' : /^(Cell In\[|File )/.test(line.trim()) ? 'nb-tb-where' : /^-{20,}$/.test(line) ? 'nb-tb-rule' : undefined}>{line}{'\n'}</span>
          ))}
        </pre>
      )}
    </div>
  )
}

/** A pandas DataFrame, as Jupyter shows it: index, columns, a … row when it's long, and its shape. */
export function DataTable({ t }) {
  return (
    <div className="nb-table-wrap">
      <table className="nb-table">
        <thead>
          <tr>
            <th className="nb-idx">{t.index_name || ''}</th>
            {t.columns.map((c, j) => (
              <th key={j} title={t.dtypes?.[j]}>{t.col_gap === j ? <><span className="nb-gap">…</span> {c}</> : c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {t.rows.map((row, i) => (row == null
            ? <tr key={i} className="nb-ellipsis"><th className="nb-idx">…</th>{t.columns.map((_, j) => <td key={j}>…</td>)}</tr>
            : (
              <tr key={i}>
                <th className="nb-idx">{t.index[i]}</th>
                {row.map((v, j) => <td key={j} className={/^-?[\d.,e+-]+$|^NaN$/.test(v) ? 'num' : undefined}>{v}</td>)}
              </tr>
            )))}
        </tbody>
      </table>
      <div className="nb-table-shape muted small">{t.shape[0].toLocaleString()} rows × {t.shape[1]} columns</div>
    </div>
  )
}

/** HTML output (display(HTML(…)), objects with _repr_html_) in a frame that can't run scripts or reach the page. */
function HtmlFrame({ html }) {
  const ref = useRef(null)
  const [height, setHeight] = useState(60)
  const doc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<style>body{margin:0;font:14px/1.5 system-ui,sans-serif;color:#1b1f33;background:transparent}table{border-collapse:collapse}td,th{border:1px solid #d6dbef;padding:3px 8px}
@media (prefers-color-scheme: dark){body{color:#e9ecff}td,th{border-color:#2c355c}}</style></head><body>${html}</body></html>`
  useLayoutEffect(() => {
    const frame = ref.current
    if (!frame) return undefined
    const measure = () => { try { const h = frame.contentDocument?.documentElement?.scrollHeight; if (h) setHeight(Math.min(h + 4, 600)) } catch { /* not readable */ } }
    frame.addEventListener('load', measure)
    return () => frame.removeEventListener('load', measure)
  }, [html])
  // allow-same-origin (no allow-scripts) only lets this page measure the frame's height; nothing in it can run
  return <iframe ref={ref} className="nb-html" title="HTML output" sandbox="allow-same-origin" srcDoc={doc} style={{ height }} />
}

/** input() in a cell: the prompt and a box under the cell, like Jupyter. Enter sends, Esc stops the cell. */
export function InputPrompt({ prompt, password, onSubmit, onCancel }) {
  const [value, setValue] = useState('')
  const ref = useRef(null)
  useEffect(() => { ref.current?.focus({ preventScroll: false }) }, [])
  return (
    <form className="nb-input" onSubmit={(e) => { e.preventDefault(); onSubmit(value) }}>
      {prompt && <span className="nb-input-prompt">{prompt}</span>}
      <input ref={ref} type={password ? 'password' : 'text'} value={value} onChange={(e) => setValue(e.target.value)}
        aria-label={prompt ? `Answer: ${prompt}` : 'Answer for input()'} autoComplete="off" spellCheck={false}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel() } }} />
      <span className="nb-input-hint muted small">Enter sends · Esc stops the cell</span>
    </form>
  )
}
