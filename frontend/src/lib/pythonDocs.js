// Whole docstrings for the Python hover cards, parameter hints and completion details (like VS Code's), from
// public/pydocs/<module or class>.json — made by scripts/make_python_docs.sh from the sandbox's own Python. The
// completion data only has each docstring's first line; a module's file is fetched the first time it's needed. A big
// module (numpy, scipy.stats…) is split by scripts/shard_python_docs.py: its file is a small index (the long
// signatures and the shard count) and each docstring is in <module>~<k>.json, k from a hash of its name — so a hover
// downloads a few KB, not the whole module's docs.
import { pythonClassOf, pythonDefinition, pythonField, pythonHover, pythonMember, wordAt } from './hoverDocs.js'
import { suggest } from './pythonComplete.js'
import { APP_VERSION } from '../version.js'

const files = new Map()

// ?v=<release>: the files are cached for good (nginx), and a new release asks for new ones. null = not loaded
let fetchFile = (file) => fetch(`${import.meta.env?.BASE_URL || '/'}pydocs/${encodeURIComponent(file)}.json?v=${APP_VERSION}`)
  .then((r) => (r.ok ? r.json() : null)).catch(() => null)
/** Tests (Node) read the files from disk instead. */
export function setDocsLoader(fn) { fetchFile = fn; files.clear() }

function load(source) {
  if (!files.has(source)) {
    files.set(source, Promise.resolve(fetchFile(source)).then((doc) => {
      if (!doc) files.delete(source)                    // offline, a deploy in between: try again next time
      return doc || {}
    }))
  }
  return files.get(source)
}

/** FNV-1a, 32-bit — the same hash scripts/shard_python_docs.py uses to pick a name's shard. */
export function fnv1a(name) {
  let h = 0x811c9dc5
  for (let i = 0; i < name.length; i++) { h ^= name.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return h >>> 0
}

/** The whole docstring of `name` ('__doc__' for the module's own) — from the file, or from its shard. */
async function docOf(source, name) {
  const file = await load(source)
  if (!file?.__shards__) return file?.[name] || null
  const part = await load(`${source}~${fnv1a(name) % file.__shards__}`)
  return part?.[name] || null
}

/** The whole docstring of `name` in `source` (a module like 'math', or a class like 'str' / 'pandas.DataFrame');
 * '' for the module's own. null when there's nothing more than the first line. */
export async function fullDoc(source, name) {
  if (!source) return null
  return docOf(source, name || '__doc__')
}

/** The whole signature of `name` in `source` when the completion data had to shorten it; null otherwise. */
export async function fullSignature(source, name) {
  if (!source || !name) return null
  const file = await load(source)
  return file?.__sigs__?.[name] || null
}

/** `res` ({ code, doc, source, name }) with its doc made whole — and its signature, when the completion data had to
 * shorten it ("merge(right: …, on: 'IndexLa…)"). */
export async function withFullDoc(res) {
  if (!res?.source) return res
  const file = await load(res.source)
  const doc = await docOf(res.source, res.name || '__doc__')
  const sig = res.name && file?.__sigs__?.[res.name]
  let out = doc ? { ...res, doc } : res
  if (sig && res.code?.includes('…')) {
    const open = res.code.indexOf('(')
    if (open >= 0) out = { ...out, code: res.code.slice(0, open) + sig }
  }
  return out
}

/** What hover cards and parameter hints show for the name at `pos`: hoverDocs' pythonHover (built-ins, modules,
 * your own defs and files), else a method of a variable of a known type — s.split, df.merge, path.read_text.
 * → { code, doc, where, source, name, method?, from, to } or null (`doc`: the first line; see withFullDoc). */
export function pythonLookup(code, pos, data, files = []) {
  const res = pythonHover(code, pos, data, files)
  if (res) return res
  const w = wordAt(code, pos)
  if (!w?.base) return null
  // p.greet / self.greet — a method of your own class (in this file or another file of the Playground)
  if (/^\w+$/.test(w.base)) {
    const cls = pythonClassOf(code, w.base, w.from)
    if (cls) {
      const home = pythonDefinition(code, cls) ? { content: code, name: null } : files.find((f) => pythonDefinition(f.content || '', cls))
      const m = home && pythonMember(home.content, cls, w.name)
      if (m) return { code: m.code, doc: m.doc, where: home.name, name: w.name, method: !m.isStatic, from: w.from, to: w.to }
      const f = home && pythonField(home.content, cls, w.name, files)                  // a field: filter.limit
      if (f) return { code: f.code, doc: f.doc, where: f.where !== cls ? `${cls} (from ${f.where})` : cls, name: w.name, from: w.from, to: w.to }
    }
  }
  const line = code.lastIndexOf('\n', w.from - 1) + 1
  const out = suggest(code.slice(line, w.to), code, data, code.slice(0, w.to))
  const hit = out?.options?.find((o) => o.label === w.name)
  if (!hit) return null
  const info = hit.info || ''
  // the signature: from the data, or the C style at the start of the docstring ("S.count(sub[, start[, end]]) -> int")
  const cStyle = info.match(/^[\w.]*\(.*?\)(\s*->\s*\S+)?/)?.[0]
  const sig = hit.detail?.startsWith('(') ? `${w.name}${hit.detail}` : cStyle ? cStyle.replace(/^[\w.]*\(/, `${w.name}(`) : w.name
  const kind = hit.type === 'function' || hit.type === 'method' ? 'def ' : hit.type === 'class' ? 'class ' : ''
  const doc = cStyle && !hit.detail ? info.slice(cStyle.length).trim() : info
  return {
    code: `${kind}${sig}`, doc, where: out.source && out.source !== 'builtins' ? out.source : null,
    source: out.source, name: w.name, method: true, from: w.from, to: w.to,
  }
}
