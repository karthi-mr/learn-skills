// Tests for the spreadsheet editing logic:  node --test src/playground/sheetOps.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { shiftFormula, adjustInsert, adjustDelete, fillValue, refsIn } from './sheetOps.js'

test('shiftFormula moves relative parts only, like Excel fill / paste', () => {
  assert.equal(shiftFormula('=B2*C2', 1, 0), '=B3*C3')
  assert.equal(shiftFormula('=B2*$G$1', 3, 0), '=B5*$G$1')
  assert.equal(shiftFormula('=$B2+B$2', 2, 2), '=$B4+D$2')
  assert.equal(shiftFormula('=SUM(A1:A10)', 0, 1), '=SUM(B1:B10)')
  assert.equal(shiftFormula('=SUM($A$1:A1)', 4, 0), '=SUM($A$1:A5)')             // running total
  assert.equal(shiftFormula('=SUM(B:B)', 5, 1), '=SUM(C:C)')
  assert.equal(shiftFormula('=A1', -1, 0), '=#REF!')
  assert.equal(shiftFormula('=IF(A1>0,"A1 ok","")', 1, 0), '=IF(A2>0,"A1 ok","")') // text is left alone
  assert.equal(shiftFormula('=LOG10(A1)+ATAN2(1,1)', 1, 0), '=LOG10(A2)+ATAN2(1,1)') // function names aren't refs
  assert.equal(shiftFormula('=XLOOKUP(H2, A2:A7, B2:B7)', 1, 0), '=XLOOKUP(H3, A3:A8, B3:B8)')
  assert.equal(shiftFormula('plain text A1', 1, 0), 'plain text A1')               // not a formula
  assert.equal(shiftFormula('=1E5+a1', 1, 0), '=1E5+A2')
})

test('inserting rows/columns moves references at or after the insert point', () => {
  assert.equal(adjustInsert('=SUM(A1:A10)', 'row', 4, 2), '=SUM(A1:A12)')
  assert.equal(adjustInsert('=A3+A5', 'row', 4, 1), '=A3+A6')
  assert.equal(adjustInsert('=$B$5', 'row', 0, 1), '=$B$6')                         // absolute refs move too
  assert.equal(adjustInsert('=C1+A1', 'col', 1, 1), '=D1+A1')
  assert.equal(adjustInsert('=SUM(B:C)', 'col', 0, 1), '=SUM(C:D)')
  assert.equal(adjustInsert('=SUM(B:C)', 'row', 0, 1), '=SUM(B:C)')
})

test('deleting rows/columns: refs inside become #REF!, ranges shrink, later refs move back', () => {
  assert.equal(adjustDelete('=A5', 'row', 4, 1), '=#REF!')
  assert.equal(adjustDelete('=A7+A2', 'row', 4, 1), '=A6+A2')
  assert.equal(adjustDelete('=SUM(A1:A10)', 'row', 4, 2), '=SUM(A1:A8)')
  assert.equal(adjustDelete('=SUM(A5:A6)', 'row', 4, 2), '=SUM(#REF!)')
  assert.equal(adjustDelete('=SUM(A5:A9)', 'row', 4, 1), '=SUM(A5:A8)')              // first row of the range deleted
  assert.equal(adjustDelete('=SUM(A1:A5)', 'row', 4, 1), '=SUM(A1:A4)')              // last row of the range deleted
  assert.equal(adjustDelete('=D1*2', 'col', 1, 2), '=B1*2')
  assert.equal(adjustDelete('=SUM(B:B)', 'col', 1, 1), '=SUM(#REF!)')
})

const fill = (sources, n, dir = 'down') => Array.from({ length: n }, (_, i) => fillValue(sources, sources.length + i, dir))
test('fill handle series', () => {
  assert.deepEqual(fill(['1', '2'], 3), ['3', '4', '5'])
  assert.deepEqual(fill(['10', '7'], 2), ['4', '1'])
  assert.deepEqual(fill(['5'], 2), ['5', '5'])                                       // one number is copied (Excel)
  assert.deepEqual(fill(['10%', '20%'], 2), ['30%', '40%'])
  assert.deepEqual(fill(['2025-01-30'], 3), ['2025-01-31', '2025-02-01', '2025-02-02'])
  assert.deepEqual(fill(['2025-01-31', '2025-02-28'], 2), ['2025-03-28', '2025-04-25']) // different days → a 28-day step, as Excel does
  assert.deepEqual(fill(['2025-01-15', '2025-02-15'], 2), ['2025-03-15', '2025-04-15'])
  assert.deepEqual(fill(['2025-01-01', '2025-01-08'], 2), ['2025-01-15', '2025-01-22'])
  assert.deepEqual(fill(['Jan'], 3), ['Feb', 'Mar', 'Apr'])
  assert.deepEqual(fill(['november'], 3), ['december', 'january', 'february'])
  assert.deepEqual(fill(['Monday', 'Wednesday'], 2), ['Friday', 'Sunday'])
  assert.deepEqual(fill(['Item 1'], 2), ['Item 2', 'Item 3'])
  assert.deepEqual(fill(['Q1'], 4), ['Q2', 'Q3', 'Q4', 'Q5'])
  assert.deepEqual(fill(['ID-007'], 2), ['ID-008', 'ID-009'])
  assert.deepEqual(fill(['red', 'green'], 3), ['red', 'green', 'red'])               // text repeats
  assert.deepEqual(fill(['=A1*2'], 2), ['=A2*2', '=A3*2'])                           // formulas shift
  assert.deepEqual(fill(['=A1*2'], 2, 'right'), ['=B1*2', '=C1*2'])
  assert.deepEqual(fill(['=A1', 'x'], 2), ['=A3', 'x'])
  assert.equal(fillValue(['3', '4'], -1, 'down'), '2')                               // filling up continues backwards
  assert.equal(fillValue(['=B5'], -2, 'down'), '=B3')
})

test('refsIn lists the ranges a formula uses (for highlighting)', () => {
  assert.deepEqual(refsIn('=SUM(A1:B2)+C3'), [{ r1: 0, c1: 0, r2: 1, c2: 1 }, { r1: 2, c1: 2, r2: 2, c2: 2 }])
  assert.deepEqual(refsIn('=COUNTA(B:B)', 99), [{ r1: 0, c1: 1, r2: 99, c2: 1 }])
  assert.deepEqual(refsIn('="A1"'), [])
})
