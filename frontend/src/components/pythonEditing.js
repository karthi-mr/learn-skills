// Python typing helpers, like VS Code's:
//  · keyword completions — `except`, `finally`, `elif`, `return`, `raise`… (CodeMirror only has block snippets such
//    as def/for/try). Picking `except` / `finally` / `elif` / `else` also moves the line back to its `try` / `if`.
//  · in an f-string, `{` gets its `}` (the usual auto-close skips it because a quote follows), and typing `}` steps
//    over the one that's already there — and the same for `${` in JS / TS template literals (stringBraces).
//  · JS / TS keywords CodeMirror leaves out: `catch`, `else`, `finally` (as snippets), `async`, `await`, `null`… (jsKeywords)
import { EditorView } from '@codemirror/view'
import { syntaxTree } from '@codemirror/language'
import { snippet, snippetCompletion } from '@codemirror/autocomplete'

const PLAIN = ['and', 'as', 'assert', 'async', 'await', 'break', 'continue', 'del', 'from', 'global', 'import', 'in', 'is',
  'lambda', 'nonlocal', 'not', 'or', 'pass', 'raise', 'return', 'yield', 'match', 'case', 'None', 'True', 'False']

// keyword → the statements it continues (its line goes back to their indent)
const CONTINUES = {
  except: /^(try|except\b.*):$/,
  finally: /^(try|except\b.*|else):$/,
  elif: /^(if|elif)\b.*:$/,
  else: /^(if\b.*|elif\b.*|for\b.*|while\b.*|try|except\b.*):$/,
}

const SNIPPETS = [
  ['except', 'except ${Exception} as ${e}:\n\t${}', 'Exception as e:'],
  ['except', 'except ${ValueError}:\n\t${}', 'SomeError:'],
  ['finally', 'finally:\n\t${}', ':'],
  ['elif', 'elif ${condition}:\n\t${}', 'condition:'],
  ['else', 'else:\n\t${}', ':'],
  ['with', 'with ${open(path)} as ${f}:\n\t${}', '… as f:'],
  ['raise', 'raise ${ValueError}(${"message"})', 'Error("…")'],
  ['return', 'return ${}', 'value'],
]

const indentOf = (text) => /^[ \t]*/.exec(text)[0]

