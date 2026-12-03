// Draws a docstring the way VS Code's hover does: paragraphs with `code`, section headings (Parameters, Returns…),
// parameter lists (name · type · description) and highlighted >>> examples. The parsing is in lib/docstring.js.
// Used by the editor's hover cards, parameter hints and completion details, and the notebook's Shift+Tab help.
// Text only goes in through textContent — docstrings never become HTML.
import { highlightCode, classHighlighter } from '@lezer/highlight'
import { pythonLanguage } from '@codemirror/lang-python'
import { typescriptLanguage } from '@codemirror/lang-javascript'
import { PostgreSQL } from '@codemirror/lang-sql'
import { cssLanguage } from '@codemirror/lang-css'
import { htmlLanguage } from '@codemirror/lang-html'
import { StreamLanguage } from '@codemirror/language'
import { shell } from '@codemirror/legacy-modes/mode/shell'
import { inline, parseDocstring } from '../lib/docstring'
import { parseSignature } from '../lib/signatureHelp'

const el = (tag, cls, text) => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  return e
}

function inlineInto(parent, text) {
  for (const s of inline(text)) {
    if (s.t === 'text') parent.append(s.v)
    else if (s.t === 'code') parent.append(el('code', 'dv-c', s.v))
    else if (s.t === 'b') parent.append(el('strong', null, s.v))
    else if (s.t === 'i') parent.append(el('em', null, s.v))
    else if (s.t === 'link') {
      const a = el('a', null, s.v)
      a.href = s.href
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
      parent.append(a)
    }
  }
  return parent
}

/** Code → highlighted spans (the editor's token classes: tok-keyword, tok-string…). */
function highlightInto(parent, code, language = pythonLanguage) {
  const tree = language.parser.parse(code)
  highlightCode(code, tree, classHighlighter, (text, cls) => parent.append(cls ? el('span', cls, text) : text), () => parent.append('\n'))
}
const pythonInto = (parent, code) => highlightInto(parent, code)
let shellLanguage = null
const OTHER = { sql: () => PostgreSQL.language, css: () => cssLanguage, html: () => htmlLanguage, bash: () => (shellLanguage ||= StreamLanguage.define(shell)) }

function codeBlock(b) {
  const pre = el('pre', 'dv-code')
  if (b.lang === 'python') pythonInto(pre, b.text)
  else if (b.lang === 'js') highlightInto(pre, b.text, typescriptLanguage)      // JSDoc @example (TS parses plain JS too)
  else if (OTHER[b.lang]) highlightInto(pre, b.text, OTHER[b.lang]())               // SQL, Bash, CSS, HTML examples
  else if (b.lang === 'pycon') {
    // >>> / ... lines are code (highlighted, prompt dimmed); the rest is their output
    const lines = b.text.split('\n')
    lines.forEach((l, i) => {
      const m = /^(>>>|\.\.\.)( ?)(.*)$/.exec(l)
      if (m) { pre.append(el('span', 'dv-prompt', m[1] + m[2])); pythonInto(pre, m[3]) } else pre.append(el('span', 'dv-out', l))
      if (i < lines.length - 1) pre.append('\n')
    })
  } else pre.textContent = b.text
  return pre
}

function blocksInto(parent, blocks) {
  for (const b of blocks) {
    if (b.type === 'p') parent.append(inlineInto(el('p', 'dv-p'), b.text))
    else if (b.type === 'code') parent.append(codeBlock(b))
    else if (b.type === 'pre') parent.append(el('pre', 'dv-pre', b.text))
    else if (b.type === 'list') {
      const ul = el('ul', 'dv-list')
      for (const it of b.items) ul.append(inlineInto(el('li'), it))
      parent.append(ul)
    } else if (b.type === 'note') {
      const d = el('div', 'dv-note')
      d.append(el('em', null, b.title))
      if (b.text) { d.append(': '); inlineInto(d, b.text) }
      parent.append(d)
    } else if (b.type === 'section') {
      const sec = el('section', 'dv-sec')
      if (b.title) sec.append(el('div', 'dv-h', b.title))
      if (b.items) {
        const list = el('div', 'dv-items')
        for (const it of b.items) list.append(item(it))
        sec.append(list)
      } else blocksInto(sec, b.blocks)
      parent.append(sec)
    }
  }
  return parent
}

// one argument per row: the name and its type on the first line, the description under them
function item(it) {
  const row = el('div', 'dv-item')
  if (it.name || it.kind) {
    const head = el('div', 'dv-ihead')
    if (it.name) head.append(el('code', 'dv-name', it.name))
    if (it.kind) head.append(el('span', 'dv-type', it.kind))
    row.append(head)
  }
  const desc = it.desc || []
  if (desc.length) row.append(blocksInto(el('div', 'dv-idesc'), desc))
  return row
}

/** A docstring as a VS Code-style element (div.dv). */
export function renderDoc(text) {
  return blocksInto(el('div', 'dv'), parseDocstring(text))
}

