// Code editor used everywhere code is typed (Playground, lesson runners, SQL blocks and challenges).
// CodeMirror is loaded on demand — and with it only the language support this editor needs (langPacks.js: SQL,
// Bash, CSS / HTML). Until both arrive the code is shown read-only in the same style.
import { lazy, Suspense, useEffect, useState } from 'react'
import { loadPack, packReady } from './langPacks'

const loadEditor = () => import('./CodeMirrorEditor')
const CodeMirrorEditor = lazy(loadEditor)

export default function CodeEditor(props) {
  const { lang } = props
  // the editor first shows once its language's pack is here; switching to another language later keeps the editor
  // (and its undo history) and re-colours the code when that pack arrives (packTick)
  const [open, setOpen] = useState(() => packReady(lang))
  const [packTick, setPackTick] = useState(0)
  useEffect(() => {
    if (packReady(lang)) return undefined
    let alive = true
    loadEditor()                                     // fetch the editor alongside the pack, not after it
    loadPack(lang)
      .catch(() => null)                             // offline: the editor still opens, as plain text
      .then(() => { if (alive) { setOpen(true); setPackTick((t) => t + 1) } })
    return () => { alive = false }
  }, [lang])
  const fallback = <pre className="cm-fallback" style={{ minHeight: props.minHeight ?? 120 }}>{props.value}</pre>
  if (!open) return fallback
  return (
    <Suspense fallback={fallback}>
      <CodeMirrorEditor {...props} packTick={packTick} />
    </Suspense>
  )
}
