// Renders one LaTeX formula with KaTeX. Loaded lazily through Markdown.jsx, so KaTeX (and its fonts) only
// download on pages that actually contain maths.
import katex from 'katex'
import 'katex/dist/katex.min.css'

export default function Tex({ tex, display = false }) {
  const html = katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: 'ignore', output: 'htmlAndMathml' })
  return display
    ? <div className="math-display" dangerouslySetInnerHTML={{ __html: html }} />
    : <span className="math-inline" dangerouslySetInnerHTML={{ __html: html }} />
}
