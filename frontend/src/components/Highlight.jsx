// Highlighting helpers for lesson search.

/** Lower-cased search terms (≥ 2 chars), the same way the backend splits a query. */
export function searchTerms(query) {
  const seen = []
  for (const raw of (query || '').toLowerCase().match(/[\w$@./+#-]+/g) || []) {
    const t = raw.replace(/^[.-]+|[.-]+$/g, '')
    if (t.length >= 2 && !seen.includes(t)) seen.push(t)
  }
  return seen.slice(0, 6)
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Renders text with every search term wrapped in <mark>. */
export function Highlight({ text, terms }) {
  if (!text || !terms?.length) return text || null
  const re = new RegExp(`(${terms.map(escapeRe).join('|')})`, 'gi')
  return text.split(re).map((part, i) => (i % 2 === 1 ? <mark key={i}>{part}</mark> : part))
}

/**
 * Highlights terms inside an already-rendered element using the CSS Custom Highlight API, which paints
 * ranges without touching the DOM (so React and the lesson widgets are unaffected). Returns the first match
 * range, or null. Silently does nothing in browsers without the API.
 */
export function paintHighlights(root, terms, name = 'lesson-search') {
  // window.Highlight is the browser's highlight class (the `Highlight` component above shadows the global name).
  if (!root || !terms?.length || typeof CSS === 'undefined' || !CSS.highlights || typeof window.Highlight !== 'function') return null
  const ranges = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    // Skip editors and the page chrome around the lesson (the search banner repeats the query itself).
    acceptNode: (n) => (n.parentElement?.closest('textarea, script, style, .cm-editor, .search-banner, .crumbs, .lesson-meta, .quiz-cta, .lesson-pager')
      ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  })
  for (let node = walker.nextNode(); node && ranges.length < 300; node = walker.nextNode()) {
    const lower = node.nodeValue.toLowerCase()
    for (const t of terms) {
      let i = lower.indexOf(t)
      while (i !== -1 && ranges.length < 300) {
        const r = document.createRange()
        r.setStart(node, i)
        r.setEnd(node, i + t.length)
        ranges.push(r)
        i = lower.indexOf(t, i + t.length)
      }
    }
  }
  CSS.highlights.delete(name)
  if (!ranges.length) return null
  CSS.highlights.set(name, new window.Highlight(...ranges))
  ranges.sort((a, b) => a.compareBoundaryPoints(Range.START_TO_START, b))
  return ranges[0]
}

export function clearHighlights(name = 'lesson-search') {
  if (typeof CSS !== 'undefined' && CSS.highlights) CSS.highlights.delete(name)
}
