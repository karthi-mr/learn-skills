// The real editor (CodeMirror 6). Loaded lazily through CodeEditor.jsx so pages without an editor don't pay for it.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { forceLinting, forEachDiagnostic, lintGutter, linter } from '@codemirror/lint'
import { EditorState, EditorSelection, Compartment, Facet, Prec, RangeSetBuilder, StateEffect, StateField } from '@codemirror/state'
import {
  EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, placeholder as cmPlaceholder, tooltips,
  Decoration, ViewPlugin, highlightWhitespace, showPanel, showTooltip, hoverTooltip, rectangularSelection,
} from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { acceptCompletion, autocompletion, startCompletion, closeBrackets, closeBracketsKeymap, completionKeymap, completionStatus, pickedCompletion } from '@codemirror/autocomplete'
import {
  bracketMatching, ensureSyntaxTree, indentOnInput, indentUnit, syntaxHighlighting, syntaxTree, HighlightStyle,
  codeFolding, foldGutter, foldKeymap, foldService,
} from '@codemirror/language'
import { gotoLine, highlightSelectionMatches, searchKeymap } from '@codemirror/search'
import { indentationMarkers } from '@replit/codemirror-indentation-markers'
import { python, localCompletionSource, globalCompletion } from '@codemirror/lang-python'
import { contextAt, loadData as loadPythonData, loadDataFor as loadPythonDataFor, makePythonCompletions, withImportedClasses } from '../lib/pythonComplete'
import { addImport, boundNames, importText, jsImportTable, jsSpecifier, projectImportTable, projectPythonModules, pythonImportTable, pythonModuleOf } from '../lib/autoImport'
import { quickFixes } from '../lib/quickFixes'
import { jsDefinition, jsGlobalDoc, jsHover, pythonDefinition, wordAt } from '../lib/hoverDocs'
import { jsCallProblems } from '../lib/jsCallCheck'
import { pythonLookup, withFullDoc } from '../lib/pythonDocs'
import { renderDoc, renderSignature } from './docView'
import { packs } from './langPacks'
import { signatureHelp, signatureOpen } from './editorSignature'
import { fStringBraces, jsKeywords, pythonKeywords, templateBraces } from './pythonEditing'
import { canFormat, formatCode } from '../lib/format'
import { makeJsTypeCompletions } from '../lib/jsComplete'
import { isBuiltinType } from '../lib/codeColors'
import { areaOf, changeFontSize, effectiveTabSize, useEditorSettings } from '../lib/editorSettings'
import { mongoComplete } from '../lib/mongoComplete'
import { javascript, javascriptLanguage, typescriptLanguage, scopeCompletionSource, localCompletionSource as jsLocalCompletion } from '@codemirror/lang-javascript'
import { api } from '../api'
import { countProblems, toDiagnostic, treeSyntaxProblems } from '../lib/problems'
import { tags as t } from '@lezer/highlight'

// Same palette as the lesson code blocks: colours come from the --tk-* / --code-* CSS variables, so the editor follows
// the light/dark theme (styles.css defines both palettes).
const highlight = HighlightStyle.define([
  { tag: [t.comment, t.lineComment, t.blockComment], color: 'var(--tk-comment)', fontStyle: 'italic' },
  { tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.definitionKeyword, t.moduleKeyword, t.modifier, t.self], color: 'var(--tk-keyword)' },
  { tag: [t.string, t.special(t.string), t.regexp, t.docString], color: 'var(--tk-string)' },
  { tag: [t.number, t.bool, t.null, t.atom], color: 'var(--tk-number)' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.macroName], color: 'var(--tk-function)' },
  { tag: [t.className, t.typeName, t.namespace, t.standard(t.typeName)], color: 'var(--tk-class)' },
  { tag: [t.operator, t.punctuation, t.bracket, t.separator, t.derefOperator], color: 'var(--tk-operator)' },
  { tag: [t.propertyName, t.attributeName], color: 'var(--tk-property)' },
  { tag: [t.definition(t.variableName)], color: 'var(--tk-variable)' },
  { tag: [t.meta, t.annotation, t.processingInstruction], color: 'var(--tk-meta)' },
  { tag: t.invalid, color: 'var(--tk-invalid)' },
])

