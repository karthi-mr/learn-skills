// The real editor (CodeMirror 6). Loaded lazily through CodeEditor.jsx so pages without an editor don't pay for it.
import { useEffect, useRef } from 'react'
import { EditorState, Compartment, Prec } from '@codemirror/state'
import {
  EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, placeholder as cmPlaceholder, tooltips,
} from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete'
import { bracketMatching, indentOnInput, indentUnit, syntaxHighlighting, HighlightStyle, StreamLanguage } from '@codemirror/language'
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search'
import { python } from '@codemirror/lang-python'
import { javascript, javascriptLanguage, typescriptLanguage, scopeCompletionSource } from '@codemirror/lang-javascript'
import { sql, PostgreSQL } from '@codemirror/lang-sql'
import { shell } from '@codemirror/legacy-modes/mode/shell'
import { tags as t } from '@lezer/highlight'

// Same palette as the lesson code blocks (Prism) so editors and examples look alike.
const highlight = HighlightStyle.define([
  { tag: [t.comment, t.lineComment, t.blockComment], color: '#6a739e', fontStyle: 'italic' },
  { tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.definitionKeyword, t.moduleKeyword, t.modifier, t.self], color: '#c792ea' },
  { tag: [t.string, t.special(t.string), t.regexp, t.docString], color: '#9ee6a8' },
  { tag: [t.number, t.bool, t.null, t.atom], color: '#ffb86c' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.macroName], color: '#82aaff' },
  { tag: [t.className, t.typeName, t.namespace, t.standard(t.typeName)], color: '#ffcb6b' },
  { tag: [t.operator, t.punctuation, t.bracket, t.separator, t.derefOperator], color: '#89ddff' },
  { tag: [t.propertyName, t.attributeName], color: '#82aaff' },
  { tag: [t.definition(t.variableName)], color: '#f78c6c' },
  { tag: [t.meta, t.annotation, t.processingInstruction], color: '#2fe0bf' },
  { tag: t.invalid, color: '#ff5c7a' },
])

const theme = EditorView.theme({
  '&': { color: '#d6dcff', backgroundColor: 'transparent', fontSize: '13.5px' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.65' },
  '.cm-content': { padding: '12px 0', caretColor: '#2fe0bf' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: '#2fe0bf', borderLeftWidth: '2px' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': { backgroundColor: 'rgba(130, 170, 255, 0.28)' },
  '.cm-gutters': { backgroundColor: 'transparent', color: '#4e5577', border: 'none', paddingLeft: '6px' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: '#a8b0d8' },
  '.cm-activeLine': { backgroundColor: 'rgba(255, 255, 255, 0.035)' },
  '.cm-matchingBracket': { backgroundColor: 'rgba(47, 224, 191, 0.18)', outline: '1px solid rgba(47, 224, 191, 0.5)' },
  '.cm-selectionMatch': { backgroundColor: 'rgba(255, 203, 107, 0.15)' },
  '.cm-placeholder': { color: '#4e5577' },
  '.cm-tooltip': { border: '1px solid #2c3352', backgroundColor: '#161a2e', color: '#d6dcff', borderRadius: '8px', overflow: 'hidden' },
  '.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--mono)', fontSize: '12.5px', maxHeight: '15em' },
  '.cm-tooltip-autocomplete > ul > li': { padding: '3px 10px 3px 6px' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: '#2d3a6b', color: '#fff' },
  '.cm-completionDetail': { color: '#7d85ab', fontStyle: 'normal', marginLeft: '8px' },
  '.cm-completionInfo': { padding: '6px 10px', fontSize: '12.5px' },
  '.cm-panels': { backgroundColor: '#161a2e', color: '#d6dcff' },
  '.cm-panels input, .cm-panels button': { color: 'inherit' },
}, { dark: true })

const jsGlobals = scopeCompletionSource(globalThis)

function languageFor(lang, schema) {
  switch (lang) {
    case 'python': return python()
    case 'javascript': case 'js': return [javascript(), javascriptLanguage.data.of({ autocomplete: jsGlobals })]
    case 'jsx': return [javascript({ jsx: true }), javascriptLanguage.data.of({ autocomplete: jsGlobals })]
    case 'typescript': case 'ts': return [javascript({ typescript: true }), typescriptLanguage.data.of({ autocomplete: jsGlobals })]
    case 'tsx': return [javascript({ typescript: true, jsx: true }), typescriptLanguage.data.of({ autocomplete: jsGlobals })]
    case 'sql': return sql({ dialect: PostgreSQL, schema: schema || undefined, upperCaseKeywords: true })
    case 'bash': case 'shell': return StreamLanguage.define(shell)
    default: return []
  }
}

/**
 * Props: value, onChange(text), lang ('python' | 'javascript' | 'typescript' | 'jsx' | 'tsx' | 'sql' | 'bash'),
 * onRun() for ⌘/Ctrl+Enter, schema ({table: [columns]}) for SQL completion, tabSize, placeholder, minHeight, label.
 */
export default function CodeMirrorEditor({ value, onChange, lang, onRun, schema, tabSize = 4, placeholder, minHeight = 120, label = 'Code editor' }) {
  const host = useRef(null)
  const view = useRef(null)
  const onChangeRef = useRef(onChange)
  const onRunRef = useRef(onRun)
  const langConf = useRef(new Compartment())
  onChangeRef.current = onChange
  onRunRef.current = onRun

  useEffect(() => {
    const state = EditorState.create({
      doc: value ?? '',
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        history(),
        drawSelection(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        autocompletion({ activateOnTyping: true, icons: false }),
        tooltips({ parent: document.body }),     // render suggestion popups at page level so card edges can't clip them
        highlightActiveLine(),
        highlightSelectionMatches(),
        syntaxHighlighting(highlight),
        theme,
        EditorState.tabSize.of(tabSize),
        indentUnit.of(' '.repeat(tabSize)),
        Prec.highest(keymap.of([{ key: 'Mod-Enter', run: () => { onRunRef.current?.(); return true } }])),
        keymap.of([...closeBracketsKeymap, ...completionKeymap, ...searchKeymap, ...historyKeymap, ...defaultKeymap, indentWithTab]),
        langConf.current.of(languageFor(lang, schema)),
        placeholder ? cmPlaceholder(placeholder) : [],
        EditorView.contentAttributes.of({ 'aria-label': label }),
        EditorView.updateListener.of((u) => { if (u.docChanged) onChangeRef.current?.(u.state.doc.toString()) }),
      ],
    })
    view.current = new EditorView({ state, parent: host.current })
    return () => { view.current?.destroy(); view.current = null }
  }, [tabSize]) // eslint-disable-line react-hooks/exhaustive-deps

  // language or SQL schema changed → reconfigure without losing the text or undo history
  useEffect(() => {
    view.current?.dispatch({ effects: langConf.current.reconfigure(languageFor(lang, schema)) })
  }, [lang, schema])

  // external value changes (Reset, examples) → replace the document
  useEffect(() => {
    const v = view.current
    if (v && value !== undefined && value !== v.state.doc.toString()) {
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } })
    }
  }, [value])

  return <div ref={host} className="cm-host" style={{ minHeight }} />
}
