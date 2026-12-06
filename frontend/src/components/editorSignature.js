// Parameter hints in the editor (VS Code's "signature help"): typing `(` or `,` in a call opens a card above the
// cursor with the function's signature — the parameter you're on in bold — and its docstring. It follows the
// cursor while it stays in the call and closes on `)`, Esc, or when the cursor leaves the call.
// Ctrl/⌘ + Shift + Space opens it on demand. The lookups are in lib/signatureHelp.js.
import { Prec, StateEffect, StateField } from '@codemirror/state'
import { EditorView, ViewPlugin, closeHoverTooltips, keymap, showTooltip } from '@codemirror/view'
import { syntaxTree } from '@codemirror/language'
import { completionStatus } from '@codemirror/autocomplete'
import { activeParam, callAt, parseSignature } from '../lib/signatureHelp'
import { paramDocBlocks } from '../lib/docstring'
import { renderDoc, renderParamDoc, renderSignature } from './docView'
import { jsHover, pythonDefinition } from '../lib/hoverDocs'
import { loadDataFor as loadPythonData } from '../lib/pythonComplete'
import { pythonLookup, withFullDoc } from '../lib/pythonDocs'
import { packs } from './langPacks'

const setSig = StateEffect.define()

const sigField = StateField.define({
  create: () => null,
  update(value, tr) {
    for (const e of tr.effects) if (e.is(setSig)) return e.value
    return value && tr.docChanged ? { ...value, pos: tr.changes.mapPos(value.pos) } : value
  },
  provide: (f) => showTooltip.from(f, (v) => (v ? { pos: v.pos, above: true, strictSide: false, arrow: false, create: () => ({ dom: render(v) }) } : null)),
})

function render(v) {
  const dom = document.createElement('div')
  dom.className = 'cm-sig-help'
  dom.setAttribute('role', 'tooltip')
  const p = v.params[v.active]
  const head = renderSignature(v.label, v.active)       // one parameter per line, the one you're on highlighted
  head.classList.add('sh-code')
  dom.append(head)
  // the parameter you're on, then the whole docstring — formatted like VS Code (components/docView.js)
  const name = p ? p.label.replace(/^\*{1,2}/, '').split(/[=:\s]/)[0] : ''
  const pd = name && v.doc ? renderParamDoc(name, paramDocBlocks(v.doc, name)) : null
  if (pd) { pd.classList.add('sh-param'); dom.append(pd) }
  if (v.doc) { const d = renderDoc(v.doc); d.classList.add('sh-doc'); dom.append(d) }
  if (v.where) { const w = document.createElement('div'); w.className = 'sh-where'; w.textContent = `from ${v.where}`; dom.append(w) }
  return dom
}

const inStringOrComment = (state, pos) => {
  const node = syntaxTree(state).resolveInner(pos, -1)
  return /String|Comment|Template/.test(node.name) && !/FormatString/.test(node.name)
}

// "class Person(Base)" → the signature of its __init__ (without self), when the class is in `code`
function constructorOf(code, name) {
  const at = code.search(new RegExp(`^\\s*class\\s+${name}\\b`, 'm'))
  if (at < 0) return null
  const m = /\n(\s+)def\s+__init__\s*\(([^)]*)\)/.exec(code.slice(at))
  return m ? `${name}(${m[2]})` : `${name}()`
}