const theme = EditorView.theme({
  '&': { color: 'var(--code-text)', backgroundColor: 'transparent', fontSize: 'var(--editor-size, 13.5px)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--editor-font, var(--mono))', lineHeight: 'var(--editor-line-height, 1.65)', fontFeatureSettings: 'var(--editor-features, normal)', fontVariantLigatures: 'var(--editor-ligatures, normal)' },
  '.cm-highlightSpace': { backgroundImage: 'radial-gradient(circle at 50% 55%, var(--code-gutter) 12%, transparent 13%)' },
  '.cm-content': { padding: '12px 0', caretColor: 'var(--code-caret)' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--code-caret)', borderLeftWidth: '2px' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': { backgroundColor: 'var(--code-selection) !important' },
  // the line numbers stay put when long lines scroll sideways: an opaque column (the editor's own background) with
  // a hairline edge, so the code slides underneath instead of showing through the numbers
  '.cm-gutters': { backgroundColor: 'var(--editor-bg, var(--code-bg))', color: 'var(--code-gutter)', border: 'none', borderRight: '1px solid color-mix(in srgb, var(--code-gutter) 22%, transparent)', paddingLeft: '6px' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--code-gutter-active)' },
  '.cm-activeLine': { backgroundColor: 'var(--code-active-line)' },
  '.cm-matchingBracket': { backgroundColor: 'var(--code-match)', outline: '1px solid var(--code-match-border)' },
  '.cm-selectionMatch': { backgroundColor: 'var(--code-sel-match)' },
  '.cm-placeholder': { color: 'var(--code-gutter)' },
  '.cm-tooltip': { border: '1px solid var(--code-pop-border)', backgroundColor: 'var(--code-pop-bg)', color: 'var(--code-text)', borderRadius: '8px', overflow: 'hidden', boxShadow: '0 10px 30px -12px rgba(0, 0, 0, 0.35)' },
  // the list can't clip its details panel, which sits beside it (the list rounds its own corners instead)
  '.cm-tooltip.cm-tooltip-autocomplete': { overflow: 'visible' },
  '.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--editor-font, var(--mono))', fontSize: '12.5px', maxHeight: '15em', borderRadius: '8px' },   // suggestions in the editor's font
  '.cm-tooltip-autocomplete > ul > li': { padding: '3px 10px 3px 6px' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--code-pop-active)', color: 'var(--code-pop-active-text)' },
  '.cm-completionDetail': { color: 'var(--code-pop-muted)', fontStyle: 'normal', marginLeft: '8px' },
  '.cm-completionInfo': { padding: '6px 10px', fontSize: '12.5px' },
  // a whole docstring beside the list (Python: lib/pythonDocs.js) — line breaks kept, long ones scroll
  '.cm-completionInfo .cm-doc-full': { maxHeight: '18em', overflow: 'auto', lineHeight: 1.45 },
  '.cm-completionInfo .cm-doc-sig': { marginBottom: '6px', paddingBottom: '6px', borderBottom: '1px solid var(--code-pop-border)' },
  '.cm-panels': { backgroundColor: 'var(--code-pop-bg)', color: 'var(--code-text)' },
  '.cm-panels input, .cm-panels button': { color: 'inherit' },
  // problems (VS Code style): wavy underlines, gutter markers, hover cards and the Problems panel
  '.cm-tooltip-lint': { padding: '0', maxWidth: '560px' },
  '.cm-diagnostic': { padding: '6px 10px 6px 12px', fontFamily: 'var(--body, inherit)', fontSize: '12.5px', lineHeight: 1.45, borderLeftWidth: '3px' },
  '.cm-diagnostic-error': { borderLeftColor: 'var(--code-err, #f14c4c)' },
  '.cm-diagnostic-warning': { borderLeftColor: 'var(--code-warn, #cca700)' },
  '.cm-diagnostic-info': { borderLeftColor: 'var(--code-info, #3794ff)' },
  '.cm-diagnosticSource': { opacity: 0.7, fontSize: '11.5px', marginTop: '2px' },
  // the card F8 / a click on the status bar opens at a problem (the same look as the hover card)
  '.cm-tooltip.cm-problem-peek': { maxWidth: '560px' },
  '.cm-problem-peek .cm-peek-head': { display: 'flex', alignItems: 'center', gap: '8px', padding: '3px 8px 3px 12px', borderTop: '1px solid var(--code-pop-border)', fontFamily: 'var(--body, inherit)', fontSize: '11.5px', color: 'var(--code-gutter-active)' },
  '.cm-problem-peek .cm-peek-head span': { flex: 1 },
  '.cm-problem-peek .cm-peek-head button': { background: 'none', border: 0, color: 'inherit', cursor: 'pointer', padding: '0 4px', font: 'inherit', borderRadius: '4px' },
  '.cm-problem-peek .cm-peek-head button:hover': { color: 'var(--code-text)', backgroundColor: 'var(--code-pop-active)' },
  '.cm-problems-bar': { display: 'flex', alignItems: 'center', gap: '12px', padding: '3px 10px', borderTop: '1px solid var(--code-pop-border)', fontFamily: 'var(--body, inherit)', fontSize: '12px', color: 'var(--code-gutter-active)', cursor: 'pointer', userSelect: 'none' },
  '.cm-problems-bar:hover': { color: 'var(--code-text)' },
  '.cm-problems-bar b': { fontWeight: 600 },
  '.cm-problems-bar .pb-error': { color: 'var(--code-err, #f14c4c)' },
  '.cm-problems-bar .pb-warning': { color: 'var(--code-warn, #cca700)' },
  '.cm-problems-bar .pb-info': { color: 'var(--code-info-text, var(--code-info, #3794ff))' },
  '.cm-problems-bar .pb-hint': { marginLeft: 'auto', opacity: 0.75 },
  '.cm-problems-bar .pb-ok': { opacity: 0.8 },
  // the status bar (VS Code's): problems on the left; message; Ln/Col, selection, spaces, language, Format on the right
  '.cm-status-bar': { cursor: 'default' },
  '.cm-status-bar button': { background: 'none', border: 0, color: 'inherit', font: 'inherit', padding: '1px 6px', borderRadius: '4px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' },
  '.cm-status-bar button:hover': { color: 'var(--code-text)', backgroundColor: 'var(--code-pop-active)' },
  '.cm-status-bar .sb-left': { display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 },
  '.cm-status-bar .sb-msg': { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', padding: '0 6px' },
  '.cm-status-bar .sb-msg.bad': { color: 'var(--code-err, #f14c4c)' },
  '.cm-status-bar .sb-msg.good': { color: 'var(--code-ok, #4ec9b0)' },
  '.cm-status-bar .sb-right': { display: 'flex', alignItems: 'center', gap: '2px', marginLeft: 'auto' },
  '.cm-status-bar .sb-item': { padding: '1px 6px', whiteSpace: 'nowrap' },
  '.cm-status-bar .sb-ok': { opacity: 0.8 },
  // quick fixes: the buttons under a problem's message (hover card and the F8 card)
  '.cm-diagnosticAction, .cm-problem-peek .cm-peek-fix': { display: 'inline-flex', alignItems: 'center', gap: '4px', margin: '6px 6px 0 0', padding: '2px 8px', border: '1px solid var(--code-pop-border)', borderRadius: '5px', backgroundColor: 'transparent', color: 'var(--code-link, #3794ff)', font: '500 12px var(--body, inherit)', cursor: 'pointer' },
  '.cm-diagnosticAction:hover, .cm-problem-peek .cm-peek-fix:hover': { backgroundColor: 'var(--code-pop-active)', color: 'var(--code-pop-active-text)' },
  '.cm-diagnosticAction::before, .cm-problem-peek .cm-peek-fix::before': { content: '"💡"', fontSize: '11px' },
  '.cm-problem-peek .cm-peek-fixes': { padding: '0 10px 8px 12px' },
  // hover docs
  '.cm-tooltip-hover': { maxWidth: '560px' },
  '.cm-hover-doc': { padding: '6px 10px', fontSize: '12.5px', lineHeight: 1.45, fontFamily: 'var(--body, inherit)' },
  '.cm-hover-doc .hd-code': { fontSize: '12.5px', maxHeight: '16em', overflow: 'auto' },
  '.cm-hover-doc .hd-doc': { marginTop: '6px', paddingTop: '6px', borderTop: '1px solid var(--code-pop-border)', color: 'var(--code-text)', maxHeight: '20em', overflow: 'auto' },
  '.cm-hover-doc .hd-where': { marginTop: '4px', fontSize: '11.5px', color: 'var(--code-pop-muted)' },
  '.cm-sig-help': { padding: '6px 10px', fontSize: '12.5px', lineHeight: 1.45, fontFamily: 'var(--body, inherit)', maxWidth: '560px' },
  '.cm-sig-help .sh-code': { maxHeight: '12em', overflow: 'auto' },
  '.cm-sig-help .sh-doc': { marginTop: '8px', color: 'var(--code-text)', maxHeight: '16em', overflow: 'auto', paddingTop: '8px', borderTop: '1px solid var(--code-pop-border)' },
  '.cm-sig-help .sh-where': { marginTop: '4px', fontSize: '11.5px', color: 'var(--code-pop-muted)' },
  '.cm-tooltip-hover .cm-hover-doc + .cm-tooltip-lint, .cm-tooltip-hover .cm-tooltip-lint + .cm-hover-doc': { borderTop: '1px solid var(--code-pop-border)' },
  // folding (VS Code: the arrows show while the mouse is over the gutter; a folded block's arrow always shows)
  '.cm-foldGutter .cm-gutterElement': { opacity: 0, transition: 'opacity .15s', cursor: 'pointer', color: 'var(--code-gutter)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 3px' },
  '.cm-gutters:hover .cm-foldGutter .cm-gutterElement, .cm-foldGutter .cm-gutterElement:has(.cm-fold-closed)': { opacity: 1 },
  '.cm-fold-marker': { display: 'inline-flex', transition: 'transform .12s' },
  '.cm-fold-marker.cm-fold-closed': { transform: 'rotate(-90deg)', color: 'var(--code-gutter-active)' },
  '.cm-foldPlaceholder': { backgroundColor: 'var(--code-sel-match)', border: '1px solid var(--code-pop-border)', color: 'var(--code-gutter-active)', borderRadius: '4px', padding: '0 5px', margin: '0 3px' },
  // go to line (Ctrl + G): a small box at the top, like VS Code's
  '.cm-panels-top': { borderBottom: '1px solid var(--code-pop-border)' },
  '.cm-panel.cm-gotoLine': { padding: '6px 10px', fontFamily: 'var(--body, inherit)', fontSize: '12.5px', display: 'flex', alignItems: 'center', gap: '8px' },
  '.cm-panel.cm-gotoLine input': { background: 'var(--editor-bg, var(--code-bg))', border: '1px solid var(--code-pop-border)', borderRadius: '5px', padding: '3px 8px', font: 'inherit', width: '10em' },
  '.cm-panel.cm-gotoLine button': { background: 'var(--code-pop-active)', border: 0, borderRadius: '5px', padding: '3px 10px', font: 'inherit', cursor: 'pointer' },
  // several cursors / column selection
  '.cm-cursor-secondary': { borderLeftColor: 'var(--code-caret)' },
})

