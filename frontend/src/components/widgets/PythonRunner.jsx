// Runnable lesson code: ```python-run, ```bash-run, ```ts-run, ```js-run and ```mongo-run (mongosh) blocks.
//
// A ```js-run block can carry a page for DOM lessons — the script then runs against it (document, events,
// localStorage) and the page as it looks afterwards is shown under the output:
//
//   ```js-run
//   --- html
//   <ul id="list"></ul>
//   --- js
//   document.querySelector('#list').append(Object.assign(document.createElement('li'), { textContent: 'Hi' }))
//   ```
import { lazy, Suspense, useMemo, useState } from 'react'
import CodeEditor from '../CodeEditor'
import { runProblems } from '../../lib/problems'
import EditorSettingsButton from '../EditorSettings'
import WebPreview from '../WebPreview'
import { motion } from 'framer-motion'
import { CheckCircle2, Code2, FileCode2, Footprints, Loader2, Play, RotateCcw, SquareTerminal, XCircle } from 'lucide-react'
import { api } from '../../api'
import { OpenInPlayground } from '../../playground/HandoffBanner'

const Visualizer = lazy(() => import('./Visualizer'))

const LABEL = { bash: 'Run in bash', typescript: 'Run TypeScript', javascript: 'Run JavaScript', python: 'Run Python', mongodb: 'Run in mongosh' }
const EMPTY = { bash: '(no output — try echo)', typescript: '(no output — try console.log())', javascript: '(no output — try console.log())', python: '(no output — try print())', mongodb: '(no output)' }

/** Split a ```js-run block into its page and script (`--- html` / `--- js`); plain blocks are all script. */
export function splitDomBlock(source) {
  const m = /^--- html\s*\n([\s\S]*?)\n--- js\s*\n([\s\S]*)$/.exec(source)
  return m ? { html: m[1], code: m[2] } : { html: null, code: source }
}

export default function PythonRunner({ source, lang = 'python' }) {
  const isShell = lang === 'bash'
  const isTs = lang === 'typescript'
  const isJs = lang === 'javascript'
  const isMongo = lang === 'mongodb'
  const initial = useMemo(() => (isJs ? splitDomBlock(source) : { html: null, code: source }), [isJs, source])
  const [code, setCode] = useState(initial.code)
  const [html, setHtml] = useState(initial.html)
  const [tab, setTab] = useState('js')
  const [result, setResult] = useState(null)
  const problems = useMemo(() => runProblems(lang, result), [lang, result])
  const [running, setRunning] = useState(false)
  const [visualizing, setVisualizing] = useState(false)
  const hasPage = initial.html != null

  const run = async () => {
    setRunning(true)
    try {
      setResult(await (isShell ? api.runShell(code) : isMongo ? api.runMongo(code) : isTs ? api.runTypeScript(code)
        : isJs ? api.runJavaScript(code, '', hasPage ? html : null) : api.runPython(code)))
    } catch (e) {
      setResult({ stdout: '', stderr: e.message, exit_code: -1, duration_ms: 0 })
    } finally {
      setRunning(false)
    }
  }

  const ok = result && result.exit_code === 0
  return (
    <div className="playground pyrun">
      <div className="pg-head">
        <span className="pg-badge">{isTs || isJs ? <FileCode2 size={14} /> : <SquareTerminal size={14} />} {LABEL[lang]}</span>
        {!hasPage && <OpenInPlayground lang={lang} code={code} />}
        <span className="muted small">Edit the code and press Run (⌘/Ctrl + Enter)</span>
        <button className="icon-btn" onClick={() => { setCode(initial.code); setHtml(initial.html); setResult(null) }} title="Reset"><RotateCcw size={16} /></button>
        <EditorSettingsButton compact />
      </div>
      {hasPage && (
        <div className="web-tabs" role="tablist" aria-label="Code">
          <button type="button" role="tab" aria-selected={tab === 'js'} className={tab === 'js' ? 'on' : ''} onClick={() => setTab('js')}><FileCode2 size={13} /> script.js</button>
          <button type="button" role="tab" aria-selected={tab === 'html'} className={tab === 'html' ? 'on' : ''} onClick={() => setTab('html')}><Code2 size={13} /> page.html</button>
        </div>
      )}
      <div className="pg-editor">
        {hasPage && tab === 'html'
          ? <CodeEditor key="html" value={html} onChange={setHtml} lang="html" tabSize={2} onRun={run} label="Page HTML" />
          : <CodeEditor key="code" value={code} onChange={setCode} lang={lang} tabSize={isShell || isTs || isJs || isMongo ? 2 : 4} onRun={run} problems={problems} />}
      </div>
      <div className="pyrun-bar">
        <button className="btn btn-run" onClick={run} disabled={running}>
          {running ? <Loader2 size={16} className="spin" /> : <Play size={16} />} Run
        </button>
        {!hasPage && (                                 /* a script that runs against a page (jsdom) isn't stepped */
          <button type="button" className="btn btn-ghost" onClick={() => setVisualizing((v) => !v)} aria-pressed={visualizing}
            title={isMongo ? 'Run the commands one at a time and see every document after each' : 'Run the code one line at a time and see the variables and objects'}>
            <Footprints size={16} /> {visualizing ? 'Hide steps' : 'Visualize'}
          </button>
        )}
        {result && (
          <span className={`status ${ok ? 's-good' : 's-bad'}`}>
            {ok ? '✓ finished' : `✗ exit code ${result.exit_code}`} · {result.duration_ms} ms
          </span>
        )}
        {result && isTs && result.type_errors && (
          <span className={`status ${result.type_errors.length ? 's-bad' : 's-good'}`}>
            {result.type_errors.length ? `${result.type_errors.length} type error${result.type_errors.length === 1 ? '' : 's'}` : 'tsc --strict ✓'}
          </span>
        )}
      </div>
      {visualizing && (
        <Suspense fallback={<div className="viz-loading muted"><Loader2 size={16} className="spin" /> Loading…</div>}>
          <Visualizer key={code} code={code} language={lang} onClose={() => setVisualizing(false)} />
        </Suspense>
      )}
      {result && (
        <motion.div className="pyrun-out" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
          {isTs && result.type_errors && (
            <div className={`ts-check ${result.type_errors.length ? 'bad' : 'ok'}`}>
              <div className="ts-check-head">
                {result.type_errors.length ? <XCircle size={15} /> : <CheckCircle2 size={15} />}
                {result.type_errors.length
                  ? <> Type checker found {result.type_errors.length} error{result.type_errors.length === 1 ? '' : 's'} <span className="muted small">(the code still ran — types are erased at runtime)</span></>
                  : <> Type check passed (tsc --strict)</>}
              </div>
              {result.type_errors.map((e, i) => (
                <div key={i} className="ts-error"><code>line {e.line}:{e.col}</code> <code className="ts-code">{e.code}</code> <span>{e.message}</span></div>
              ))}
            </div>
          )}
          {(isTs || hasPage) && (result.stdout || result.stderr) && <div className="ts-out-label muted small">Console output</div>}
          {result.stdout && <pre className="out">{result.stdout}</pre>}
          {result.stderr && <pre className="err">{result.stderr}</pre>}
          {!result.stdout && !result.stderr && !hasPage && <pre className="out muted">{EMPTY[lang]}</pre>}
          {hasPage && result.page != null && (
            <div className="dom-after">
              <div className="ts-out-label muted small">The page after your script ran</div>
              <WebPreview html={result.page} css="" autoHeight height={120} maxHeight={360} title="The page after the script ran" />
            </div>
          )}
        </motion.div>
      )}
    </div>
  )
}