/** The call's signature → { label, doc, where, method } or null. `info()` gives files, the notebook's kernel help. */
async function resolve(lang, code, call, info) {
  const { files = [], fileName, signature } = info() || {}
  if (lang === 'sql' || lang === 'css') {
    // built-in SQL functions (round, coalesce…) and CSS functions (clamp, minmax, linear-gradient…)
    let from = call.calleeFrom
    if (lang === 'css') while (from > 0 && /[\w-]/.test(code[from - 1])) from--
    const name = code.slice(from, call.calleeTo)
    const d = lang === 'sql' ? packs.sql?.sqlFunctionDoc(name) : packs.web?.cssFunctionDoc(name)     // from the loaded pack (langPacks.js)
    return d && parseSignature(d.code) ? { label: d.code, doc: d.doc, method: false } : null
  }
  if (lang === 'python') {
    const data = await loadPythonData(code)
    let res = pythonLookup(code, call.calleeFrom, data, files)     // built-ins, modules, your defs, s.split, df.merge…
    if (res?.code?.startsWith('class ')) {
      // your own class → its __init__ (self skipped); a library class (Counter, Path) → the signature in the data
      const ctor = pythonDefinition(code, call.name) ? constructorOf(code, call.name) : null
      res = ctor ? { ...res, code: ctor, method: true } : { ...res, code: res.code.replace(/^class\s+/, '') }
    }
    if (res && parseSignature(res.code)) {
      res = await withFullDoc(res)                                     // the whole docstring, like VS Code
      return { label: res.code.replace(/^(async\s+)?def\s+/, ''), doc: res.doc, where: res.where, method: Boolean(res.method) }
    }
    if (signature) {                         // the notebook: ask the kernel (cells above defined it)
      try {
        const k = await signature(code, call.calleeTo)
        if (k?.signature) return { label: `${k.name || call.name}${k.signature}`, doc: k.doc || '', method: false }
      } catch { /* no kernel */ }
    }
    return null
  }
  let res = jsHover(code, call.calleeFrom, files, fileName)
  if (res?.ctor) res = { ...res, ...res.ctor }                         // new Person(…) → its constructor's parameters
  if (!res || !parseSignature(res.code)) return null
  const label = res.code
    .replace(/^(export\s+)?(async\s+)?function\*?\s+/, '')
    .replace(/^(?:const|let|var)\s+([\w$]+)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:function\s*)?/, '$1')   // const mul = (x, y) => … → mul(x, y)
    .replace(/\s*=>\s*…$/, '')
  return { label, doc: res.doc, where: res.where, method: false }
}

const insertedText = (tr) => { let s = ''; tr.changes.iterChanges((_a, _b, _c, _d, ins) => { s += ins.toString() }); return s }

/** The extension for `lang` ('python' | 'javascript' | 'typescript' | 'sql' | 'css'); `info()` → { files, fileName, signature }. */
/** Is the parameter hint showing? (hover cards wait while it is) */
export const signatureOpen = (state) => Boolean(state.field(sigField, false))

export function signatureHelp(lang, info) {
  const plugin = ViewPlugin.fromClass(class {
    constructor(view) { this.view = view; this.active = false; this.seq = 0; this.cache = null; this.dead = false }
    update(u) {
      if (!u.docChanged && !u.selectionSet) return
      if (u.transactions.some((tr) => tr.isUserEvent('input.type') && /[(,]/.test(insertedText(tr)))) this.active = true
      if (this.active) this.schedule()
    }
    schedule() { const seq = ++this.seq; setTimeout(() => this.compute(seq), 0) }
    close() { this.active = false; this.seq++; if (this.view.state.field(sigField, false)) this.view.dispatch({ effects: setSig.of(null) }) }
    async compute(seq) {
      if (this.dead || seq !== this.seq) return
      const { state } = this.view
      const sel = state.selection.main
      const code = state.doc.toString()
      const call = sel.empty ? callAt(code, sel.head, lang === 'python' ? 'python' : 'javascript') : null
      if (!call || inStringOrComment(state, call.open)) { this.close(); return }
      const key = `${call.open}:${call.base}.${call.name}`
      let sig = this.cache?.key === key ? this.cache.sig : undefined
      if (sig === undefined) {
        sig = await resolve(lang, code, call, info).catch(() => null)
        if (this.dead || seq !== this.seq) return
        this.cache = { key, sig }
      }
      if (!sig) { this.view.dispatch({ effects: setSig.of(null) }); return }
      const parsed = parseSignature(sig.label)
      const active = activeParam(parsed.params, call, { method: sig.method })
      // one card at a time, like VS Code: the hover card goes while the hint is open (see signatureOpen)
      this.view.dispatch({ effects: [setSig.of({ ...sig, label: parsed.label, params: parsed.params, active, pos: this.view.state.selection.main.head }), closeHoverTooltips] })
    }
    destroy() { this.dead = true }
  })
  const keys = Prec.highest(keymap.of([
    { key: 'Escape', run: (v) => { if (!v.state.field(sigField, false) || completionStatus(v.state)) return false; v.plugin(plugin)?.close(); return true } },
    { key: 'Mod-Shift-Space', run: (v) => { const p = v.plugin(plugin); if (!p) return false; p.active = true; p.cache = null; p.schedule(); return true } },
  ]))
  const blur = EditorView.domEventHandlers({ blur: (_e, v) => { setTimeout(() => { if (!v.hasFocus) v.plugin(plugin)?.close() }, 150) } })
  return [sigField, plugin, keys, blur]
}
