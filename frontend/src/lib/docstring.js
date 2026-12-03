// Docstrings → structured blocks, so hover cards, parameter hints and completion details can show them the way
// VS Code (Pylance) does — section headings, parameter lists, highlighted examples, `code` — not as raw text.
// Understands the styles real libraries use:
//   NumPy   "Parameters\n----------\nx : int\n    The value."            (numpy, pandas, scipy, sklearn)
//   Google  "Args:\n    x (int): The value."                            (many projects, learners' own code)
//   reST    ":param x: The value.\n:type x: int\n:returns: …"           (Sphinx)
//   CPython "  sep\n    The separator used to split the string."       (built-ins: str.split, sorted…)
//   JSDoc   "@param x {number} — The value." + "@example" code (what hoverDocs.jsDocText makes of a /** … */ comment)
// plus >>> examples, "::" literal blocks, ".. code-block::", ".. versionadded::" notes and "- " lists.
// Pure (no DOM): components/docView.js draws the blocks. Tested in docstring.test.mjs.
//
// Blocks: { type: 'p', text } · { type: 'code', text, lang: 'pycon' | 'python' | 'js' | 'text' } · { type: 'list', items: [text] }
//         { type: 'note', title, text } · { type: 'pre', text }
//         { type: 'section', title, items: [{ name, kind, desc: blocks }] } — a list of parameters, returns, raises…
//         { type: 'section', title, blocks } — any other section (Notes, Examples…)

const ITEM_SECTIONS = /^(parameters?|params?|args?|arguments|other parameters|keyword args|keyword arguments|kwargs|attributes|returns?|yields?|raises|exceptions?|warns|warnings? raised|see also|methods|properties)$/i
const GOOGLE_SECTIONS = /^(args?|arguments|parameters?|params?|keyword args|keyword arguments|other parameters|attributes|returns?|yields?|raises|exceptions?|warns|examples?|notes?|warnings?|see also|references|todo|methods|properties|tip|hint|important|caution)$/i
const PARAM_SECTIONS = /^(parameters?|params?|args?|arguments|other parameters|keyword args|keyword arguments|kwargs)$/i
const RETURN_SECTIONS = /^(returns?|yields?)$/i

const indentOf = (l) => /^[ \t]*/.exec(l)[0].replace(/\t/g, '    ').length
const blank = (l) => !l || !l.trim()

/** Remove the common indent (the first line counts too: callers pass cleaned docstrings). */
function dedent(lines) {
  const ind = lines.filter((l) => !blank(l)).map(indentOf)
  const cut = ind.length ? Math.min(...ind) : 0
  return lines.map((l) => (blank(l) ? '' : l.replace(/\t/g, '    ').slice(cut)))
}

const trimBlank = (lines) => {
  let a = 0
  let b = lines.length
  while (a < b && blank(lines[a])) a++
  while (b > a && blank(lines[b - 1])) b--
  return lines.slice(a, b)
}

