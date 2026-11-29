// The real editor (CodeMirror 6). Loaded lazily through CodeEditor.jsx so pages without an editor don't pay for it.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { EditorState, Compartment, Prec, RangeSetBuilder } from '@codemirror/state'
import {
  EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, placeholder as cmPlaceholder, tooltips,
  Decoration, ViewPlugin, highlightWhitespace,
} from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { acceptCompletion, autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap, completionStatus } from '@codemirror/autocomplete'
import { bracketMatching, indentOnInput, indentUnit, syntaxHighlighting, syntaxTree, HighlightStyle, StreamLanguage } from '@codemirror/language'
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search'
import { python, localCompletionSource, globalCompletion } from '@codemirror/lang-python'
import { html as htmlLang } from '@codemirror/lang-html'
import { css as cssLang } from '@codemirror/lang-css'
import { contextAt, makePythonCompletions } from '../lib/pythonComplete'
import { makeJsTypeCompletions } from '../lib/jsComplete'
import { isBuiltinType } from '../lib/codeColors'
import { areaOf, changeFontSize, effectiveTabSize, useEditorSettings } from '../lib/editorSettings'
import { javascript, javascriptLanguage, typescriptLanguage, scopeCompletionSource } from '@codemirror/lang-javascript'
import { sql, PostgreSQL } from '@codemirror/lang-sql'
import { shell } from '@codemirror/legacy-modes/mode/shell'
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
  '.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--editor-font, var(--mono))', fontSize: '12.5px', maxHeight: '15em' },   // suggestions in the editor's font
  '.cm-tooltip-autocomplete > ul > li': { padding: '3px 10px 3px 6px' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--code-pop-active)', color: 'var(--code-pop-active-text)' },
  '.cm-completionDetail': { color: 'var(--code-pop-muted)', fontStyle: 'normal', marginLeft: '8px' },
  '.cm-completionInfo': { padding: '6px 10px', fontSize: '12.5px' },
  '.cm-panels': { backgroundColor: 'var(--code-pop-bg)', color: 'var(--code-text)' },
  '.cm-panels input, .cm-panels button': { color: 'inherit' },
})

const jsGlobals = scopeCompletionSource(globalThis)
const pythonModules = makePythonCompletions(syntaxTree)   // import / np. / df. suggestions (data loads on first use)
// Python's own word/keyword suggestions, except where module suggestions apply (after `import`, `from … import`, `x.`):
// there they'd only add noise — `map`/`max` after `import ma`, or the half-typed name itself.
const beforeCursor = (ctx) => { const line = ctx.state.doc.lineAt(ctx.pos); return line.text.slice(0, ctx.pos - line.from) }
const unlessModuleContext = (source) => (ctx) => (contextAt(beforeCursor(ctx)) ? null : source(ctx))
const completionFor = (lang, onTyping = true) => autocompletion({
  activateOnTyping: onTyping,
  icons: false,
  ...(lang === 'python' ? { override: [pythonModules, unlessModuleContext(localCompletionSource), unlessModuleContext(globalCompletion)] } : {}),
})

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
const jsTypes = makeJsTypeCompletions(syntaxTree)    // n: string → n. lists String's methods (and Array, Map, Date…)

function languageFor(lang, schema) {
  switch (lang) {
    case 'python': return [python(), builtinTypes('python', ['VariableName'])]
    case 'javascript': case 'js': return [javascript(), javascriptLanguage.data.of({ autocomplete: jsGlobals }), javascriptLanguage.data.of({ autocomplete: jsTypes }), builtinTypes('javascript', ['VariableName'])]
    case 'jsx': return [javascript({ jsx: true }), javascriptLanguage.data.of({ autocomplete: jsGlobals }), javascriptLanguage.data.of({ autocomplete: jsTypes }), builtinTypes('jsx', ['VariableName'])]
    case 'typescript': case 'ts': return [javascript({ typescript: true }), typescriptLanguage.data.of({ autocomplete: jsGlobals }), typescriptLanguage.data.of({ autocomplete: jsTypes }), builtinTypes('typescript', ['TypeName', 'VariableName'])]
    case 'tsx': return [javascript({ typescript: true, jsx: true }), typescriptLanguage.data.of({ autocomplete: jsGlobals }), typescriptLanguage.data.of({ autocomplete: jsTypes }), builtinTypes('tsx', ['TypeName', 'VariableName'])]
    case 'sql': return [sql({ dialect: PostgreSQL, schema: schema || undefined, upperCaseKeywords: true }), builtinTypes('sql', ['Type', 'Keyword', 'Builtin', 'Identifier'])]
    case 'bash': case 'shell': return StreamLanguage.define(shell)
    case 'html': return htmlLang({ autoCloseTags: true, matchClosingTags: true })
    case 'css': return cssLang()
    default: return []
  }
}