// globals (Math., JSON., parseInt…) — with their docs next to the suggestion, like the hover card
const jsGlobals = withGlobalDocs(scopeCompletionSource(globalThis))
function withGlobalDocs(source) {
  return async (ctx) => {
    const r = await source(ctx)
    if (!r) return r
    const before = ctx.state.sliceDoc(ctx.state.doc.lineAt(r.from).from, r.from)
    const base = /([\w$]+)\.$/.exec(before)?.[1]
    const options = r.options.map((o) => {
      const d = jsGlobalDoc(base ? `${base}.${o.label}` : o.label)
      return d ? { ...o, info: () => docElement(d) } : o
    })
    return { ...r, options }
  }
}
function docElement(d) {
  const dom = document.createElement('div')
  dom.className = 'cm-doc-full'
  const head = renderSignature(d.code)
  head.classList.add('cm-doc-sig')
  dom.append(head)
  if (d.doc) dom.append(renderDoc(d.doc))
  return dom
}
const JS_GLOBAL_NAMES = Object.getOwnPropertyNames(globalThis).filter((n) => /^[A-Za-z_$][\w$]*$/.test(n) && n.length > 2)
const pythonModules = makePythonCompletions(syntaxTree)   // import / np. / df. suggestions (data loads on first use)
const pythonModulesWith = (info) => (info ? makePythonCompletions(syntaxTree, () => projectPythonModules(info().files, info().fileName), info) : pythonModules)
// Python's own word/keyword suggestions, except where module suggestions apply (after `import`, `from … import`, `x.`):
// there they'd only add noise — `map`/`max` after `import ma`, or the half-typed name itself.
const beforeCursor = (ctx) => { const line = ctx.state.doc.lineAt(ctx.pos); return line.text.slice(0, ctx.pos - line.from) }
const unlessModuleContext = (source) => (ctx) => (contextAt(beforeCursor(ctx)) ? null : source(ctx))
// The notebook's live kernel (`complete` prop): its variables, their attributes and methods, a DataFrame's columns
// after df[" and file names in a string — asked after a dot, in df[", in a string, on Tab / Ctrl+Space, or for a name
// of 2+ letters (the list then filters as you type without asking again).
const kernelSource = (info) => async (ctx) => {
  const ask = info?.().complete
  if (!ask) return null
  const before = beforeCursor(ctx)
  const dotted = /[A-Za-z_][\w.]*\.\w*$/.test(before)
  const keyed = /\[\s*['"][^'"]*$/.test(before)
  const quoted = /(['"])[\w./-]*$/.test(before) && ((before.match(/'/g) || []).length % 2 === 1 || (before.match(/"/g) || []).length % 2 === 1)
  const word = ctx.matchBefore(/[A-Za-z_]\w*/)
  if (!ctx.explicit && !dotted && !keyed && !quoted && !(word && word.to - word.from >= 2)) return null
  if (inStringOrComment(ctx.state, ctx.pos) && !keyed && !quoted) return null
  let res = null
  try { res = await ask(ctx.state.doc.toString(), ctx.pos, ctx.explicit) } catch { return null }
  if (ctx.aborted || !res?.options?.length) return null
  const plainName = !dotted && !keyed && !quoted
  const options = res.options
    .filter((o) => !plainName || (o.detail !== 'builtin' && o.type !== 'keyword'))      // those come from the other lists
    .map((o) => ({ label: o.label, type: o.type, detail: o.detail, boost: o.boost || (plainName ? 1 : 0) }))
  return options.length ? { from: res.from, options, validFor: /^[\w$./-]*$/ } : null
}
// your own functions and classes in the suggestion list get their docstring / JSDoc beside them, like VS Code
function withOwnDocs(source, il, onlyDocumented = false) {
  return async (ctx) => {
    const r = await source(ctx)
    if (!r) return r
    const code = ctx.state.doc.toString()
    const options = []
    for (const o of r.options) {
      if (o.type !== 'function' && o.type !== 'class') { if (!onlyDocumented) options.push(o); continue }
      const d = il === 'python' ? pythonDefinition(code, o.label) : jsDefinition(code, o.label)
      if (d) options.push({ ...o, info: () => docElement(d) })
      else if (!onlyDocumented) options.push(o)
    }
    return options.length ? { ...r, options } : null
  }
}
// JS / TS: the language's own list of local names stays; this copy (with docs) wins the de-duplication
const mongoSource = (ctx) => mongoComplete(ctx.state.sliceDoc(0, ctx.pos), ctx.explicit)
const jsOwnDocs = withOwnDocs(jsLocalCompletion, 'javascript', true)
// ---- SQL: keywords (upper case), built-in functions (lower case, with their docs) and your tables and columns
// (built once the SQL pack has loaded — see langPacks.js)
let sqlBits = null
const sqlParts = (s) => (sqlBits ||= {
  keywords: s.keywordCompletionSource(s.PostgreSQL, true),
  functions: new Set(s.sqlFunctionNames()),
  options: s.sqlFunctionNames().map((name) => ({ label: name, type: 'function', detail: 'function', info: () => docElement(s.sqlFunctionDoc(name)) })),
})
let sqlSchemaCache = { schema: null, source: null }
const sqlSource = (info) => async (ctx) => {
  const s = packs.sql
  if (!s || inStringOrComment(ctx.state, ctx.pos)) return null
  const { keywords: sqlKeywords, functions: SQL_FUNCTIONS, options: sqlFunctionOptions } = sqlParts(s)
  const schema = info?.().schema
  if (sqlSchemaCache.schema !== schema) sqlSchemaCache = { schema, source: schema ? s.schemaCompletionSource({ dialect: s.PostgreSQL, schema, upperCaseKeywords: true }) : null }
  const fromSchema = sqlSchemaCache.source ? await sqlSchemaCache.source(ctx) : null
  if (fromSchema && /\.\w*$/.test(beforeCursor(ctx))) return fromSchema               // t. → its columns only
  const kw = await sqlKeywords(ctx)
  const word = ctx.matchBefore(/\w+/)
  if (!kw && !fromSchema && !word && !ctx.explicit) return null
  const from = kw?.from ?? fromSchema?.from ?? word?.from ?? ctx.pos
  const keywords = (kw?.options || []).filter((o) => !SQL_FUNCTIONS.has(o.label.toLowerCase()))   // UPPER → upper(), with docs
    .map((o) => { const d = s.sqlKeywordDoc(o.label); return d ? { ...o, info: () => docElement(d) } : o })
  return { from, options: [...(fromSchema?.options || []), ...keywords, ...sqlFunctionOptions], validFor: /^\w*$/ }
}
// ---- Bash: commands and keywords with their docs, your functions, and $variables
const BASH_KEYWORDS = ['if', 'then', 'else', 'elif', 'fi', 'for', 'while', 'until', 'do', 'done', 'case', 'esac', 'in', 'function', 'break', 'continue', 'return', 'select']
let bashCommandList = null
const bashCommandOptions = (b) => (bashCommandList ||= b.bashCommandNames().map((name) => ({ label: name, type: 'function', detail: 'command', info: () => docElement(b.bashCommandDoc(name)) })))
const bashSource = async (ctx) => {
  const b = packs.bash
  if (!b) return null
  const state = ctx.state
  if (/comment/i.test(syntaxTree(state).resolveInner(ctx.pos, -1).name)) return null
  const code = state.doc.toString()
  const dollar = ctx.matchBefore(/\$\{?\w*/)
  if (dollar) {
    const names = new Set()
    for (const m of code.matchAll(/(?:^|[\s;(])(?:local\s+|export\s+|readonly\s+|declare\s+(?:-\w+\s+)*)?([A-Za-z_]\w*)(?:\[[^\]]*\])?\+?=/gm)) names.add(m[1])
    for (const m of code.matchAll(/\b(?:for|select)\s+([A-Za-z_]\w*)\s+in\b/g)) names.add(m[1])
    for (const m of code.matchAll(/\bread\b([^\n;|&]*)/g)) for (const w of m[1].split(/\s+/)) if (/^[A-Za-z_]\w*$/.test(w)) names.add(w)
    const special = ['HOME', 'PATH', 'PWD', 'USER', 'RANDOM', '@', '#', '?', '1', '2']
    const start = dollar.from + (dollar.text.startsWith('${') ? 2 : 1)
    return { from: start, options: [...[...names].map((n) => ({ label: n, type: 'variable' })), ...special.map((n) => ({ label: n, type: 'constant', detail: 'shell' }))], validFor: /^\w*$/ }
  }
  const word = ctx.matchBefore(/[\w-]+/)
  if (!word && !ctx.explicit) return null
  if (word && word.text.startsWith('-')) return null
  const own = b.bashOwnFunctions(code).map((f) => ({ label: f.name, type: 'function', detail: 'your function', boost: 1, info: () => docElement({ code: f.code, doc: f.doc }) }))
  const keywords = BASH_KEYWORDS.map((k) => ({ label: k, type: 'keyword' }))
  return { from: word ? word.from : ctx.pos, options: [...own, ...bashCommandOptions(b), ...keywords], validFor: /^[\w-]*$/ }
}
// ---- CSS / HTML: the language's own suggestions, with docs beside properties, functions, tags and attributes
const withWebDocs = (source, describe) => async (ctx) => {
  const r = await source(ctx)
  if (!r) return r
  const options = []
  for (const o of r.options) { const d = describe(o); if (d) options.push({ ...o, info: () => docElement(d) }) }
  return options.length ? { ...r, options } : null
}
let webBits = null
const webParts = (w) => (webBits ||= {
  cssDocs: withWebDocs(w.cssCompletionSource, (o) => (o.type === 'property' ? w.cssPropertyDoc(o.label) : o.type === 'function' || /\($/.test(o.label) ? w.cssFunctionDoc(o.label.replace(/\($/, '')) : null)),
  htmlDocs: withWebDocs(w.htmlCompletionSource, (o) => (o.type === 'type' ? w.htmlTagDoc(o.label) : o.type === 'property' ? w.htmlAttributeDoc(o.label) : null)),
})
// this editor's `info()` ({ files, fileName }), for suggestions that read your other files (the types you import)
const editorInfo = Facet.define({ combine: (v) => v[0] || null })
const preferDocumented = (a, b) => a.label.localeCompare(b.label) || (b.info ? 1 : 0) - (a.info ? 1 : 0)
const completionFor = (lang, onTyping = true, autoImportSource = null, info = null) => [editorInfo.of(info), autocompletion({
  activateOnTyping: onTyping,
  icons: false,
  compareCompletions: preferDocumented,
  ...(lang === 'sql' ? { override: [sqlSource(info)] } : {}),
  ...(lang === 'bash' || lang === 'shell' ? { override: [bashSource] } : {}),
  ...(lang === 'python' ? { override: [kernelSource(info), pythonModulesWith(info), unlessModuleContext(withOwnDocs(localCompletionSource, 'python')), unlessModuleContext(globalCompletion), unlessModuleContext(pythonKeywords), ...(autoImportSource ? [autoImportSource] : [])] } : {}),
})]
const IMPORT_LANG = { python: 'python', javascript: 'javascript', js: 'javascript', typescript: 'typescript', ts: 'typescript', jsx: 'javascript', tsx: 'typescript' }
const inStringOrComment = (state, pos) => {
  const node = syntaxTree(state).resolveInner(pos, -1)
  return /String|Comment|Template/.test(node.name) || /String|Comment|Template/.test(node.parent?.name || '')
}
const PY_TYPE = { module: 'namespace', alias: 'namespace', default: 'namespace', class: 'class', function: 'function', variable: 'variable' }

/** Auto-import (VS Code): names from the standard library / Node / your other files that this file hasn't imported
 * yet; picking one adds the import line too. `info()` → { files, fileName } from the editor's current props. */
function makeAutoImportSource(lang, info) {
  const il = IMPORT_LANG[lang]
  if (!il) return null
  return async (ctx) => {
    const word = ctx.matchBefore(/[A-Za-z_$][\w$]*/)
    if (!word || (!ctx.explicit && word.to - word.from < 2)) return null
    const { state } = ctx
    if (state.sliceDoc(word.from - 1, word.from) === '.' || inStringOrComment(state, word.from)) return null
    const line = state.doc.lineAt(word.from).text
    if (/^\s*(import|from)\b/.test(line) || /^\s*export\s*\{/.test(line)) return null
    const { files, fileName } = info()
    const table = [...(il === 'python' ? pythonImportTable(await loadPythonData()) : jsImportTable()), ...projectImportTable(il, files, fileName)]
    const code = state.doc.toString()
    const bound = boundNames(il, code)
    const prefix = word.text[0]
    const seen = new Set()
    const options = []
    for (const e of table) {
      const local = e.kind === 'alias' ? e.alias : e.name
      if (local[0] !== prefix || bound.has(local) || seen.has(`${local}|${e.module}`)) continue
      seen.add(`${local}|${e.module}`)
      options.push({
        label: local,
        detail: e.file ? `${il === 'python' ? 'from ' : ''}${e.file}` : il === 'python' ? (e.kind === 'from' ? `from ${e.module}` : 'import') : e.module,
        info: `Adds: ${importText(il, e)}`,
        type: PY_TYPE[e.what || e.kind] || 'variable',
        boost: e.file ? 1 : -5,
        apply: (view, completion, from, to) => {
          const change = addImport(il, view.state.doc.toString(), e)
          const changes = view.state.changes([{ from, to, insert: local }, ...(change ? [change] : [])])
          view.dispatch({ changes, selection: { anchor: changes.mapPos(to, 1) }, annotations: pickedCompletion.of(completion), userEvent: 'input.complete', scrollIntoView: true })
        },
      })
    }
    return options.length ? { from: word.from, options, validFor: /^[\w$]*$/ } : null
  }
}

/** JS/TS: inside `from '…'` / `import('…')`, suggest the paths of your other files ('./lib/math.js', '../util'). */
function makeImportPathSource(lang, info) {
  const il = IMPORT_LANG[lang]
  if (il !== 'javascript' && il !== 'typescript') return null
  return (ctx) => {
    const line = ctx.state.doc.lineAt(ctx.pos)
    const m = /(?:\bfrom\s*|\bimport\s*\(?\s*)(['"])([\w\-./]*)$/.exec(line.text.slice(0, ctx.pos - line.from))
    if (!m) return null
    const { files, fileName } = info()
    const options = (files || []).filter((f) => f.name !== fileName && /\.(m?js|ts|json)$/.test(f.name))
      .map((f) => ({ label: jsSpecifier(il, fileName || '', f.name), type: 'file', detail: f.name }))
    return options.length ? { from: ctx.pos - m[2].length, options, validFor: /^[\w\-./]*$/ } : null
  }
}

// A name the cells above defined (the notebook): the running kernel's help for it
async function kernelHover(code, pos, signature) {
  const w = wordAt(code, pos)
  if (!w) return null
  try {
    const k = await signature(code, w.to)
    if (!k || k.error || !k.type) return null
    if (!k.signature && !k.doc) return k.value != null ? { code: `${k.name || w.name}: ${k.type}`, doc: k.value, from: w.from, to: w.to } : null
    return { code: `${k.name || w.name}${k.signature || ''}`, doc: k.doc || '', from: w.from, to: w.to }
  } catch { return null }
}

/** Hover docs: signature + description of the name under the mouse (lib/hoverDocs.js, lib/pythonDocs.js). */
// CSS (also inside HTML <style>) and HTML: what the parse tree says is under the mouse
function webHover(state, pos) {
  const w = packs.web
  if (!w) return null
  const tree = syntaxTree(state)
  for (const side of [1, -1]) {
    const node = tree.resolveInner(pos, side)
    if (!node || pos < node.from || pos > node.to) continue
    const text = state.sliceDoc(node.from, node.to)
    const at = (d) => (d ? { ...d, from: node.from, to: node.to } : null)
    switch (node.name) {
      case 'PropertyName': return at(w.cssPropertyDoc(text))
      case 'Callee': return at(w.cssFunctionDoc(text))
      case 'PseudoClassName': return at(w.cssPseudoDoc(text))
      case 'AtKeyword': return at(w.cssAtRuleDoc(text))
      case 'TagName': return at(w.htmlTagDoc(text))
      case 'AttributeName': return at(w.htmlAttributeDoc(text))
      default:
    }
  }
  return null
}
// A PostgreSQL error as a problem; "function upper(unknown, unknown) does not exist" also shows the real signature
function sqlProblem(p) {
  let message = p.message
  const fn = /^function ([\w.]+)\(/.exec(message || '')
  const known = fn && packs.sql?.sqlFunctionDoc(fn[1].split('.').pop())
  if (known) message += `\nExpected: ${known.code}`
  else if (p.hint) message += `\n${p.hint}`
  return { line: p.line, col: p.col, severity: 'error', message, source: 'PostgreSQL', code: p.code }
}
// Bash's tree (a stream parser) names its tokens in lower case. Strings still get docs: "Hi $name" → $name.
const inShellComment = (state, pos) => /comment/i.test(syntaxTree(state).resolveInner(pos, -1).name)

const HOVER_LANGS = new Set(['sql', 'bash', 'shell', 'css', 'html'])
// parameter hints beyond Python / JS / TS: SQL functions, CSS functions (also in HTML <style>)
const HINT_LANG = { sql: 'sql', css: 'css', html: 'css' }
function makeHoverDocs(lang, info) {
  const il = IMPORT_LANG[lang]
  if (!il && !HOVER_LANGS.has(lang)) return []
  return hoverTooltip(async (view, pos) => {
    if (signatureOpen(view.state)) return null                                           // the parameter hint is showing
    if (lang === 'bash' || lang === 'shell' ? inShellComment(view.state, pos) : inStringOrComment(view.state, pos)) return null
    const code = view.state.doc.toString()
    const { files, signature } = info()
    let res
    if (lang === 'sql') res = packs.sql?.sqlHover(code, pos, info().schema)
    else if (lang === 'bash' || lang === 'shell') res = packs.bash?.bashHover(code, pos)
    else if (lang === 'css' || lang === 'html') res = webHover(view.state, pos)
    else if (il === 'python') {
      const all = withImportedClasses(code, [], null, info().cells?.())                    // a notebook: classes from the other cells
      res = await withFullDoc(pythonLookup(all, pos, await loadPythonDataFor(code), files))      // the whole docstring
      if (!res && signature) res = await kernelHover(code, pos, signature)                // the notebook: ask the kernel
    } else res = jsHover(code, pos, files, info().fileName)
    if (!res || signatureOpen(view.state)) return null                                  // the hint opened meanwhile
    return {
      pos: res.from, end: res.to, above: true,
      create: () => {
        const dom = document.createElement('div')
        dom.className = 'cm-hover-doc'
        const head = renderSignature(res.code); head.classList.add('hd-code')         // one parameter per line
        dom.append(head)
        if (res.doc) { const d = renderDoc(res.doc); d.classList.add('hd-doc'); dom.append(d) }    // formatted like VS Code
        if (res.where) { const w = document.createElement('div'); w.className = 'hd-where'; w.textContent = `from ${res.where}`; dom.append(w) }
        return { dom }
      },
    }
  }, { hoverTime: 350 })
}

// Folding for Bash (and any language without its own): a line folds when the lines under it are indented more.
const indentFold = foldService.of((state, from) => {
  const line = state.doc.lineAt(from)
  const indent = (t) => /^\s*/.exec(t)[0].replace(/\t/g, '    ').length
  if (!line.text.trim()) return null
  const base = indent(line.text)
  let end = null
  for (let n = line.number + 1; n <= state.doc.lines; n++) {
    const l = state.doc.line(n)
    if (!l.text.trim()) continue
    if (indent(l.text) <= base) break
    end = l.to
  }
  return end ? { from: line.to, to: end } : null
})
const chevron = (open) => {
  const span = document.createElement('span')
  span.className = `cm-fold-marker ${open ? 'cm-fold-open' : 'cm-fold-closed'}`
  span.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>'
  span.title = open ? 'Fold (⌘/Ctrl + Alt + [)' : 'Unfold (⌘/Ctrl + Alt + ])'
  return span
}
const foldParts = (on, lang) => (on ? [codeFolding({ placeholderText: '⋯' }), foldGutter({ markerDOM: chevron }), ...(lang === 'bash' || lang === 'shell' ? [indentFold] : [])] : [])
const guideParts = (on) => (on ? indentationMarkers({
  highlightActiveBlock: true, markerType: 'codeOnly', thickness: 1, activeThickness: 1,
  colors: { light: 'var(--code-indent-guide)', dark: 'var(--code-indent-guide)', activeLight: 'var(--code-indent-guide-active)', activeDark: 'var(--code-indent-guide-active)' },
}) : [])
// VS Code: Alt + click adds a cursor, Shift + Alt + drag selects a column (⌘/Ctrl + Alt + ↑/↓ add cursors too)
const multiCursor = [
  EditorState.allowMultipleSelections.of(true),
  EditorView.clickAddsSelectionRange.of((e) => e.altKey && !e.shiftKey),
  rectangularSelection({ eventFilter: (e) => e.altKey && e.shiftKey }),
]

// Built-in data types (int, list, str · string, number, Array, Map · INTEGER, TEXT) get their own colour: the syntax tree
// says which tokens are names or types (so the word inside a string or comment is left alone), the list in
// lib/codeColors.js says which of those are built-in.
const builtinMark = Decoration.mark({ class: 'cm-tk-builtin' })
function builtinTypes(lang, nodeNames) {
  const names = new Set(nodeNames)
  const build = (view) => {
    const b = new RangeSetBuilder()
    for (const { from, to } of view.visibleRanges) {
      syntaxTree(view.state).iterate({
        from, to,
        enter: (n) => {
          if (names.has(n.name) && n.to - n.from < 40 && isBuiltinType(lang, view.state.doc.sliceString(n.from, n.to))) b.add(n.from, n.to, builtinMark)
        },
      })
    }
    return b.finish()
  }
  return ViewPlugin.fromClass(class {
    constructor(view) { this.decorations = build(view) }
    update(u) { if (u.docChanged || u.viewportChanged || syntaxTree(u.startState) !== syntaxTree(u.state)) this.decorations = build(u.view) }
  }, { decorations: (v) => v.decorations })
}
const jsTypes = makeJsTypeCompletions(syntaxTree, (state) => state.facet(editorInfo)?.())    // n: string → n. lists String's methods (and Array, Map, Date…); your types, imported ones too

// auto-close brackets (the setting) — plus `{` in Python f-strings and `${` in JS / TS template literals
const STRING_BRACES = { python: fStringBraces, javascript: templateBraces, typescript: templateBraces }
const bracketParts = (on, lang) => (on ? [closeBrackets(), ...(STRING_BRACES[IMPORT_LANG[lang]] ? [STRING_BRACES[IMPORT_LANG[lang]]] : [])] : [])

function languageFor(lang, schema) {
  switch (lang) {
    case 'python': return [python(), builtinTypes('python', ['VariableName'])]
    case 'javascript': case 'js': return [javascript(), javascriptLanguage.data.of({ autocomplete: jsGlobals }), javascriptLanguage.data.of({ autocomplete: jsTypes }), javascriptLanguage.data.of({ autocomplete: jsKeywords }), javascriptLanguage.data.of({ autocomplete: jsOwnDocs }), builtinTypes('javascript', ['VariableName'])]
    // mongosh: JavaScript's colours, MongoDB's completions, and no syntax check (`use shop` isn't JavaScript)
    case 'mongodb': return [javascriptLanguage, javascriptLanguage.data.of({ autocomplete: mongoSource })]
    case 'jsx': return [javascript({ jsx: true }), javascriptLanguage.data.of({ autocomplete: jsGlobals }), javascriptLanguage.data.of({ autocomplete: jsTypes }), javascriptLanguage.data.of({ autocomplete: jsKeywords }), javascriptLanguage.data.of({ autocomplete: jsOwnDocs }), builtinTypes('jsx', ['VariableName'])]
    case 'typescript': case 'ts': return [javascript({ typescript: true }), typescriptLanguage.data.of({ autocomplete: jsGlobals }), typescriptLanguage.data.of({ autocomplete: jsTypes }), typescriptLanguage.data.of({ autocomplete: jsKeywords }), typescriptLanguage.data.of({ autocomplete: jsOwnDocs }), builtinTypes('typescript', ['TypeName', 'VariableName'])]
    case 'tsx': return [javascript({ typescript: true, jsx: true }), typescriptLanguage.data.of({ autocomplete: jsGlobals }), typescriptLanguage.data.of({ autocomplete: jsTypes }), typescriptLanguage.data.of({ autocomplete: jsKeywords }), typescriptLanguage.data.of({ autocomplete: jsOwnDocs }), builtinTypes('tsx', ['TypeName', 'VariableName'])]
    // SQL, Bash, HTML and CSS come from their packs (langPacks.js): plain text until the pack has loaded
    case 'sql': { const s = packs.sql; return s ? [s.sql({ dialect: s.PostgreSQL, schema: schema || undefined, upperCaseKeywords: true }), builtinTypes('sql', ['Type', 'Keyword', 'Builtin', 'Identifier'])] : [] }
    case 'bash': case 'shell': return packs.bash ? packs.bash.shellLanguage : []
    case 'html': { const w = packs.web; return w ? [w.html({ autoCloseTags: true, matchClosingTags: true }), w.htmlLanguage.data.of({ autocomplete: webParts(w).htmlDocs }), w.cssLanguage.data.of({ autocomplete: webParts(w).cssDocs })] : [] }
    case 'css': { const w = packs.web; return w ? [w.css(), w.cssLanguage.data.of({ autocomplete: webParts(w).cssDocs })] : [] }
    default: return []
  }
}

/**
 * Props: value, onChange(text), lang ('python' | 'javascript' | 'typescript' | 'jsx' | 'tsx' | 'sql' | 'bash'),
 * onRun() for ⌘/Ctrl+Enter, schema ({table: [columns]}) for SQL completion, tabSize, placeholder, minHeight, label.
 * Optional (the Python notebook uses them for Jupyter-style keys): keys {'Shift-Enter' | 'Alt-Enter' | 'Escape': fn}
 * — Escape still closes an open suggestion list first —, onFocus(), lineNumbers (default true).
 */
// ---------------------------------------------------------------------------- problems (VS Code style)
// Checked as you type (after a short pause): Python and Bash on the server (compiler + Pyflakes, ShellCheck — in the
// sandbox), JavaScript / TypeScript / JSX / HTML / CSS from the editor's own parse tree. Errors from a run (a
// traceback, a type error…) come in through the `problems` prop and last until the code changes.
const SERVER_CHECKED = { python: 'python', bash: 'bash', shell: 'bash' }
// "check again now" (new errors from a run): the linter only re-runs on edits or when asked through needsRefresh
const recheck = StateEffect.define()
const wantsRecheck = (u) => u.transactions.some((tr) => tr.effects.some((e) => e.is(recheck)))
const TREE_CHECKED = new Set(['javascript', 'js', 'jsx', 'typescript', 'ts', 'tsx', 'html', 'css'])

// VS Code style: the message shows when you hover the wavy underline (or the gutter marker); the bar under the editor
// only counts the problems. Clicking the bar, or F8 / Shift+F8, moves to the next / previous problem and opens the same
// card there (it closes when you type, move the cursor or press Escape).
const peekAt = StateEffect.define()                    // { index } of the problem to show, or null to close
const peekField = StateField.define({
  create: () => null,
  update(value, tr) {
    for (const e of tr.effects) if (e.is(peekAt)) return e.value
    return value && (tr.docChanged || tr.selection) ? null : value
  },
  provide: (f) => showTooltip.compute([f], (state) => {
    const peek = state.field(f)
    if (!peek) return null
    const list = problemList(state)
    const d = list[peek.index]
    if (!d) return null
    return {
      pos: d.from, above: false, strictSide: false,
      create: (view) => {
        const dom = document.createElement('div')
        dom.className = 'cm-problem-peek cm-tooltip-lint'
        const body = document.createElement('div')
        body.className = `cm-diagnostic cm-diagnostic-${d.severity}`
        body.textContent = d.message
        if (d.source) { const src = document.createElement('div'); src.className = 'cm-diagnosticSource'; src.textContent = d.source; body.appendChild(src) }
        const head = document.createElement('div')
        head.className = 'cm-peek-head'
        const label = document.createElement('span')
        label.textContent = `${peek.index + 1} of ${list.length} problem${list.length === 1 ? '' : 's'} · F8 next`
        const btn = (text, title, fn) => {
          const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.title = title
          b.addEventListener('mousedown', (e) => { e.preventDefault(); fn(view) })
          return b
        }
        head.append(label, btn('↑', 'Previous problem (Shift+F8)', (v) => goProblem(v, -1)), btn('↓', 'Next problem (F8)', (v) => goProblem(v, 1)),
          btn('✕', 'Close (Esc)', (v) => v.dispatch({ effects: peekAt.of(null) })))
        dom.append(body)
        if (d.actions?.length) {
          const fixes = document.createElement('div')
          fixes.className = 'cm-peek-fixes'
          for (const a of d.actions) {
            const b = document.createElement('button'); b.type = 'button'; b.className = 'cm-peek-fix'; b.textContent = a.name
            b.addEventListener('mousedown', (e) => { e.preventDefault(); view.dispatch({ effects: peekAt.of(null) }); a.apply(view, d.from, d.to) })
            fixes.append(b)
          }
          dom.append(fixes)
        }
        dom.append(head)
        return { dom }
      },
    }
  }),
})

function problemList(state) {
  const list = []
  forEachDiagnostic(state, (d, from, to) => list.push({ ...d, from, to }))
  return list.sort((a, b) => a.from - b.from)
}

/** Move to the next (dir 1) or previous (-1) problem from the cursor, wrapping around, and open its card. */
function goProblem(view, dir) {
  const list = problemList(view.state)
  if (!list.length) return false
  const head = view.state.selection.main.head
  const open = view.state.field(peekField, false)
  let i
  if (open && list[open.index]) i = (open.index + dir + list.length) % list.length
  else if (dir > 0) { i = list.findIndex((d) => d.from > head); if (i < 0) i = 0 }
  else { i = list.findLastIndex((d) => d.from < head); if (i < 0) i = list.length - 1 }
  const d = list[i]
  view.dispatch({ selection: { anchor: d.from }, scrollIntoView: true })
  view.dispatch({ effects: peekAt.of({ index: i }) })   // after the move, which would close it
  view.focus()
  return true
}

const problemKeys = [
  { key: 'F8', run: (v) => goProblem(v, 1), preventDefault: true },
  { key: 'Shift-F8', run: (v) => goProblem(v, -1), preventDefault: true },
  { key: 'Mod-Shift-m', run: (v) => goProblem(v, 1), preventDefault: true },
  { key: 'Escape', run: (v) => { if (!v.state.field(peekField, false)) return false; v.dispatch({ effects: peekAt.of(null) }); return true } },
  { key: 'Mod-.', run: (v) => quickFixAtCursor(v), preventDefault: true },
]

/** ⌘/Ctrl + . — open the problem under the cursor (or the nearest one on its line) with its quick fixes. */
function quickFixAtCursor(view) {
  const list = problemList(view.state)
  const head = view.state.selection.main.head
  const line = view.state.doc.lineAt(head)
  let i = list.findIndex((d) => d.from <= head && head <= d.to)
  if (i < 0) i = list.findIndex((d) => d.from >= line.from && d.from <= line.to)
  if (i < 0) { flashStatus(view, 'No problem here to fix', 'bad'); return true }
  view.dispatch({ effects: peekAt.of({ index: i }) })
  return true
}

// A short message in the status bar ("Formatted", "Couldn't format: …"), cleared after a few seconds.
const flash = StateEffect.define()
// the last message, so a bar that appears because of it (notebook cells have none until needed) can still show it
const flashField = StateField.define({
  create: () => null,
  update: (v, tr) => { for (const e of tr.effects) if (e.is(flash)) return { ...e.value, at: Date.now() }; return v },
})
export function flashStatus(view, text, tone = '') { view.dispatch({ effects: flash.of({ text, tone }) }) }

const LANG_LABEL = { python: 'Python', mongodb: 'MongoDB', javascript: 'JavaScript', js: 'JavaScript', jsx: 'JavaScript JSX', typescript: 'TypeScript', ts: 'TypeScript', tsx: 'TypeScript JSX', sql: 'SQL', bash: 'Bash', shell: 'Bash', html: 'HTML', css: 'CSS' }

/** The bar under the editor. `full` (VS Code's status bar): problems · message · Ln/Col · selection · Spaces · language ·
 * Format. Otherwise (notebook cells, or the status bar turned off) only the problem count, and only while there are
 * problems. `info()` → { lang, tab, lintOn, format } from the editor's current props. */
const statusBar = (full, info) => (view) => {
  const dom = document.createElement('div')
  dom.className = `cm-problems-bar ${full ? 'cm-status-bar' : ''}`
  const left = document.createElement('button')
  left.type = 'button'
  left.className = 'sb-left'
  left.tabIndex = -1
  left.title = 'Go to the next problem (F8 · Shift+F8 for the previous one). Hover an underline to read its message; ⌘/Ctrl + . shows its quick fixes.'
  left.addEventListener('mousedown', (e) => { e.preventDefault(); goProblem(view, 1) })
  const msg = document.createElement('span')
  msg.className = 'sb-msg'
  const right = document.createElement('span')
  right.className = 'sb-right'
  const pos = document.createElement('button'); pos.type = 'button'; pos.tabIndex = -1; pos.title = 'Go to line (Ctrl + G)'
  pos.addEventListener('mousedown', (e) => { e.preventDefault(); gotoLine(view) })
  const sel = document.createElement('span'); sel.className = 'sb-item'
  const spaces = document.createElement('span'); spaces.className = 'sb-item'
  const langEl = document.createElement('span'); langEl.className = 'sb-item'
  const fmt = document.createElement('button'); fmt.type = 'button'; fmt.tabIndex = -1; fmt.title = 'Format document (Shift + Alt + F)'; fmt.textContent = '{ } Format'
  fmt.addEventListener('mousedown', (e) => { e.preventDefault(); info().format?.() })
  if (full) { right.append(sel, pos, spaces, langEl, fmt); dom.append(left, msg, right) } else { dom.append(left, msg) }
  let timer = null
  const show = (m) => {
    clearTimeout(timer)
    msg.textContent = m.text
    msg.className = `sb-msg ${m.tone || ''}`
    msg.title = m.text
    const life = m.tone === 'bad' ? 7000 : 2500
    timer = setTimeout(() => { msg.textContent = ''; msg.className = 'sb-msg'; msg.title = ''; paint(view.state) }, Math.max(500, life - (Date.now() - (m.at || Date.now()))))
  }
  const paint = (state) => {
    const { lang, tab, lintOn } = info()
    const list = []
    forEachDiagnostic(state, (d) => list.push(d))
    const c = countProblems(list)
    const part = (n, cls, word) => (n ? `<span class="${cls}">${cls === 'pb-error' ? '⊗' : cls === 'pb-warning' ? '⚠' : 'ⓘ'} <b>${n}</b> ${word}${n === 1 ? '' : 's'}</span>` : '')
    const counts = part(c.error, 'pb-error', 'error') + part(c.warning, 'pb-warning', 'warning') + part(c.info, 'pb-info', 'note')
    left.innerHTML = counts || (lintOn ? '<span class="sb-ok">✓ No problems</span>' : '')
    left.disabled = !counts
    if (!full) { if (!msg.textContent) msg.innerHTML = counts ? '<span class="pb-hint">F8 next problem · ⌘/Ctrl + . fixes</span>' : ''; return }
    const main = state.selection.main
    const line = state.doc.lineAt(main.head)
    pos.textContent = `Ln ${line.number}, Col ${main.head - line.from + 1}`
    const n = state.selection.ranges.length
    const chars = state.selection.ranges.reduce((sum, r) => sum + (r.to - r.from), 0)
    sel.textContent = n > 1 ? `${n} cursors` : chars ? `(${chars} selected)` : ''
    sel.hidden = !sel.textContent
    spaces.textContent = `Spaces: ${tab}`
    langEl.textContent = LANG_LABEL[lang] || ''
    fmt.hidden = !canFormat(lang)
  }
  const recent = view.state.field(flashField, false)
  if (recent && Date.now() - recent.at < 6000) show(recent)
  paint(view.state)
  return {
    dom,
    update: (u) => {
      for (const tr of u.transactions) for (const e of tr.effects) if (e.is(flash)) show({ ...e.value, at: Date.now() })
      paint(u.state)
    },
    destroy: () => clearTimeout(timer),
  }
}

/** Format document: only the part that changed is replaced, so the cursor and undo history stay sensible. */
async function formatView(view, lang, tab) {
  if (!canFormat(lang)) { flashStatus(view, 'No formatter for this language', 'bad'); return false }
  const before = view.state.doc.toString()
  let after
  try { after = await formatCode(lang, before, tab) } catch (e) { if (view.dom.isConnected) flashStatus(view, `Couldn't format: ${e.message}`, 'bad'); return false }
  if (!view.dom.isConnected) return false
  if (view.state.doc.toString() !== before) { flashStatus(view, 'The code changed while formatting — try again', 'bad'); return false }
  if (after === before) { flashStatus(view, 'Already formatted ✓', 'good'); return true }
  let s = 0
  while (s < before.length && s < after.length && before[s] === after[s]) s++
  let e1 = before.length
  let e2 = after.length
  while (e1 > s && e2 > s && before[e1 - 1] === after[e2 - 1]) { e1--; e2-- }
  view.dispatch({ changes: { from: s, to: e1, insert: after.slice(s, e2) }, userEvent: 'format', scrollIntoView: true })
  flashStatus(view, 'Formatted ✓', 'good')
  return true
}

// Editor parts the settings switch on and off (lib/editorSettings.js: Playground → Editor settings)
const tabParts = (n) => [EditorState.tabSize.of(n), indentUnit.of(' '.repeat(n))]
const gutterParts = (on) => (on ? [lineNumbers(), highlightActiveLineGutter()] : [])

/** The Playground's other Python files this code imports, as {module name: source} — so the server can check
 * calls to `from utils import add` / `utils.add(…)` against the real signatures. */
function importedPythonFiles(code, files = [], current = '') {
  const out = {}
  for (const f of files || []) {
    if (!f || f.name === current) continue
    const mod = pythonModuleOf(f.name)
    if (!mod || out[mod] !== undefined) continue
    const esc = mod.replace(/\./g, '\\.')
    if (new RegExp(`^\\s*(?:from\\s+${esc}\\s+import|import\\s+(?:[\\w.]+\\s*(?:as\\s+\\w+)?\\s*,\\s*)*${esc}\\b)`, 'm').test(code)) out[mod] = String(f.content || '')
  }
  return out
}

export default function CodeMirrorEditor({ value, onChange, lang, onRun, schema, tabSize = 4, placeholder, minHeight = 120, label = 'Code editor', keys, onFocus, lineNumbers: showLineNumbers = true, problems, check = 'auto', files, fileName, controller, statusBar: showStatus = true, onSave, complete, signature, lintContext, lintKey, checkSql, packTick }) {
  const host = useRef(null)
  // which settings this editor follows: the side panel's, the Playground page's or the lessons' (lib/editorSettings.js)
  const [area, setArea] = useState('lessons')
  const areaRef = useRef(area)
  areaRef.current = area
  useLayoutEffect(() => { setArea(areaOf(host.current)) }, [])
  const settings = useEditorSettings(area)
  const tab = effectiveTabSize(settings.tabSize, tabSize)
  const wrapConf = useRef(new Compartment())
  const bracketsConf = useRef(new Compartment())
  const activeLineConf = useRef(new Compartment())
  const cursorConf = useRef(new Compartment())
  const spaceConf = useRef(new Compartment())
  const tabConf = useRef(new Compartment())
  const view = useRef(null)
  const onChangeRef = useRef(onChange)
  const onRunRef = useRef(onRun)
  const langConf = useRef(new Compartment())
  const completionConf = useRef(new Compartment())
  onChangeRef.current = onChange
  onRunRef.current = onRun
  const keysRef = useRef(keys)
  const onFocusRef = useRef(onFocus)
  keysRef.current = keys
  onFocusRef.current = onFocus
  const gutterConf = useRef(new Compartment())
  const lintConf = useRef(new Compartment())
  const barConf = useRef(new Compartment())
  const barShown = useRef(null)
  const foldConf = useRef(new Compartment())
  const guideConf = useRef(new Compartment())
  const hoverConf = useRef(new Compartment())
  const importConf = useRef(new Compartment())
  // what the status bar, hover docs, auto-import and quick fixes read (refs: the extensions outlive renders)
  const infoRef = useRef({})
  const fullBar = showStatus && settings.statusBar !== false
  infoRef.current = { complete, signature, schema, lang, tab, lintOn: settings.problems !== false && Boolean(SERVER_CHECKED[lang] || TREE_CHECKED.has(lang) || (lang === 'sql' && checkSql)), files: files || [], fileName, format: () => view.current && formatView(view.current, lang, tab), autoImport: settings.autoImport !== false, formatOnSave: settings.formatOnSave, cells: lintContext }
  const info = () => infoRef.current
  // hover docs and parameter hints (Python, JavaScript, TypeScript)
  const aidParts = () => [
    ...(settings.hoverDocs !== false ? [makeHoverDocs(lang, info)] : []),
    ...(settings.parameterHints !== false && (IMPORT_LANG[lang] || HINT_LANG[lang]) ? [signatureHelp(IMPORT_LANG[lang] || HINT_LANG[lang], info)] : []),
  ]
  const onSaveRef = useRef(onSave)
  onSaveRef.current = onSave
  const flashUntil = useRef(0)          // the problems-only bar stays up while it shows a message
  const barMode = useRef(fullBar ? 'full' : 'problems')
  barMode.current = fullBar ? 'full' : 'problems'
  // what the linter reads (kept in refs: the linter outlives renders)
  const langRef = useRef(lang)
  const checkRef = useRef(check)
  const lintContextRef = useRef(lintContext)
  lintContextRef.current = lintContext
  const checkSqlRef = useRef(checkSql)
  checkSqlRef.current = checkSql
  const runProblems = useRef({ doc: null, list: [] })
  langRef.current = lang
  checkRef.current = check
  const lintSource = useRef(async (v) => {
    const state = v.state
    const doc = state.doc.toString()
    let list = []
    const mode = checkRef.current
    const l = langRef.current
    if (mode && doc.trim()) {
      if (SERVER_CHECKED[l]) {
        // the notebook passes its other cells: calls to functions defined there are checked as well
        const context = SERVER_CHECKED[l] === 'python' ? lintContextRef.current?.() : undefined
        const modules = SERVER_CHECKED[l] === 'python' ? importedPythonFiles(doc, infoRef.current.files, infoRef.current.fileName) : undefined
        try { list = (await api.lintCode(SERVER_CHECKED[l], doc, mode === 'syntax' ? 'syntax' : 'full', context, modules)).problems || [] } catch { list = [] }
      } else if (l === 'sql' && checkSqlRef.current) {
        // PostgreSQL itself checks the script (planned, not run — see lib/sqlEngine.checkScript)
        try { list = (await checkSqlRef.current(doc)).map(sqlProblem) } catch { list = [] }
        if (state.doc.toString() !== v.state.doc.toString()) return []
      } else if (TREE_CHECKED.has(l)) {
        const tree = ensureSyntaxTree(state, state.doc.length, 300) || syntaxTree(state)
        list = treeSyntaxProblems(tree, state.doc)
        // wrong number of arguments: sum(2, 3, 2) → "Expected 2 arguments, but got 3." (errors in TS, warnings in JS)
        // CSS (and HTML <style>): unknown properties and invalid values, like VS Code
        if ((l === 'css' || l === 'html') && packs.web && tree.length >= state.doc.length) {
          try { list = list.concat(packs.web.cssProblems(state.doc, tree)) } catch { /* never block the other problems */ }
        }
        const il = IMPORT_LANG[l]
        if (il && tree.length >= state.doc.length) {
          try { list = list.concat(jsCallProblems(doc, tree, { ts: il === 'typescript', files: infoRef.current.files, fileName: infoRef.current.fileName })) } catch { /* never block the other problems */ }
        }
      }
    }
    const fromRun = runProblems.current
    if (fromRun.doc === doc) {
      // the run's checker (tsc) may report what the live check already shows: keep one of each
      const first = (m) => String(m || '').split('\n')[0]
      const seen = new Set(fromRun.list.map((p) => `${p.line}|${first(p.message)}`))
      // a run's TypeError for a call the live check already flags (wrong number of arguments) is the same mistake
      const callLines = new Set(list.filter((p) => p.code === 'reportCallIssue').map((p) => p.line))
      list = list.filter((p) => !seen.has(`${p.line}|${first(p.message)}`))
        .concat(fromRun.list.filter((p) => !(callLines.has(p.line) && /^TypeError\b.*argument/.test(p.message || ''))))
    }
    if (!list.length) return []
    // quick fixes (💡): the import table and the names that "did you mean" may suggest
    const il = IMPORT_LANG[l] || l
    let ctx = { indent: infoRef.current.tab || 4 }
    if (il === 'python') {
      const data = await loadPythonData()
      ctx = { ...ctx, imports: [...pythonImportTable(data), ...projectImportTable('python', infoRef.current.files, infoRef.current.fileName)], builtins: (data.modules.builtins?.members || []).map((m) => m[0]) }
    } else if (il === 'javascript' || il === 'typescript') {
      ctx = { ...ctx, imports: [...jsImportTable(), ...projectImportTable(il, infoRef.current.files, infoRef.current.fileName)], builtins: JS_GLOBAL_NAMES }
    }
    return list.map((p) => {
      const d = toDiagnostic(state.doc, p)
      const fixes = quickFixes(il, p, ctx, doc)
      if (fixes.length) {
        d.actions = fixes.map((f) => ({
          name: f.name,
          apply: (view, from, to) => {
            const changes = f.edit(view.state.doc.toString(), from, to)
            if (changes?.length) view.dispatch({ changes, userEvent: 'input.quickfix', scrollIntoView: true })
            view.focus()
          },
        }))
      }
      return d
    })
  })
  const lintParts = (on) => (on ? [linter((v) => lintSource.current(v), { delay: 700, needsRefresh: wantsRecheck, hoverTime: 150 }), lintGutter({ hoverTime: 150 }), peekField, Prec.high(keymap.of(problemKeys))] : [])
  // suggestions (with auto-import) for the current language and settings
  const langCompletionParts = () => {
    const auto = settings.autoImport !== false ? makeAutoImportSource(lang, info) : null
    return [
      completionConf.current.reconfigure(completionFor(lang, settings.suggestions, auto, info)),
      importConf.current.reconfigure(lang !== 'python' && auto ? EditorState.languageData.of(() => [{ autocomplete: auto }, ...(makeImportPathSource(lang, info) ? [{ autocomplete: makeImportPathSource(lang, info) }] : [])]) : []),
    ]
  }
  const custom = (key) => (view) => { const fn = keysRef.current?.[key]; if (!fn) return false; fn(view); return true }

  useEffect(() => {
    const state = EditorState.create({
      doc: value ?? '',
      extensions: [
        gutterConf.current.of(gutterParts(showLineNumbers && settings.lineNumbers)),
        history(),
        cursorConf.current.of(drawSelection({ cursorBlinkRate: settings.cursorBlink ? 1200 : 0 })),
        indentOnInput(),
        bracketMatching(),
        bracketsConf.current.of(bracketParts(settings.closeBrackets, lang)),
        completionConf.current.of(completionFor(lang, settings.suggestions, settings.autoImport !== false ? makeAutoImportSource(lang, info) : null, info)),
        importConf.current.of(lang !== 'python' && settings.autoImport !== false && IMPORT_LANG[lang] ? EditorState.languageData.of(() => [{ autocomplete: makeAutoImportSource(lang, info) }, ...(makeImportPathSource(lang, info) ? [{ autocomplete: makeImportPathSource(lang, info) }] : [])]) : []),
        hoverConf.current.of(aidParts()),
        foldConf.current.of(foldParts(settings.folding !== false, lang)),
        guideConf.current.of(guideParts(settings.indentGuides !== false)),
        multiCursor,
        flashField,
        tooltips({ parent: document.body }),     // render suggestion popups at page level so card edges can't clip them
        activeLineConf.current.of(settings.highlightLine ? highlightActiveLine() : []),
        highlightSelectionMatches(),
        syntaxHighlighting(highlight),
        theme,
        tabConf.current.of(tabParts(tab)),
        wrapConf.current.of(settings.wordWrap ? EditorView.lineWrapping : []),
        spaceConf.current.of(settings.showWhitespace ? highlightWhitespace() : []),
        Prec.highest(keymap.of([
          { key: 'Mod-=', run: () => { changeFontSize(1, areaRef.current); return true } },   // bigger / smaller / reset text — in this editor's area
          { key: 'Mod-+', run: () => { changeFontSize(1, areaRef.current); return true } },
          { key: 'Mod--', run: () => { changeFontSize(-1, areaRef.current); return true } },
          { key: 'Mod-0', run: () => { changeFontSize(0, areaRef.current); return true } },
          { key: 'Mod-Enter', run: () => { onRunRef.current?.(); return true } },
          { key: 'Shift-Alt-f', run: (v) => { formatView(v, infoRef.current.lang, infoRef.current.tab); return true }, preventDefault: true },
          { key: 'Ctrl-g', run: gotoLine, preventDefault: true },
          { key: 'Mod-s', preventDefault: true, run: (v) => {           // never the browser's "Save page" dialog
            const save = () => { const r = onSaveRef.current?.(); if (!onSaveRef.current) flashStatus(v, 'Your code is saved automatically ✓', 'good'); return r }
            if (infoRef.current.formatOnSave && canFormat(infoRef.current.lang)) formatView(v, infoRef.current.lang, infoRef.current.tab).then(save)
            else save()
            return true
          } },
          { key: 'Ctrl-Enter', run: () => { onRunRef.current?.(); return true } },   // Jupyter runs on Ctrl+Enter on a Mac too
          { key: 'Tab', run: acceptCompletion },     // Tab takes the highlighted suggestion; with no list open it indents
          { key: 'Tab', run: (v) => {                // the notebook (Jupyter): Tab after a name or a dot asks the kernel
            if (!infoRef.current.complete || completionStatus(v.state)) return false
            const sel = v.state.selection.main
            if (!sel.empty) return false
            const line = v.state.doc.lineAt(sel.head)
            return /[\w.]$/.test(line.text.slice(0, sel.head - line.from)) ? startCompletion(v) : false
          } },
          { key: 'Shift-Enter', run: custom('Shift-Enter') },
          { key: 'Shift-Tab', run: (v) => (v.state.selection.main.empty && completionStatus(v.state) !== 'active' ? custom('Shift-Tab')(v) : false) },   // Jupyter: help for the name at the cursor
          { key: 'Alt-Enter', run: custom('Alt-Enter') },
          { key: 'Ctrl-Shift--', run: custom('Split') },          // Jupyter: split the cell at the cursor
          { key: 'Ctrl-_', run: custom('Split') },                // (the same keys, reported as the shifted character)
          { key: 'Escape', run: (v) => (completionStatus(v.state) || v.state.field(peekField, false) ? false : custom('Escape')(v)) },   // an open list or problem card closes first
        ])),
        EditorView.updateListener.of((u) => { if (u.focusChanged && u.view.hasFocus) onFocusRef.current?.() }),
        keymap.of([...closeBracketsKeymap, ...completionKeymap, ...searchKeymap, ...historyKeymap, ...foldKeymap, ...defaultKeymap, indentWithTab]),
        langConf.current.of(languageFor(lang, schema)),
        lintConf.current.of(lintParts(settings.problems !== false)),
        barConf.current.of([]),
        EditorView.updateListener.of((u) => {   // the status bar always; the problems-only bar while there's something in it
          let n = 0
          forEachDiagnostic(u.state, () => { n += 1 })
          if (u.transactions.some((tr) => tr.effects.some((e) => e.is(flash)))) flashUntil.current = Date.now() + 6000
          const want = barMode.current === 'full' ? 'full' : n > 0 || Date.now() < flashUntil.current ? 'problems' : null
          if (want !== barShown.current && (want || barMode.current !== 'full')) {
            barShown.current = want
            queueMicrotask(() => view.current?.dispatch({ effects: barConf.current.reconfigure(want ? showPanel.of(statusBar(want === 'full', info)) : []) }))
          }
        }),
        placeholder ? cmPlaceholder(placeholder) : [],
        EditorView.contentAttributes.of({ 'aria-label': label }),
        EditorView.updateListener.of((u) => { if (u.docChanged) onChangeRef.current?.(u.state.doc.toString()) }),
      ],
    })
    view.current = new EditorView({ state, parent: host.current })
    if (barMode.current === 'full') { barShown.current = 'full'; view.current.dispatch({ effects: barConf.current.reconfigure(showPanel.of(statusBar(true, info))) }) }
    return () => { view.current?.destroy(); view.current = null }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // settings changed → switch the parts in place (the text and undo history stay)
  useEffect(() => {
    const v = view.current
    if (!v) return
    v.dispatch({ effects: [
      wrapConf.current.reconfigure(settings.wordWrap ? EditorView.lineWrapping : []),
      bracketsConf.current.reconfigure(bracketParts(settings.closeBrackets, lang)),
      activeLineConf.current.reconfigure(settings.highlightLine ? highlightActiveLine() : []),
      cursorConf.current.reconfigure(drawSelection({ cursorBlinkRate: settings.cursorBlink ? 1200 : 0 })),
      spaceConf.current.reconfigure(settings.showWhitespace ? highlightWhitespace() : []),
      tabConf.current.reconfigure(tabParts(tab)),
      gutterConf.current.reconfigure(gutterParts(showLineNumbers && settings.lineNumbers)),
      lintConf.current.reconfigure(lintParts(settings.problems !== false)),
      foldConf.current.reconfigure(foldParts(settings.folding !== false, lang)),
      guideConf.current.reconfigure(guideParts(settings.indentGuides !== false)),
      hoverConf.current.reconfigure(aidParts()),
      ...langCompletionParts(),
    ] })
    v.requestMeasure()
  }, [settings, tab]) // eslint-disable-line react-hooks/exhaustive-deps

  // the status bar turned on / off (settings or the prop)
  useEffect(() => {
    const v = view.current
    if (!v) return
    let n = 0
    forEachDiagnostic(v.state, () => { n += 1 })
    const want = fullBar ? 'full' : n > 0 ? 'problems' : null
    barShown.current = want
    v.dispatch({ effects: barConf.current.reconfigure(want ? showPanel.of(statusBar(want === 'full', info)) : []) })
  }, [fullBar])

  // the parent's handle: jump to a line (clickable errors in the output), format, focus
  useEffect(() => {
    if (!controller) return undefined
    controller.current = {
      goto: (line, col = 1) => {
        const v = view.current
        if (!v) return
        const l = v.state.doc.line(Math.min(Math.max(1, line), v.state.doc.lines))
        const pos = Math.min(l.to, l.from + Math.max(0, col - 1))
        v.dispatch({ selection: EditorSelection.cursor(pos), effects: EditorView.scrollIntoView(pos, { y: 'center' }) })
        v.focus()
      },
      format: () => view.current && formatView(view.current, infoRef.current.lang, infoRef.current.tab),
      focus: () => view.current?.focus(),
    }
    return () => { controller.current = null }
  }, [controller])

  // Font, size, line height or ligatures changed (through CSS variables): CodeMirror must re-measure its line height,
  // or lines outside the visible part keep the old height — the scroll position jumps and the line numbers drift
  // from the code. It only does that by itself for a line height it has never seen (not when you go bigger and
  // back), so ask for the same full refresh it runs after web fonts load — now, and again once a newly chosen
  // font has downloaded.
  const fontKey = `${settings.fontFamily}|${settings.customFont}|${settings.fontSize}|${settings.lineHeight}|${settings.ligatures}`
  const firstFont = useRef(true)
  useEffect(() => {
    if (firstFont.current) { firstFont.current = false; return undefined }
    let alive = true
    const refresh = () => {
      const v = view.current
      if (!alive || !v) return
      if (v.viewState && 'mustMeasureContent' in v.viewState) v.viewState.mustMeasureContent = 'refresh'
      else v.setState(v.state)                         // fallback: a fresh view of the same state (text, undo, selection kept)
      v.requestMeasure()
    }
    refresh()
    document.fonts?.ready.then(refresh)
    return () => { alive = false }
  }, [fontKey])

  // language or SQL schema changed, or a language's pack arrived (packTick) → reconfigure without losing the text or undo history
  useEffect(() => {
    view.current?.dispatch({ effects: [langConf.current.reconfigure(languageFor(lang, schema)), ...langCompletionParts(),
      hoverConf.current.reconfigure(aidParts()), foldConf.current.reconfigure(foldParts(settings.folding !== false, lang)),
      bracketsConf.current.reconfigure(bracketParts(settings.closeBrackets, lang))] })
  }, [lang, schema, packTick]) // eslint-disable-line react-hooks/exhaustive-deps -- the settings effect above handles `suggestions`

  useEffect(() => {
    view.current?.dispatch({ effects: gutterConf.current.reconfigure(gutterParts(showLineNumbers && settings.lineNumbers)) })
  }, [showLineNumbers]) // eslint-disable-line react-hooks/exhaustive-deps

  // errors from a run (traceback, type errors…) → shown until the code changes; a new check runs right away.
  // Compared by content: callers may build a fresh (equal) list on every render, which must not re-pin an old error
  // to code you've since edited.
  const problemsKey = JSON.stringify(problems || [])
  useEffect(() => {
    const v = view.current
    if (!v) return
    runProblems.current = { doc: v.state.doc.toString(), list: JSON.parse(problemsKey) }
    v.dispatch({ effects: recheck.of(null) })
    forceLinting(v)
  }, [problemsKey])
  // the language or the kind of check changed → check again
  useEffect(() => { const v = view.current; if (v) { v.dispatch({ effects: recheck.of(null) }); forceLinting(v) } }, [lang, check, packTick])
  // lintKey changes when what the problems depend on outside this editor changes (the notebook: a def in another cell)
  const firstKey = useRef(true)
  useEffect(() => {
    if (firstKey.current) { firstKey.current = false; return }
    const v = view.current
    if (v && lintKey != null) v.dispatch({ effects: recheck.of(null) })          // re-checks after the linter's pause
  }, [lintKey])

  // external value changes (Reset, examples) → replace the document
  useEffect(() => {
    const v = view.current
    if (v && value !== undefined && value !== v.state.doc.toString()) {
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } })
    }
  }, [value])

  return <div ref={host} className="cm-host" style={{ minHeight }} />
}
