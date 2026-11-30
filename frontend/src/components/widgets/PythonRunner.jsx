import { useMemo, useState } from 'react'
import CodeEditor from '../CodeEditor'
import { runProblems } from '../../lib/problems'
import EditorSettingsButton from '../EditorSettings'
import { motion } from 'framer-motion'
import { CheckCircle2, FileCode2, Loader2, Play, RotateCcw, SquareTerminal, XCircle } from 'lucide-react'
import { api } from '../../api'
import { OpenInPlayground } from '../../playground/HandoffBanner'

export default function PythonRunner({ source, lang = 'python' }) {
  const isShell = lang === 'bash'
  const isTs = lang === 'typescript'
  const [code, setCode] = useState(source)
  const [result, setResult] = useState(null)
  const problems = useMemo(() => runProblems(isShell ? 'bash' : isTs ? 'typescript' : 'python', result), [isShell, isTs, result])
  const [running, setRunning] = useState(false)

  const run = async () => {
    setRunning(true)
    try {
      setResult(await (isShell ? api.runShell(code) : isTs ? api.runTypeScript(code) : api.runPython(code)))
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
        <span className="pg-badge">{isTs ? <FileCode2 size={14} /> : <SquareTerminal size={14} />} {isShell ? 'Run in bash' : isTs ? 'Run TypeScript' : 'Run Python'}</span>
        <OpenInPlayground lang={lang} code={code} />
        <span className="muted small">Edit the code and press Run (⌘/Ctrl + Enter)</span>
        <button className="icon-btn" onClick={() => { setCode(source); setResult(null) }} title="Reset"><RotateCcw size={16} /></button>
        <EditorSettingsButton compact />
      </div>
      <div className="pg-editor">
        <CodeEditor value={code} onChange={setCode} lang={isShell ? 'bash' : isTs ? 'typescript' : 'python'}
          tabSize={isShell || isTs ? 2 : 4} onRun={run} problems={problems} />
      </div>
      <div className="pyrun-bar">
        <button className="btn btn-run" onClick={run} disabled={running}>
          {running ? <Loader2 size={16} className="spin" /> : <Play size={16} />} Run
        </button>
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
          {isTs && (result.stdout || result.stderr) && <div className="ts-out-label muted small">Console output</div>}
          {result.stdout && <pre className="out">{result.stdout}</pre>}
          {result.stderr && <pre className="err">{result.stderr}</pre>}
          {!result.stdout && !result.stderr && <pre className="out muted">{isShell ? '(no output — try echo)' : isTs ? '(no output — try console.log())' : '(no output — try print())'}</pre>}
        </motion.div>
      )}
    </div>
  )
}