/**
 * Props: value, onChange(text), lang ('python' | 'javascript' | 'typescript' | 'jsx' | 'tsx' | 'sql' | 'bash'),
 * onRun() for ⌘/Ctrl+Enter, schema ({table: [columns]}) for SQL completion, tabSize, placeholder, minHeight, label.
 * Optional (the Python notebook uses them for Jupyter-style keys): keys {'Shift-Enter' | 'Alt-Enter' | 'Escape': fn}
 * — Escape still closes an open suggestion list first —, onFocus(), lineNumbers (default true).
 */
// Editor parts the settings switch on and off (lib/editorSettings.js: Playground → Editor settings)
const tabParts = (n) => [EditorState.tabSize.of(n), indentUnit.of(' '.repeat(n))]
const gutterParts = (on) => (on ? [lineNumbers(), highlightActiveLineGutter()] : [])

export default function CodeMirrorEditor({ value, onChange, lang, onRun, schema, tabSize = 4, placeholder, minHeight = 120, label = 'Code editor', keys, onFocus, lineNumbers: showLineNumbers = true }) {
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
        bracketsConf.current.of(settings.closeBrackets ? closeBrackets() : []),
        completionConf.current.of(completionFor(lang, settings.suggestions)),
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
          { key: 'Ctrl-Enter', run: () => { onRunRef.current?.(); return true } },   // Jupyter runs on Ctrl+Enter on a Mac too
          { key: 'Tab', run: acceptCompletion },     // Tab takes the highlighted suggestion; with no list open it indents
          { key: 'Shift-Enter', run: custom('Shift-Enter') },
          { key: 'Alt-Enter', run: custom('Alt-Enter') },
          { key: 'Ctrl-Shift--', run: custom('Split') },          // Jupyter: split the cell at the cursor
          { key: 'Ctrl-_', run: custom('Split') },                // (the same keys, reported as the shifted character)
          { key: 'Escape', run: (v) => (completionStatus(v.state) ? false : custom('Escape')(v)) },
        ])),
        EditorView.updateListener.of((u) => { if (u.focusChanged && u.view.hasFocus) onFocusRef.current?.() }),
        keymap.of([...closeBracketsKeymap, ...completionKeymap, ...searchKeymap, ...historyKeymap, ...defaultKeymap, indentWithTab]),
        langConf.current.of(languageFor(lang, schema)),
        placeholder ? cmPlaceholder(placeholder) : [],
        EditorView.contentAttributes.of({ 'aria-label': label }),
        EditorView.updateListener.of((u) => { if (u.docChanged) onChangeRef.current?.(u.state.doc.toString()) }),
      ],
    })
    view.current = new EditorView({ state, parent: host.current })
    return () => { view.current?.destroy(); view.current = null }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // settings changed → switch the parts in place (the text and undo history stay)
  useEffect(() => {
    const v = view.current
    if (!v) return
    v.dispatch({ effects: [
      wrapConf.current.reconfigure(settings.wordWrap ? EditorView.lineWrapping : []),
      bracketsConf.current.reconfigure(settings.closeBrackets ? closeBrackets() : []),
      activeLineConf.current.reconfigure(settings.highlightLine ? highlightActiveLine() : []),
      cursorConf.current.reconfigure(drawSelection({ cursorBlinkRate: settings.cursorBlink ? 1200 : 0 })),
      spaceConf.current.reconfigure(settings.showWhitespace ? highlightWhitespace() : []),
      tabConf.current.reconfigure(tabParts(tab)),
      completionConf.current.reconfigure(completionFor(lang, settings.suggestions)),
      gutterConf.current.reconfigure(gutterParts(showLineNumbers && settings.lineNumbers)),
    ] })
    v.requestMeasure()
  }, [settings, tab]) // eslint-disable-line react-hooks/exhaustive-deps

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

  // language or SQL schema changed → reconfigure without losing the text or undo history
  useEffect(() => {
    view.current?.dispatch({ effects: [langConf.current.reconfigure(languageFor(lang, schema)), completionConf.current.reconfigure(completionFor(lang, settings.suggestions))] })
  }, [lang, schema]) // eslint-disable-line react-hooks/exhaustive-deps -- the settings effect above handles `suggestions`

  useEffect(() => {
    view.current?.dispatch({ effects: gutterConf.current.reconfigure(gutterParts(showLineNumbers && settings.lineNumbers)) })
  }, [showLineNumbers]) // eslint-disable-line react-hooks/exhaustive-deps

  // external value changes (Reset, examples) → replace the document
  useEffect(() => {
    const v = view.current
    if (v && value !== undefined && value !== v.state.doc.toString()) {
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } })
    }
  }, [value])

  return <div ref={host} className="cm-host" style={{ minHeight }} />
}
