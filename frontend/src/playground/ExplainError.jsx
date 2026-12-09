// "Explain this error": asks the server (which asks Claude) to explain a failed run in plain words.
// Shown only when the site has it turned on (an Anthropic API key on the server).
import { Suspense, lazy, useEffect, useState } from 'react'
import { Loader2, Sparkles, X } from 'lucide-react'
import { api } from '../api'

const Markdown = lazy(() => import('../components/Markdown'))
const EXPLAINABLE = new Set(['python', 'javascript', 'typescript', 'bash'])

let statusPromise = null
const explainEnabled = () => {
  statusPromise ??= api.explainStatus().then((r) => !!r.enabled).catch(() => { statusPromise = null; return false })
  return statusPromise
}

export function errorText(out) {
  if (!out || out.exit_code === 0 && !(out.type_errors || []).length) return ''
  const typeErrors = (out.type_errors || []).map((e) => `${e.file || ''} line ${e.line}:${e.col} ${e.code} ${e.message}`.trim())
  return [...typeErrors, out.stderr || ''].filter(Boolean).join('\n').trim()
}

export default function ExplainError({ lang, out, getFiles }) {
  const [enabled, setEnabled] = useState(false)
  const [state, setState] = useState(null)   // null | 'loading' | { text } | { error }
  const error = errorText(out)

  useEffect(() => { if (EXPLAINABLE.has(lang)) explainEnabled().then(setEnabled) }, [lang])
  useEffect(() => { setState(null) }, [out])

  if (!enabled || !error || !getFiles) return null
  const ask = async () => {
    setState('loading')
    try {
      const r = await api.explainError(lang, getFiles(), error)
      setState({ text: r.text })
    } catch (e) {
      setState({ error: e.message })
    }
  }
  if (!state) {
    return (
      <div className="explain-row">
        <button type="button" className="btn btn-ghost btn-xs" onClick={ask} title="Claude reads your code and this error and explains it in plain words (your code is sent to Anthropic)">
          <Sparkles size={13} /> Explain this error
        </button>
      </div>
    )
  }
  return (
    <div className="explain-box" role="status" aria-live="polite">
      <div className="explain-head">
        <Sparkles size={14} /> <strong>What went wrong</strong>
        <span className="grow" />
        {state !== 'loading' && <button type="button" className="btn btn-ghost btn-xs" onClick={() => setState(null)} aria-label="Close the explanation"><X size={13} /></button>}
      </div>
      {state === 'loading' && <p className="muted small"><Loader2 size={13} className="spin" /> Reading your code and the error…</p>}
      {state.error && <p className="form-error small">{state.error}</p>}
      {state.text && (
        <Suspense fallback={<p className="muted small">{state.text}</p>}>
          <div className="explain-text"><Markdown>{state.text}</Markdown></div>
          <p className="muted small explain-note">Written by Claude (AI) — it can be wrong. Check it against your code.</p>
        </Suspense>
      )}
    </div>
  )
}