/** The parameter hint's part for the parameter you're on: "name — its description" (lists kept), or null. */
export function renderParamDoc(name, blocks) {
  if (!blocks?.length) return null
  const d = el('div', 'dv dv-param')
  const [first, ...rest] = blocks
  const line = el('p', 'dv-p')
  line.append(el('code', 'dv-name', name), el('span', 'dv-sep', ' — '))
  if (first.type === 'p') inlineInto(line, first.text)
  d.append(line)
  blocksInto(d, first.type === 'p' ? rest : blocks)
  return d
}

// ---------------------------------------------------------------------------------------------- signatures
// Split `text` at top-level `sep` characters (outside brackets and quotes).
function splitTop(text, seps) {
  const out = []
  let depth = 0
  let q = null
  let start = 0
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) { if (c === q && text[i - 1] !== '\\') q = null; continue }
    if (c === '"' || c === "'" || c === '`') q = c
    else if ('([{<'.includes(c)) depth++
    else if (')]}>'.includes(c) && !(c === '>' && '=-'.includes(text[i - 1]))) depth--
    else if (!depth && seps.includes(c) && !(c === '=' && '=!<>'.includes(text[i + 1] || '')) && !(c === '=' && text[i - 1] === '=')) {
      out.push(text.slice(start, i)); start = i + 1
    }
  }
  out.push(text.slice(start))
  return out
}

const unquote = (t) => { const v = t.trim(); return /^(['"])[^'"]*\1$/.test(v) ? v.slice(1, -1) : v }

/** One parameter → name / : type / = default spans. */
function paramInto(parent, raw) {
  const p = raw.trim()
  if (p === '/' || p === '*' || p === '...') { parent.append(el('span', 'sg-mark', p)); return }
  const eq = splitTop(p, '=')
  const left = eq[0]
  const def = eq.length > 1 ? eq.slice(1).join('=') : null
  const colon = splitTop(left, ':')
  const name = colon[0].trim()
  const type = colon.length > 1 ? colon.slice(1).join(':') : null
  const star = /^\*{1,2}/.exec(name)?.[0] || ''
  if (star) parent.append(el('span', 'sg-op', star))
  parent.append(el('span', 'sg-p', name.slice(star.length)))
  if (type != null) { parent.append(el('span', 'sg-op', ': ')); parent.append(el('span', 'sg-t', unquote(type))) }
  if (def != null) { parent.append(el('span', 'sg-op', type != null ? ' = ' : '=')); parent.append(el('span', 'sg-d', def.trim())) }
}

/**
 * A signature the way VS Code shows it: "def name(" then one parameter per line, then ") -> type" — when there is
 * more than one parameter or it's long; short ones stay on one line. `active`: the index of the parameter to
 * highlight (parameter hints). Anything that isn't a call signature ("module math") is shown as it is.
 */
export function renderSignature(code, active = -1) {
  const box = el('div', 'sg')
  const parsed = parseSignature(code)
  const label = parsed?.label || code
  const open = label.indexOf('(')
  if (!parsed || open < 0) { box.textContent = code; return box }
  let depth = 0
  let close = -1
  for (let i = open; i < label.length; i++) {
    if ('([{'.includes(label[i])) depth++
    else if (')]}'.includes(label[i]) && --depth === 0) { close = i; break }
  }
  if (close < 0) { box.textContent = code; return box }
  // the head: def / class / function keywords, then the name
  const head = label.slice(0, open)
  const kw = /^((?:export\s+)?(?:default\s+)?(?:async\s+)?(?:def|class|function\*?|const|let|var)\s+)?(.*)$/.exec(head)
  if (kw[1]) box.append(el('span', 'sg-kw', kw[1]))
  box.append(el('span', 'sg-fn', kw[2]), el('span', 'sg-op', '('))
  const pieces = splitTop(label.slice(open + 1, close), ',').map((x) => x.trim()).filter(Boolean)
  const multi = pieces.length > 1 || label.length > 60
  let n = 0                                           // index among real parameters (markers like / and * don't count)
  pieces.forEach((piece, i) => {
    const line = el('span', multi ? 'sg-line' : 'sg-inline')
    const real = !['/', '*', '...'].includes(piece)
    if (real && n === active) line.classList.add('sg-active')
    if (real) n++
    paramInto(line, piece)
    if (i < pieces.length - 1) line.append(el('span', 'sg-op', multi ? ',' : ', '))
    box.append(line)
  })
  box.append(el('span', 'sg-op', ')'))
  const rest = label.slice(close + 1)
  const ret = /^\s*->\s*(.+)$/.exec(rest)
  if (ret) box.append(el('span', 'sg-op', ' -> '), el('span', 'sg-t', unquote(ret[1])))
  else if (rest.trim()) box.append(rest)
  if (multi) {
    box.classList.add('sg-multi')
    // a long list scrolls (hints): keep the parameter you're on in view once the card is on the page
    setTimeout(() => box.querySelector('.sg-active')?.scrollIntoView({ block: 'nearest' }), 0)
  }
  return box
}
