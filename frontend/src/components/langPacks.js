// Editor support that only some languages need — the SQL, Bash and CSS / HTML parsers with their docs — loads
// when an editor for that language first opens, so a Python or JavaScript editor never downloads it.
// CodeEditor.jsx waits for a language's pack before the editor first shows; after that the packs are read from
// `packs` synchronously (CodeMirrorEditor, editorSignature, docView). Python and JS / TS are always in the editor.
export const PACK_OF = { sql: 'sql', bash: 'bash', shell: 'bash', css: 'web', html: 'web' }
const LOADERS = {
  sql: () => import('./packs/sqlPack'),
  bash: () => import('./packs/bashPack'),
  web: () => import('./packs/webPack'),
}
/** The loaded packs: { sql?, bash?, web? } */
export const packs = {}
const pending = {}

/** Is everything `lang` needs loaded? (always true for a language without a pack) */
export const packReady = (lang) => !PACK_OF[lang] || Boolean(packs[PACK_OF[lang]])

/** Load `lang`'s pack (once) → the pack, or null for a language without one. */
export function loadPack(lang) {
  const name = PACK_OF[lang]
  if (!name) return Promise.resolve(null)
  if (packs[name]) return Promise.resolve(packs[name])
  pending[name] ||= LOADERS[name]().then((m) => { packs[name] = m; return m }).finally(() => { delete pending[name] })
  return pending[name]
}
