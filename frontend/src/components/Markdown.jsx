import { lazy, Suspense } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import CodeBlock from './CodeBlock'
import { Callout, Check, Flashcards, HttpExchange, Steps } from './widgets/Widgets'
import Playground from './widgets/Playground'
import PythonRunner from './widgets/PythonRunner'
import ReactRunner from './widgets/ReactRunner'
import SheetRunner from './SheetRunner'
import SqlRunner, { SqlChallenge } from './widgets/SqlRunner'
import { Chart, Diagram, Trace } from './widgets/Visuals'

const Tex = lazy(() => import('./Tex'))

/** `$$…$$` is maths (inline inside a sentence, display on its own lines). Single `$` stays plain text, so prices
 *  like "$5 and $10" and shell variables are never mistaken for formulas. */
const MATH = [remarkMath, { singleDollarTextMath: false }]

function Formula({ tex, display }) {
  const fallback = display ? <pre className="math-fallback">{tex}</pre> : <code>{tex}</code>
  return <Suspense fallback={fallback}><Tex tex={tex} display={display} /></Suspense>
}

const CALLOUTS = ['tip', 'info', 'warning', 'note', 'definition', 'recognize', 'shortcut', 'example', 'interview']

function textOf(node) {
  if (!node) return ''
  if (node.type === 'text') return node.value
  return (node.children || []).map(textOf).join('')
}

function Pre({ node }) {
  const code = node?.children?.[0]
  const classes = code?.properties?.className || []
  const lang = (classes.find((c) => String(c).startsWith('language-')) || 'language-text').slice(9)
  const text = textOf(code).replace(/\n$/, '')
  if (lang === 'math') return <Formula tex={text} display />
  if (CALLOUTS.includes(lang)) return <Callout kind={lang} body={text} />
  if (lang === 'check') return <Check source={text} />
  if (lang === 'flashcards') return <Flashcards source={text} />
  if (lang === 'steps') return <Steps source={text} />
  if (lang === 'http') return <HttpExchange source={text} />
  if (lang === 'playground') return <Playground source={text} />
  if (lang === 'python-run') return <PythonRunner source={text} />
  if (lang === 'bash-run') return <PythonRunner source={text} lang="bash" />
  if (lang === 'ts-run') return <PythonRunner source={text} lang="typescript" />
  if (lang === 'jsx-run') return <ReactRunner source={text} />
  if (lang === 'tsx-run') return <ReactRunner source={text} lang="tsx" />
  if (lang === 'sheet-run') return <SheetRunner source={text} />
  if (lang === 'sql-run') return <SqlRunner source={text} />
  if (lang === 'sql-challenge') return <SqlChallenge source={text} />
  if (lang === 'trace') return <Trace source={text} />
  if (lang === 'chart') return <Chart source={text} />
  if (lang === 'diagram') return <Diagram source={text} />
  return <CodeBlock code={text} lang={lang} />
}

const components = {
  pre: Pre,
  code: ({ node, className, children, ...props }) => (String(className || '').includes('math-inline')
    ? <Formula tex={textOf(node)} />
    : <code className={className} {...props}>{children}</code>),
  a: ({ node, ...props }) => <a {...props} target="_blank" rel="noreferrer" />,
  table: ({ node, ...props }) => <div className="table-wrap"><table {...props} /></div>,
}

export default function Markdown({ children, className = '' }) {
  return (
    <div className={`md ${className}`}>
      <ReactMarkdown remarkPlugins={[remarkGfm, MATH]} components={components}>{children || ''}</ReactMarkdown>
    </div>
  )
}
