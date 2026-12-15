// Parsing and checking for the small exercises in lessons (components/widgets/Exercises.jsx). A block's body is code,
// then sections that start with `--- name` lines. An optional first line `--- lang javascript` sets the language
// (Python by default).
//
//   ```predict-output        ```fill-blank              ```order-lines           ```spot-bug
//   x = [1, 2]               def area(r):               def total(xs):           def avg(xs):
//   print(x * 2)                 return ___ * r ** 2        s = 0                    return sum(xs) / len(x)
//   --- output               --- answers                    for x in xs:         --- bug 2
//   [1, 2, 1, 2]             math.pi | 3.14159                  s += x           --- explain
//   --- explain              --- explain                    return s             `x` isn't defined: `xs`.
//   `*` repeats a list.      πr².                       --- explain
//                                                       The loop goes before return.
//
// The answers of fill-blank are one line per `___` in the code, with `|` between accepted alternatives.
// The backend checks every block in the courses (tests/test_exercises.py), running predict-output's Python.

export const BLANK = '___'

/** {lang, code, sections: {name: text}, args: {name: 'rest of the --- line'}} */
export function splitSections(source) {
  const lines = source.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n')
  let lang = 'python'
  if (/^--- lang\s+\S+/.test(lines[0] || '')) lang = lines.shift().replace(/^--- lang\s+/, '').trim()
  const code = []
  const sections = {}
  const args = {}
  let cur = null
  for (const line of lines) {
    const m = /^--- ([a-z]+)\s*(.*)$/.exec(line)
    if (m) { cur = m[1]; sections[cur] = []; args[cur] = m[2].trim(); continue }
    if (cur) sections[cur].push(line)
    else code.push(line)
  }
  const out = {}
  for (const [k, v] of Object.entries(sections)) out[k] = v.join('\n').replace(/^\n+|\n+$/g, '')
  return { lang, code: code.join('\n').replace(/\n+$/, ''), sections: out, args }
}

/** Output as a learner would type it: no trailing spaces, no blank lines at the ends, \r\n → \n. */
export const normalizeOutput = (s) => s.replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+$/, '')).join('\n').replace(/^\n+|\n+$/g, '')

export function parsePredict(source) {
  const { lang, code, sections } = splitSections(source)
  return { lang, code, output: sections.output ?? '', explain: sections.explain ?? '' }
}

export const checkPredict = (expected, typed) => normalizeOutput(expected) === normalizeOutput(typed)

export function parseFill(source) {
  const { lang, code, sections } = splitSections(source)
  const answers = (sections.answers ?? '').split('\n').filter((l) => l.trim()).map((l) => l.split('|').map((a) => a.trim()).filter(Boolean))
  const parts = code.split(BLANK)
  return { lang, parts, answers, blanks: parts.length - 1, explain: sections.explain ?? '' }
}

/** An answer matches when it's the same ignoring spaces (so `x+1` and `x + 1` both count) and quote style. */
const squash = (s) => s.replace(/\s+/g, '').replace(/"/g, "'")
export const checkBlank = (accepted, typed) => accepted.some((a) => squash(a) === squash(typed))

export function parseOrder(source) {
  const { lang, code, sections } = splitSections(source)
  const lines = code.split('\n').filter((l) => l.trim())
  return { lang, lines, explain: sections.explain ?? '' }
}

/** Shuffle line indexes (seeded, so a page shows the same puzzle until reloaded), never leaving them in order. */
export function shuffled(n, seed = 1) {
  const idx = [...Array(n).keys()]
  if (n < 2) return idx
  let s = seed >>> 0 || 1
  const rand = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32 }
  for (let tries = 0; tries < 20; tries++) {
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [idx[i], idx[j]] = [idx[j], idx[i]]
    }
    if (idx.some((v, i) => v !== i)) return idx
  }
  return [...idx.slice(1), idx[0]]
}

/** Right when every line text is where it belongs (identical lines may swap places). */
export const checkOrder = (lines, order) => order.every((i, pos) => lines[i] === lines[pos])

export function parseBug(source) {
  const { lang, code, sections, args } = splitSections(source)
  const bug = (args.bug || '').split(/[,\s]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0)
  return { lang, lines: code.split('\n'), bug, explain: sections.explain ?? '' }
}

/** A short, stable number for a block's text (seeds its shuffle). */
export function hashText(text) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}