/** The indent the current line should have for `word` (the `try` / `if` it belongs to), or null to leave it. */
function targetIndent(state, lineNo, word) {
  const want = CONTINUES[word]
  if (!want) return null
  const cur = indentOf(state.doc.line(lineNo).text).length
  for (let n = lineNo - 1; n >= 1 && n >= lineNo - 200; n--) {
    const text = state.doc.line(n).text
    const t = text.trim()
    if (!t || t.startsWith('#')) continue
    const ind = indentOf(text)
    if (ind.length <= cur && want.test(t.replace(/\s+#.*$/, ''))) return ind
    if (ind.length < cur && !want.test(t)) return null       // a different block in between: leave the line alone
  }
  return null
}

/** Move the line back to its block's indent, then run `insert(view, from, to)` on the shifted range. */
const dedentThen = (word, insert) => (view, completion, from, to) => {
  const line = view.state.doc.lineAt(from)
  const ind = targetIndent(view.state, line.number, word)
  const have = indentOf(line.text)
  const atStart = !line.text.slice(0, from - line.from).trim()          // the keyword starts the line
  if (ind != null && ind !== have && atStart) {
    view.dispatch({ changes: { from: line.from, to: line.from + have.length, insert: ind } })
    const shift = ind.length - have.length
    insert(view, completion, from + shift, to + shift)
  } else insert(view, completion, from, to)
}

const plainApply = (word) => (view, _c, from, to) => view.dispatch({ changes: { from, to, insert: word }, selection: { anchor: from + word.length }, userEvent: 'input.complete' })

/** Completion source: Python keywords, plain and as small snippets. */
export function pythonKeywords(ctx) {
  const word = ctx.matchBefore(/[A-Za-z_]\w*/)
  if (!word || (word.from === word.to && !ctx.explicit)) return null
  const before = ctx.state.sliceDoc(ctx.state.doc.lineAt(ctx.pos).from, word.from)
  if (/\.\s*$/.test(before)) return null                                        // an attribute: x.ret…
  const node = syntaxTree(ctx.state).resolveInner(ctx.pos, -1)
  if (/String|Comment/.test(node.name)) return null
  const options = []
  for (const w of [...PLAIN, ...Object.keys(CONTINUES)]) {
    options.push({ label: w, type: 'keyword', boost: -1, apply: CONTINUES[w] ? dedentThen(w, plainApply(w)) : w })
  }
  for (const [w, tpl, detail] of SNIPPETS) {
    options.push({ label: w, detail, type: 'keyword', boost: -2, apply: CONTINUES[w] ? dedentThen(w, snippet(tpl)) : snippet(tpl) })
  }
  return { from: word.from, options, validFor: /^\w*$/ }
}

const inside = (name) => (state, pos) => {
  for (let n = syntaxTree(state).resolveInner(pos, -1); n; n = n.parent) {
    if (n.name === name) return true
    if (/Statement|Script|Body|Declaration/.test(n.name)) return false
  }
  return false
}

/** An input handler for strings with `{…}` holes: `{` → `{}` with the cursor between (a selection gets wrapped), `}`
 * steps over a `}` already there. `inString(state, pos)` says where; `after` must come right before the `{` (JS: `$`). */
export function stringBraces(inString, after = '') {
  return EditorView.inputHandler.of((view, from, to, text) => {
    if ((text !== '{' && text !== '}') || view.state.readOnly || !inString(view.state, from)) return false
    const next = view.state.sliceDoc(to, to + 1)
    if (text === '}') {
      if (from !== to || next !== '}') return false
      view.dispatch({ selection: { anchor: to + 1 }, userEvent: 'input.type' })
      return true
    }
    if (after && view.state.sliceDoc(from - after.length, from) !== after) return false
    if (from !== to) {
      view.dispatch({ changes: [{ from, insert: '{' }, { from: to, insert: '}' }], selection: { anchor: from + 1, head: to + 1 }, userEvent: 'input.type' })
      return true
    }
    if (/\w/.test(next)) return false                       // typing in front of a word: just the brace
    view.dispatch({ changes: { from, to, insert: '{}' }, selection: { anchor: from + 1 }, userEvent: 'input.type' })
    return true
  })
}

/** Python f-strings: `{` gets its `}` (the usual auto-close skips it because a quote follows). */
export const fStringBraces = stringBraces(inside('FormatString'))

/** JS / TS template literals: `${` gets its `}`. */
export const templateBraces = stringBraces(inside('TemplateString'), '$')

const JS_PLAIN = ['async', 'await', 'catch', 'else', 'null', 'undefined', 'of', 'void', 'debugger', 'from', 'as', 'NaN', 'Infinity']
const JS_SNIPPETS = [
  ['catch', 'catch (${error}) {\n\t${}\n}', '(error) {…}'],
  ['else', 'else {\n\t${}\n}', '{…}'],
  ['else', 'else if (${condition}) {\n\t${}\n}', 'if (…) {…}'],
  ['finally', 'finally {\n\t${}\n}', '{…}'],
  ['async', 'async function ${name}(${params}) {\n\t${}\n}', 'function'],
  ['await', 'await ${promise}', 'promise'],
]

/** Completion source: the JS / TS keywords @codemirror/lang-javascript doesn't offer, plain and as snippets. */
export function jsKeywords(ctx) {
  const word = ctx.matchBefore(/[A-Za-z_$][\w$]*/)
  if (!word || (word.from === word.to && !ctx.explicit)) return null
  const before = ctx.state.sliceDoc(ctx.state.doc.lineAt(ctx.pos).from, word.from)
  if (/\.\s*$/.test(before)) return null                                        // a property: x.cat…
  const node = syntaxTree(ctx.state).resolveInner(ctx.pos, -1)
  if (/String|Comment|Template|JSXText|PropertyName/.test(node.name)) return null
  const options = JS_PLAIN.map((w) => ({ label: w, type: 'keyword', boost: -1 }))
  for (const [w, tpl, detail] of JS_SNIPPETS) options.push(snippetCompletion(tpl, { label: w, detail, type: 'keyword', boost: -2 }))
  return { from: word.from, options, validFor: /^[\w$]*$/ }
}
