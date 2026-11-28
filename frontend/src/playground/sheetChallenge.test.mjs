// Every ```sheet-challenge in the course: the reference solution passes on the data and all variants, while a typed-in
// answer or a wrong formula fails.   node --test src/playground/sheetChallenge.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gradeChallenge, parseChallenge, preview } from './sheetChallenge.js'

const DIR = new URL('../../../backend/content/topics/spreadsheets/modules/', import.meta.url).pathname
const blocks = readdirSync(DIR).filter((f) => f.endsWith('.yaml')).flatMap((f) => {
  const text = readFileSync(join(DIR, f), 'utf8')
  return [...text.matchAll(/```sheet-challenge\n([\s\S]*?)\n\s*```/g)].map((m) => ({ file: f, source: m[1].split('\n').map((l) => l.replace(/^ {6}/, '')).join('\n') }))
})

test('the spreadsheet course has challenges', () => {
  assert.ok(blocks.length >= 10, `found ${blocks.length}`)
})

for (const { file, source } of blocks) {
  const ch = parseChallenge(source)
  test(`challenge: ${ch.title} (${file})`, () => {
    assert.ok(ch.title && ch.task && ch.cell && ch.solution.startsWith('=') && ch.data.length && ch.variants.length >= 2)
    const good = gradeChallenge(ch, ch.solution)
    assert.ok(good.ok, JSON.stringify(good.results.filter((r) => !r.ok)))
    assert.ok(good.results.every((r) => !r.expected.startsWith('#')), `the solution errors: ${JSON.stringify(good.results)}`)
    const shownAnswer = preview(ch, ch.solution)
    if (shownAnswer.kind !== 'array') {
      const typed = gradeChallenge(ch, `="${shownAnswer.text}"`)
      const number = gradeChallenge(ch, `=${shownAnswer.text}`)
      assert.ok(!typed.ok && !number.ok, 'typing the answer in passes — the variants must change it')
    }
    assert.ok(!gradeChallenge(ch, '=A1').ok, 'a wrong formula passes')
    assert.ok(!gradeChallenge(ch, shownAnswer.text || '').ok, 'a plain value passes')
  })
}

test('grading details', () => {
  const ch = parseChallenge(`title: t\ntask: x\ncell: C2\nsolution: =A2*B2\n--- data\nA | B | C\n2 | 3 |\n--- variants\nA2 = 5\nB2 = 10 ; A2 = 1`)
  assert.deepEqual(ch.variants[1], [{ ref: 'B2', value: '10' }, { ref: 'A2', value: '1' }])
  const r = gradeChallenge(ch, '=A2+B2')
  assert.equal(r.ok, false)
  assert.deepEqual(r.results.map((x) => x.ok), [false, false, false])
  assert.equal(r.results[1].label, 'When A2 is 5')
  assert.equal(r.results[1].expected, '15')
  assert.equal(r.results[1].got, '8')
  assert.ok(gradeChallenge(ch, '=B2*A2').ok)                       // any correct formula passes
})
