// Code editor used everywhere code is typed (Playground, lesson runners, SQL blocks and challenges).
// CodeMirror is loaded on demand; until it arrives the code is shown read-only in the same style.
import { lazy, Suspense } from 'react'

const CodeMirrorEditor = lazy(() => import('./CodeMirrorEditor'))

export default function CodeEditor(props) {
  return (
    <Suspense fallback={<pre className="cm-fallback" style={{ minHeight: props.minHeight ?? 120 }}>{props.value}</pre>}>
      <CodeMirrorEditor {...props} />
    </Suspense>
  )
}