// "Parameters" over "----------"
const isUnderline = (l) => /^\s*([-=~^`'"#*+])\1{2,}\s*$/.test(l || '')
const numpyHeader = (lines, i) => !blank(lines[i]) && isUnderline(lines[i + 1]) && !isUnderline(lines[i]) &&
  Math.abs(lines[i + 1].trim().length - lines[i].trim().length) <= 3
const googleHeader = (lines, i) => {
  const m = /^\s*([A-Za-z][A-Za-z ]{1,30}):\s*$/.exec(lines[i] || '')
  if (!m || !GOOGLE_SECTIONS.test(m[1].trim())) return null
  let j = i + 1
  while (j < lines.length && blank(lines[j])) j++
  return j < lines.length && indentOf(lines[j]) > indentOf(lines[i]) ? m[1].trim() : null
}
const GOOGLE_ITEM = /^\*{0,2}[A-Za-z_][\w.]*\s*(\([^)]*\))?\s*:(\s|$)/
const flatGoogleHeader = (lines, i) => {
  const m = /^\s*([A-Za-z][A-Za-z ]{1,30}):\s*$/.exec(lines[i] || '')
  if (!m || !ITEM_SECTIONS.test(m[1].trim())) return null
  const next = lines[i + 1]
  return next && !blank(next) && indentOf(next) === indentOf(lines[i]) && GOOGLE_ITEM.test(next.trim()) ? m[1].trim() : null
}
const FIELD = /^:(param|parameter|arg|argument|key|keyword|type|returns?|rtype|raises?|raise|except|exception|var|ivar|cvar|vartype|yields?|ytype|meta)\b([^:]*):\s?(.*)$/
const TAG = /^@(\w+)\b\s?(.*)$/
const DOCTEST = /^\s*>>>/
const BULLET = /^\s*([-*•+]|\d+[.)])\s+/
const DIRECTIVE = /^\s*\.\.\s+([\w-]+)::\s*(.*)$/

/** The parsed blocks of a docstring (see the top of this file). */
export function parseDocstring(text) {
  if (!text) return []
  return parseBlocks(trimBlank(dedent(String(text).replace(/\r\n?/g, '\n').split('\n'))))
}

function parseBlocks(lines) {
  const out = []
  let i = 0
  const n = lines.length
  while (i < n) {
    const line = lines[i]
    if (blank(line)) { i++; continue }

    // NumPy section: "Parameters" / "----------"
    if (indentOf(line) === 0 && numpyHeader(lines, i)) {
      const title = line.trim()
      let j = i + 2
      while (j < n && !(indentOf(lines[j]) === 0 && numpyHeader(lines, j))) j++
      out.push(section(title, trimBlank(lines.slice(i + 2, j))))
      i = j
      continue
    }
    // Google section: "Args:" with an indented body
    const g = googleHeader(lines, i)
    if (g) {
      const base = indentOf(line)
      let j = i + 1
      while (j < n && (blank(lines[j]) || indentOf(lines[j]) > base)) j++
      out.push(section(g, trimBlank(dedent(lines.slice(i + 1, j)))))
      i = j
      continue
    }
    // the same with the items not indented under it — what's left when the docstring starts on the quotes' line
    // ('''Args:\n        a (int): …''' — cleaning takes the items' indent away, as Python's inspect.cleandoc does)
    const flat = flatGoogleHeader(lines, i)
    if (flat) {
      let j = i + 1
      const body = []
      while (j < n && !blank(lines[j]) && !(j > i + 1 && (googleHeader(lines, j) || flatGoogleHeader(lines, j)))) {
        body.push(GOOGLE_ITEM.test(lines[j].trim()) ? lines[j].trim() : `    ${lines[j].trim()}`)       // others: the item's description goes on
        j++
      }
      out.push(section(flat, body))
      i = j
      continue
    }
    // reST fields (:param x: …) and JSDoc tags (@param x — …): a run of them
    if (FIELD.test(line.trim()) || (TAG.test(line.trim()) && indentOf(line) === 0)) {
      const run = []
      let j = i
      while (j < n && !blank(lines[j])) {
        const t = lines[j].trim()
        if (/^@example\b/.test(t)) {                  // JSDoc @example: its code is every line up to the next tag
          const code = []
          let k = j + 1
          while (k < n && !(indentOf(lines[k]) === 0 && TAG.test(lines[k].trim()))) code.push(lines[k++])
          run.push({ example: trimBlank(dedent(code)).join('\n'), caption: t.replace(/^@example\s*/, '').replace(/<\/?caption>/g, '') })
          j = k
          continue
        }
        if (FIELD.test(t) || TAG.test(t)) run.push(t)
        else if (run.length && indentOf(lines[j]) > 0 && typeof run[run.length - 1] === 'string') run[run.length - 1] += ` ${t}`
        else break
        j++
      }
      out.push(...fieldSections(run))
      i = j
      continue
    }
    // ```js … ``` (markdown, common in JSDoc)
    const fence = /^\s*```\s*([\w+-]*)\s*$/.exec(line)
    if (fence) {
      let j = i + 1
      while (j < n && !/^\s*```\s*$/.test(lines[j])) j++
      const want = fence[1].toLowerCase()
      const lang = /^(py|python|python3)$/.test(want) ? 'python' : /^(pycon|doctest)$/.test(want) ? 'pycon' : /^(js|javascript|jsx|ts|typescript|tsx|mjs)$/.test(want) ? 'js' : /^(sql|psql|postgresql)$/.test(want) ? 'sql' : /^(bash|sh|shell|zsh)$/.test(want) ? 'bash' : /^(css|html)$/.test(want) ? want : want ? 'text' : 'js'
      pushCode(out, lang, trimBlank(dedent(lines.slice(i + 1, j))).join('\n'))
      i = j + 1
      continue
    }
    // >>> examples (with their output) until a blank line
    if (DOCTEST.test(line)) {
      let j = i
      while (j < n && !blank(lines[j])) j++
      pushCode(out, 'pycon', dedent(lines.slice(i, j)).join('\n'))
      i = j
      continue
    }
    // .. code-block:: python / .. versionadded:: 2.0 / .. note:: …
    const d = DIRECTIVE.exec(line)
    if (d) {
      const base = indentOf(line)
      let j = i + 1
      while (j < n && (blank(lines[j]) || indentOf(lines[j]) > base)) j++
      const body = trimBlank(dedent(lines.slice(i + 1, j)))
      const kind = d[1].toLowerCase()
      if (/^(code|code-block|sourcecode|ipython|doctest|testcode)$/.test(kind)) {
        pushCode(out, /python|py|ipython|doctest/.test(d[2] || kind) || !d[2] ? (body.some((l) => DOCTEST.test(l)) ? 'pycon' : 'python') : 'text', body.join('\n'))
      } else if (/^(versionadded|versionchanged|deprecated|versionremoved)$/.test(kind)) {
        const what = { versionadded: 'New in version', versionchanged: 'Changed in version', deprecated: 'Deprecated since version', versionremoved: 'Removed in version' }[kind]
        out.push({ type: 'note', title: `${what} ${d[2].trim()}`.trim(), text: joinLines(body) })
      } else if (/^(note|warning|tip|hint|important|caution|attention|danger|seealso|admonition)$/.test(kind)) {
        out.push({ type: 'section', title: kind === 'seealso' ? 'See Also' : cap(kind), blocks: parseBlocks([...(d[2] ? [d[2]] : []), ...body]) })
      } else if (body.length && !/^(autosummary|toctree|plot|math|image|figure|only|ipython)$/.test(kind)) out.push({ type: 'p', text: joinLines(body) })
      i = j
      continue
    }
    // - a list
    if (BULLET.test(line) && indentOf(line) === 0) {
      const items = []
      let j = i
      while (j < n && !blank(lines[j]) && (BULLET.test(lines[j]) ? indentOf(lines[j]) === 0 : indentOf(lines[j]) > 0)) {
        if (BULLET.test(lines[j]) && indentOf(lines[j]) === 0) items.push(lines[j].replace(BULLET, ''))
        else items[items.length - 1] += ` ${lines[j].trim()}`
        j++
      }
      out.push({ type: 'list', items })
      i = j
      continue
    }
    // an indented block: "name / deeper description" pairs (CPython's built-ins) or literal text
    if (indentOf(line) > 0) {
      let j = i
      while (j < n && (blank(lines[j]) || indentOf(lines[j]) > 0)) j++
      const body = trimBlank(dedent(lines.slice(i, j)))
      const items = definitionItems(body)
      out.push(items ? { type: 'section', title: '', items } : { type: 'pre', text: body.join('\n') })
      i = j
      continue
    }
    // a paragraph: lines up to a blank line or the start of something else
    let j = i
    const para = []
    while (j < n && !blank(lines[j]) && indentOf(lines[j]) === 0 && (j === i || !startsBlock(lines, j))) { para.push(lines[j].trim()); j++ }
    let text = para.join(' ')
    if (/::$/.test(text) && j < n) {                      // "Example::" then an indented literal block
      text = text.replace(/\s*::$/, /\s::$/.test(text) ? '' : ':')
      if (text) out.push({ type: 'p', text })
      let k = j
      while (k < n && blank(lines[k])) k++
      let e = k
      while (e < n && (blank(lines[e]) || indentOf(lines[e]) > 0)) e++
      const body = trimBlank(dedent(lines.slice(k, e)))
      if (body.length) pushCode(out, body.some((l) => DOCTEST.test(l)) ? 'pycon' : 'python', body.join('\n'))
      i = e
      continue
    }
    out.push({ type: 'p', text })
    i = j
  }
  return out
}

/** A code block — a >>> session becomes one block per statement (with its ... lines and its output). */
function pushCode(out, lang, text) {
  if (lang !== 'pycon') { out.push({ type: 'code', lang, text }); return }
  let cur = []
  for (const l of text.split('\n')) {
    if (/^>>>/.test(l) && cur.length) { out.push({ type: 'code', lang, text: cur.join('\n') }); cur = [] }
    cur.push(l)
  }
  if (cur.length) out.push({ type: 'code', lang, text: cur.join('\n') })
}

const startsBlock = (lines, j) => numpyHeader(lines, j) || googleHeader(lines, j) || flatGoogleHeader(lines, j) || DOCTEST.test(lines[j]) || DIRECTIVE.test(lines[j]) ||
  BULLET.test(lines[j]) || FIELD.test(lines[j].trim()) || TAG.test(lines[j].trim()) || /^\s*```/.test(lines[j])
const joinLines = (lines) => lines.map((l) => l.trim()).filter(Boolean).join(' ')
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)

/** "name\n    description" pairs at the top of an indented block; null when it isn't that shape. */
function definitionItems(body) {
  const items = []
  for (let i = 0; i < body.length; i++) {
    const l = body[i]
    if (blank(l)) continue
    if (indentOf(l) === 0) {
      if (!/^[\w*.][\w*.,\s[\]=-]{0,60}$/.test(l.trim())) return null
      items.push({ name: l.trim(), kind: '', desc: [] })
    } else if (items.length) items[items.length - 1].desc.push(l)
    else return null
  }
  if (!items.length || items.every((it) => !it.desc.length)) return null
  return items.map((it) => ({ ...it, desc: parseBlocks(trimBlank(dedent(it.desc))) }))
}

function section(title, body) {
  const clean = title.replace(/:$/, '')
  if (!ITEM_SECTIONS.test(clean)) return { type: 'section', title: clean, blocks: parseBlocks(body) }
  const items = []
  for (let i = 0; i < body.length; i++) {
    const l = body[i]
    if (blank(l)) { if (items.length) items[items.length - 1].desc.push(''); continue }
    if (indentOf(l) === 0) items.push({ ...itemHead(l.trim(), clean), tail: itemTail(l.trim(), clean), desc: [] })
    else if (items.length) items[items.length - 1].desc.push(l)
    else items.push({ name: '', kind: '', tail: [], desc: [l] })
  }
  // the description: the rest of the item's first line, then its own (dedented) lines
  for (const it of items) it.desc = it.tail.length ? [...it.tail, ...dedent(trimBlank(it.desc))] : it.desc
  if (!items.length) return { type: 'section', title: clean, blocks: parseBlocks(body) }
  for (const it of items) {                          // a type that goes on: "how : {'left', 'right'},\n    default 'inner'"
    const first = it.desc.findIndex((l) => !blank(l))
    if (/,$/.test(it.kind) && first === 0 && !it.tail.length && it.desc[0].trim().length < 60 && /^default\b|^optional\b/.test(it.desc[0].trim())) it.kind += ` ${it.desc.shift().trim()}`
  }
  return { type: 'section', title: clean, items: items.map((it) => ({ name: it.name, kind: it.kind, desc: parseBlocks(trimBlank(dedent(it.desc))) })) }
}

// an item's first line → { name, kind } (and what's left of the line is the start of its description: itemTail)
function itemHead(head, title) {
  const ret = RETURN_SECTIONS.test(title)
  if (/ : |^\S+ :$| :$/.test(head) || / : /.test(head)) {                  // NumPy: "x : int, optional"
    const [name, ...rest] = head.split(/\s+:\s*/)
    const kind = rest.join(' : ').trim()
    if (/^see also$/i.test(title)) return { name, kind: '' }
    return { name: name.trim(), kind }
  }
  const g = /^(\*{0,2}[\w.]+)\s*(?:\(([^)]*)\))?\s*:\s*(.*)$/.exec(head)     // Google: "x (int): The value."
  if (g) return ret && !g[2] ? { name: '', kind: g[1] } : { name: g[1], kind: g[2] || '' }
  if (ret || /^(raises|exceptions?|warns)$/i.test(title)) return /^[\w.[\], |]+$/.test(head) ? { name: '', kind: head } : { name: '', kind: '' }
  if (/^[\w*.]+(,\s*[\w*.]+)*$/.test(head)) return { name: head, kind: '' }
  return { name: '', kind: '' }
}

function itemTail(head, title) {
  if (/ : /.test(head)) return /^see also$/i.test(title) ? [head.split(/\s+:\s*/).slice(1).join(' : ')] : []
  const g = /^(\*{0,2}[\w.]+)\s*(?:\(([^)]*)\))?\s*:\s*(.*)$/.exec(head)
  if (g) return g[3] ? [g[3]] : []
  const { name, kind } = itemHead(head, title)
  return name || kind ? [] : [head]
}

// reST fields / JSDoc tags → Parameters, Returns, Raises… sections (types folded into their parameter)
function fieldSections(run) {
  const groups = new Map()
  const add = (title, item) => { if (!groups.has(title)) groups.set(title, []); groups.get(title).push(item) }
  const types = {}
  let rtype = ''
  for (const f of run) {
    if (typeof f === 'object') {                      // @example
      add('Example', { name: '', kind: '', text: f.caption, code: f.example })
      continue
    }
    let m = FIELD.exec(f)
    if (m) {
      const [, field, arg, rest] = m
      const words = arg.trim().split(/\s+/).filter(Boolean)
      const name = words[words.length - 1] || ''
      if (/^(param|parameter|arg|argument|key|keyword)$/.test(field)) add('Parameters', { name, kind: words.length > 1 ? words.slice(0, -1).join(' ') : '', text: rest })
      else if (field === 'type' || field === 'vartype') types[name] = rest
      else if (/^returns?$/.test(field)) add('Returns', { name: '', kind: '', text: rest })
      else if (field === 'rtype') rtype = rest
      else if (/^yields?$/.test(field)) add('Yields', { name: '', kind: '', text: rest })
      else if (/^(raises?|raise|except|exception)$/.test(field)) add('Raises', { name: name || rest, kind: '', text: name ? rest : '' })
      else if (/^(var|ivar|cvar)$/.test(field)) add('Attributes', { name, kind: '', text: rest })
      continue
    }
    m = TAG.exec(f)
    if (!m) continue
    const [, tag, rest] = m
    if (/^(param|arg|argument|prop|property)$/.test(tag)) {
      // "@param name {type} — what it is" (jsDocText puts the type after the name)
      const p = /^([\w$.[\]=]+)\s*(?:\{([^}]*)\})?\s*(?:—|-)?\s*(.*)$/.exec(rest)
      add(/^prop/.test(tag) ? 'Properties' : 'Parameters', { name: p ? p[1] : rest, kind: p?.[2] || '', text: p ? p[3] : '' })
    } else if (/^(returns?|throws|exception|yields?)$/.test(tag)) {
      const r = /^(?:\{([^}]*)\})?\s*(?:—|-)?\s*(.*)$/.exec(rest)
      add(/^ret/.test(tag) ? 'Returns' : /^yield/.test(tag) ? 'Yields' : 'Raises', { name: '', kind: r[1] || '', text: r[2] })
    } else if (tag === 'example') add('Example', { name: '', kind: '', text: '', code: rest })
    else add(cap(tag), { name: '', kind: '', text: rest })
  }
  for (const it of groups.get('Parameters') || []) if (!it.kind && types[it.name]) it.kind = types[it.name]
  if (rtype) { if (!groups.has('Returns')) groups.set('Returns', [{ name: '', kind: '', text: '' }]); groups.get('Returns')[0].kind = rtype }
  return [...groups].map(([title, items]) => ({
    type: 'section', title,
    items: items.map((it) => ({
      name: it.name, kind: it.kind,
      desc: [...(it.text ? [{ type: 'p', text: it.text }] : []), ...(it.code ? [{ type: 'code', lang: 'js', text: it.code }] : [])],
    })),
  }))
}

