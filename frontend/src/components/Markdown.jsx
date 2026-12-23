import { Children, lazy, Suspense } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import CodeBlock from './CodeBlock'
import ErrorBoundary from './ErrorBoundary'
import { Callout, Check, Flashcards, HttpExchange, Steps } from './widgets/Widgets'

// The interactive blocks (code runners, SQL, spreadsheets, charts…) load only when a page has one, so text that
// just needs Markdown — the dashboard's review question, quiz explanations — doesn't download them all.
const named = (load, name) => lazy(() => load().then((m) => ({ default: m[name] })))
const Tex = lazy(() => import('./Tex'))
const Playground = lazy(() => import('./widgets/Playground'))
const PythonRunner = lazy(() => import('./widgets/PythonRunner'))
const ReactRunner = lazy(() => import('./widgets/ReactRunner'))
const SheetRunner = lazy(() => import('./SheetRunner'))
const SqlRunner = lazy(() => import('./widgets/SqlRunner'))
const SqlChallenge = named(() => import('./widgets/SqlRunner'), 'SqlChallenge')
const Trace = named(() => import('./widgets/Visuals'), 'Trace')
const VisualizeBlock = named(() => import('./widgets/Visualizer'), 'VisualizeBlock')
const PredictOutput = named(() => import('./widgets/Exercises'), 'PredictOutput')
const FillBlank = named(() => import('./widgets/Exercises'), 'FillBlank')
const OrderLines = named(() => import('./widgets/Exercises'), 'OrderLines')
const SpotBug = named(() => import('./widgets/Exercises'), 'SpotBug')
const AlgoAnimator = lazy(() => import('./widgets/AlgoAnimator'))
const Chart = named(() => import('./widgets/Visuals'), 'Chart')
const Diagram = named(() => import('./widgets/Visuals'), 'Diagram')
const Explore = lazy(() => import('./widgets/Explore'))
const GitLab = lazy(() => import('./widgets/GitLab'))
const SheetChallenge = lazy(() => import('./widgets/SheetChallenge'))
const WebRunner = lazy(() => import('./widgets/WebRunner'))
const WebChallenge = named(() => import('./widgets/WebRunner'), 'WebChallenge')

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
  return (
    <ErrorBoundary variant="block" label={BLOCK_LABELS[lang] || lang}>
      <Suspense fallback={<div className="widget-loading" aria-busy="true"><span className="muted small">Loading…</span></div>}>
        <Block node={node} lang={lang} />
      </Suspense>
    </ErrorBoundary>
  )
}

const BLOCK_LABELS = { 'git-lab': 'Git lab', 'sheet-challenge': 'spreadsheet challenge', math: 'formula', 'sql-run': 'SQL', 'sql-challenge': 'SQL challenge', 'python-run': 'Python', 'mongo-run': 'MongoDB', 'js-run': 'JavaScript', 'ts-run': 'TypeScript', 'jsx-run': 'React', explore: 'interactive', 'web-run': 'HTML & CSS', 'web-challenge': 'HTML & CSS challenge', 'python-visualize': 'step-through', 'predict-output': 'exercise', 'fill-blank': 'exercise', 'order-lines': 'exercise', 'spot-bug': 'exercise', 'algo-animate': 'animation' }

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
  if (lang === 'python-visualize') return <VisualizeBlock source={text} />
  if (lang === 'predict-output') return <PredictOutput source={text} />
  if (lang === 'fill-blank') return <FillBlank source={text} />
  if (lang === 'order-lines') return <OrderLines source={text} />
  if (lang === 'spot-bug') return <SpotBug source={text} />
  if (lang === 'algo-animate') return <AlgoAnimator source={text} />
  if (lang === 'bash-run') return <PythonRunner source={text} lang="bash" />
  if (lang === 'mongo-run') return <PythonRunner source={text} lang="mongodb" />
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

// Symbols that are drawn nearly black (➗ ➕ ✔️ 🔌), so they'd vanish on the dark theme: .ink-emoji inverts them there.
const INK_EMOJI = /([\u2795-\u2797\u2714\u2716\u267e]\ufe0f?|\u{1f50c}|\u{1f578}\ufe0f?)/u
const inkEmoji = (children) => Children.map(children, (c) => (typeof c === 'string' && INK_EMOJI.test(c)
  ? c.split(INK_EMOJI).map((part, i) => (i % 2 ? <span key={i} className="ink-emoji">{part}</span> : part))
  : c))
const heading = (Tag) => function Heading({ node, children, ...props }) { return <Tag {...props}>{inkEmoji(children)}</Tag> }

const components = {
  h1: heading('h1'), h2: heading('h2'), h3: heading('h3'), h4: heading('h4'),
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
