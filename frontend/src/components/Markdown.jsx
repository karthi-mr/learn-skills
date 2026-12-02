import { lazy, Suspense } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import CodeBlock from './CodeBlock'
import ErrorBoundary from './ErrorBoundary'
import { Callout, Check, Flashcards, HttpExchange, Steps } from './widgets/Widgets'
import Playground from './widgets/Playground'
import PythonRunner from './widgets/PythonRunner'
import ReactRunner from './widgets/ReactRunner'
import SheetRunner from './SheetRunner'
import SqlRunner, { SqlChallenge } from './widgets/SqlRunner'
import { Chart, Diagram, Trace } from './widgets/Visuals'
import Explore from './widgets/Explore'
import GitLab from './widgets/GitLab'
import SheetChallenge from './widgets/SheetChallenge'
import WebRunner, { WebChallenge } from './widgets/WebRunner'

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
  const lang = langOf(node)
  return <ErrorBoundary variant="block" label={BLOCK_LABELS[lang] || lang}><Block node={node} lang={lang} /></ErrorBoundary>
}

const BLOCK_LABELS = { 'git-lab': 'Git lab', 'sheet-challenge': 'spreadsheet challenge', math: 'formula', 'sql-run': 'SQL', 'sql-challenge': 'SQL challenge', 'python-run': 'Python', 'js-run': 'JavaScript', 'ts-run': 'TypeScript', 'jsx-run': 'React', explore: 'interactive', 'web-run': 'HTML & CSS', 'web-challenge': 'HTML & CSS challenge' }

function langOf(node) {
  const code = node?.children?.[0]
  const classes = code?.properties?.className || []
  return (classes.find((c) => String(c).startsWith('language-')) || 'language-text').slice(9)
}

function Block({ node, lang }) {
  const code = node?.children?.[0]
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
  if (lang === 'js-run') return <PythonRunner source={text} lang="javascript" />
  if (lang === 'jsx-run') return <ReactRunner source={text} />
  if (lang === 'tsx-run') return <ReactRunner source={text} lang="tsx" />
  if (lang === 'sheet-run') return <SheetRunner source={text} />
  if (lang === 'sql-run') return <SqlRunner source={text} />
  if (lang === 'sql-challenge') return <SqlChallenge source={text} />
  if (lang === 'trace') return <Trace source={text} />
  if (lang === 'chart') return <Chart source={text} />
  if (lang === 'diagram') return <Diagram source={text} />
  if (lang === 'explore') return <Explore source={text} />
  if (lang === 'git-lab') return <GitLab source={text} />
  if (lang === 'sheet-challenge') return <SheetChallenge source={text} />
  if (lang === 'web-run') return <WebRunner source={text} />
  if (lang === 'web-challenge') return <WebChallenge source={text} />
  const fig = /^# figure: ([a-z0-9-]+)\s*\n/.exec(text)
  if (fig) {    // a plotting example: show the code, then the chart it produces (rendered by scripts/render_figures.py)
    return (
      <figure className="code-figure">
        <CodeBlock code={text.slice(fig[0].length)} lang={lang} playground />
        <img className="lesson-figure" src={`/figures/${fig[1]}.png`} alt="The chart produced by the code above" loading="lazy" />
      </figure>
    )
  }
  return <CodeBlock code={text} lang={lang} playground />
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