/** The description of parameter `name` in a docstring (for the parameter hint, like VS Code) — or ''. */
export function paramDoc(text, name) {
  const desc = paramDocBlocks(text, name)
  return desc ? blocksText(desc) : ''
}

/** The same, as blocks (lists and examples kept) — or null. */
export function paramDocBlocks(text, name) {
  if (!text || !name) return null
  const want = name.replace(/^\*+/, '')
  const find = (blocks) => {
    for (const b of blocks) {
      if (b.type !== 'section') continue
      if (b.items && (!b.title || PARAM_SECTIONS.test(b.title))) {
        const hit = b.items.find((it) => it.name.split(/\s*,\s*/).some((x) => x.replace(/^\*+/, '') === want))
        if (hit) return hit.desc
      }
      if (b.blocks) { const r = find(b.blocks); if (r) return r }
    }
    return null
  }
  const desc = find(parseDocstring(text))
  return desc && desc.length ? desc : null
}

const blocksText = (blocks) => blocks.map((b) => b.text || (b.items || []).join(' ')).filter(Boolean).join('\n')

/**
 * Inline markup → segments: { t: 'text' | 'code' | 'b' | 'i' | 'link', v, href? }.
 * ``code``, `code`, :role:`~pkg.Name` (→ Name), **bold**, *italic*, <https://…> and bare URLs.
 */
