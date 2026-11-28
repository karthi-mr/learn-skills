// ```sheet-challenge lesson widget logic (no React, so Node tests can grade every challenge in the course).
//
//   title: Total for one region
//   task: In **E2**, write a formula that totals Sales for the region in D2.
//   cell: E2
//   solution: =SUMIF(A2:A9, D2, B2:B9)
//   hint: SUMIF(range, criteria, sum_range)
//   --- data
//   Region | Sales | | Region? |
//   North  | 120   | | North   |
//   --- variants
//   D2 = South
//   B3 = 999 ; D2 = North
//
// Grading runs the learner's formula and the solution on the data as shown, then on each variant (a few cells
// changed). Matching every time means the formula really computes the answer — a typed-in number can't pass.
import { GridSheet, colIndex, run } from '../lib/formula.js'

export function parseChallenge(source) {
  const ch = { title: '', task: '', cell: 'A1', solution: '', hint: '', data: [], variants: [] }
  let section = null
  for (const line of source.split('\n')) {
    const head = line.trim()
    const m = head.match(/^--- (data|variants)$/)
    if (m) { section = m[1]; continue }
    if (section === 'data') { if (head) ch.data.push(line.split('|').map((c) => c.trim())) ; else if (ch.data.length) ch.data.push([]) ; continue }
    if (section === 'variants') { if (head) ch.variants.push(parseVariant(head)); continue }
    const kv = head.match(/^(title|task|cell|solution|hint):\s*(.*)$/i)
    if (kv) ch[kv[1].toLowerCase()] = kv[2].trim()
  }
  while (ch.data.length && !ch.data[ch.data.length - 1].length) ch.data.pop()
  const width = Math.max(1, ...ch.data.map((r) => r.length))
  ch.data = ch.data.map((r) => [...r, ...Array(width - r.length).fill('')])
  return ch
}

function parseVariant(text) {
  return text.split(';').map((p) => p.trim()).filter(Boolean).map((p) => {
    const [ref, ...rest] = p.split('=')
    return { ref: ref.trim().toUpperCase(), value: rest.join('=').trim() }
  })
}

export const cellPos = (a1) => { const m = a1.match(/^([A-Z]+)(\d+)$/); return { r: Number(m[2]) - 1, c: colIndex(m[1]) } }

// The grid with some cells changed, and the answer cell left empty (it is evaluated separately).
export function gridFor(ch, changes = []) {
  const target = cellPos(ch.cell)
  const rows = Math.max(ch.data.length, target.r + 1, ...changes.map((x) => cellPos(x.ref).r + 1))
  const cols = Math.max(ch.data[0]?.length || 0, target.c + 1, ...changes.map((x) => cellPos(x.ref).c + 1))
  const cells = Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => ch.data[r]?.[c] ?? ''))
  for (const { ref, value } of changes) { const p = cellPos(ref); cells[p.r][p.c] = value }
  cells[target.r][target.c] = ''
  return cells
}

const shown = (res) => (res.kind === 'array' ? res.rows.map((r) => r.map((c) => c.text).join(' | ')).join('\n') : res.text)
const same = (a, b) => a.kind === b.kind && shown(a) === shown(b)

// → { ok, results: [{ label, ok, expected, got }] }
export function gradeChallenge(ch, formula) {
  const f = (formula || '').trim()
  if (!f.startsWith('=')) {
    return { ok: false, results: [{ label: 'Your answer', ok: false, expected: 'a formula starting with =', got: f || '(empty)' }] }
  }
  const cases = [{ label: 'With the data as shown', changes: [] },
    ...ch.variants.map((v) => ({ label: `When ${v.map((x) => `${x.ref} is ${x.value === '' ? 'empty' : x.value}`).join(' and ')}`, changes: v }))]
  const results = cases.map(({ label, changes }) => {
    const sheet = new GridSheet(gridFor(ch, changes)).computeAll()
    const want = run(ch.solution, sheet)
    const got = run(f, sheet)
    return { label, ok: same(want, got), expected: shown(want), got: shown(got) }
  })
  return { ok: results.every((r) => r.ok), results }
}

// Live preview of the learner's formula on the data as shown.
export function preview(ch, formula) {
  const f = (formula || '').trim()
  if (!f.startsWith('=')) return null
  return run(f, new GridSheet(gridFor(ch)).computeAll())
}