export function inline(text) {
  const out = []
  const re = /(``(.+?)``)|(:[\w:.-]+:`([^`]+)`)|(`([^`]+)`_{0,2})|(\*\*([^*]+)\*\*)|(\*([^*\s][^*]*?)\*)|(https?:\/\/[^\s<>)\]]+[^\s<>)\].,;:'"])/g
  let last = 0
  let m
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ t: 'text', v: text.slice(last, m.index) })
    if (m[1]) out.push({ t: 'code', v: m[2] })
    else if (m[3]) out.push({ t: 'code', v: role(m[4]) })
    else if (m[5]) out.push({ t: 'code', v: role(m[6]) })
    else if (m[7]) out.push({ t: 'b', v: m[8] })
    else if (m[9]) out.push({ t: 'i', v: m[10] })
    else if (m[11]) out.push({ t: 'link', v: m[11], href: m[11] })
    last = re.lastIndex
  }
  if (last < text.length) out.push({ t: 'text', v: text.slice(last) })
  return out
}

// "~pandas.DataFrame" → "DataFrame", "the frame <pandas.DataFrame>" → "the frame"
function role(v) {
  const titled = /^(.*?)\s*<[^>]+>$/.exec(v)
  if (titled && titled[1]) return titled[1]
  return v.startsWith('~') ? v.slice(1).split('.').pop() : v.replace(/^!/, '')
}
