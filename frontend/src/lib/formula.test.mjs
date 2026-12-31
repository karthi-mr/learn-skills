// Tests for the formula engine:  node --test src/lib/formula.test.mjs
// Many cases reuse the datasets of the Excel & Google Sheets course's module tests, so the engine and the
// course's answer keys check each other.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Sheet, run, parse, formatText, toSerial } from './formula.js'

const sheetFrom = (text) => new Sheet(text.trim().split('\n').map((l) => l.split('|').map((c) => c.trim())))
const val = (sheet, f) => {
  const r = run(f, sheet)
  return r.kind === 'array' ? r.rows.map((row) => row.map((c) => c.text)) : r.text
}

// Module 1 test: grocery order (formula cells in column D, tax rate in G1)
const grocery = sheetFrom(`
Item   | Qty | Unit price | Total   |  | Tax rate | 8%
Apples | 4   | 0.50       | =B2*C2  |  |          |
Bread  | 2   | 2.25       | =B3*C3  |  |          |
Milk   | 3   | 1.20       | =B4*C4  |  |          |
Eggs   | 1   | 3.00       | =B5*C5  |  |          |
`)

test('module 1: arithmetic, references, counts, text', () => {
  assert.equal(val(grocery, '=D3'), '4.5')
  assert.equal(val(grocery, '=SUM(D2:D5)'), '13.1')
  assert.equal(val(grocery, '=G1*100'), '8')
  assert.equal(val(grocery, '=COUNT(A2:B5)'), '4')
  assert.equal(val(grocery, '=COUNTA(A1:A5)'), '5')
  assert.equal(val(grocery, '=A2&" x"&B2'), 'Apples x4')
  assert.equal(val(grocery, '=B2+B3*C3'), '8.5')
  assert.equal(val(grocery, '=D3/D2'), '2.25')
  assert.equal(val(grocery, '=2+3*4'), '14')
  assert.equal(val(grocery, '=(2+3)*4'), '20')
  assert.equal(val(grocery, '=-2^2'), '4')
  assert.equal(val(grocery, '=10-4/2'), '8')
  assert.equal(val(grocery, '=D2/SUM($D$2:$D$5)').slice(0, 6), '0.1526')
  assert.equal(val(grocery, '=DATE(2025,3,1)+14'), '2025-03-15')
  assert.equal(val(grocery, '=SUM(B:B)'), '10')
})

test('numbers stored as text are ignored by SUM', () => {
  const s = sheetFrom(`
Qty
4
'2
3
1`)
  assert.equal(val(s, '=SUM(A2:A5)'), '8')
  assert.equal(val(s, '=ISNUMBER(A3)'), 'FALSE')
  assert.equal(val(s, '=VALUE(A3)+1'), '3')
})

// Module 2 test: sales team
const sales = sheetFrom(`
Name      | Region | Sales | Target | Start date
Asha Rao  | North  | 12500 | 10000  | 2021-06-15
ben cole  | South  | 8200  | 9000   | 2023-01-09
Chen Li   | North  | 15300 | 12000  | 2019-11-01
Dana Fox  | East   | 9000  | 9000   | 2024-02-29
Eli Park  | South  |       | 8000   | 2022-08-20
`)

test('module 2: functions', () => {
  assert.equal(val(sales, '=AVERAGE(C2:C6)'), '11250')
  assert.equal(val(sales, '=COUNTBLANK(C2:C6)'), '1')
  assert.equal(val(sales, '=IF(C5>=D5,"Hit","Miss")'), 'Hit')
  assert.equal(val(sales, '=IF(C6>=D6,"Hit","Miss")'), 'Miss')
  assert.equal(val(sales, '=AND(C4>D4, B4="North")'), 'TRUE')
  assert.equal(val(sales, '=ROUND(C3/D3*100, 1)'), '91.1')
  assert.equal(val(sales, '=PROPER(A3)'), 'Ben Cole')
  assert.equal(val(sales, '=LEFT(A4, FIND(" ", A4)-1)'), 'Chen')
  assert.equal(val(sales, '=LEN(TRIM("  Eli   Park "))'), '8')
  assert.equal(val(sales, '=YEAR(E4)'), '2019')
  assert.equal(val(sales, '=EOMONTH(E5, 0)'), '2024-02-29')
  assert.equal(val(sales, '=TEXT(C2, "$#,##0")'), '$12,500')
  assert.equal(val(sales, '=MAX(C2:C6)-MIN(C2:C6)'), '7100')
  assert.equal(val(sales, '=IFS(C2>=15000,"Gold", C2>=10000,"Silver", TRUE,"Bronze")'), 'Silver')
  assert.equal(val(sales, '=DATEDIF(E2, DATE(2025,6,15), "y")'), '4')
  assert.equal(val(sales, '=IFERROR(C2/0, "n/a")'), 'n/a')
  assert.equal(val(sales, '=SWITCH(B4, "N","North", "North","Top", "Other")'), 'Top')
})

test('lesson examples: rounding, dates, text', () => {
  const s = new Sheet([[]])
  assert.equal(val(s, '=ROUND(19.995, 2)'), '20')
  assert.equal(val(s, '=ROUNDUP(7.01, 0)'), '8')
  assert.equal(val(s, '=MROUND(4.37, 0.05)'), '4.35')
  assert.equal(val(s, '=MEDIAN(30000, 32000, 35000, 400000)'), '33500')
  assert.equal(val(s, '=EOMONTH("2025-01-15", 1)'), '2025-02-28')
  assert.equal(val(s, '=EDATE("2024-01-31", 1)'), '2024-02-29')
  assert.equal(val(s, '=NETWORKDAYS("2025-03-03", "2025-03-14")'), '10')
  assert.equal(val(s, '=DATEDIF("1990-06-15", "2025-06-14", "y")'), '34')
  assert.equal(val(s, '=WEEKDAY("2025-03-03", 2)'), '1')
  assert.equal(val(s, '=MID("INV-2025-0042", 5, 4)'), '2025')
  assert.equal(val(s, '=SUBSTITUTE("555-1234", "-", "")'), '5551234')
  assert.equal(val(s, '=TEXT(0.256, "0.0%")'), '25.6%')
  assert.equal(val(s, '=TEXT(1234.5, "$#,##0.00")'), '$1,234.50')
  assert.equal(val(s, '=TEXT(DATE(2025,4,3), "dd mmm yyyy")'), '03 Apr 2025')
  assert.equal(val(s, '=TEXTJOIN(", ", TRUE, {"a","","b"})'), 'a, b')
  assert.equal(val(s, '=SEARCH("pack", "Backpack")'), '5')
  assert.equal(toSerial(2025, 1, 1), 45658)
})

// Module 3 test: orders + products
const orders = sheetFrom(`
OrderID | Date       | Customer | Product | Qty |  |  | Code | Name     | Price
1001    | 2025-03-02 | Acme     | P-01    | 10  |  |  | P-01 | Notebook | 3
1002    | 2025-03-05 | Globex   | P-02    | 5   |  |  | P-02 | Pen pack | 5
1003    | 2025-03-09 | Acme     | P-03    | 2   |  |  | P-03 | Backpack | 40
1004    | 2025-03-15 | Initech  | P-01    | 7   |  |  |      |          |
1005    | 2025-03-21 | Globex   | P-01    | 3   |  |  |      |          |
1006    | 2025-03-28 | Acme     | P-02    | 4   |  |  |      |          |
`)

test('module 3: conditional totals and lookups', () => {
  assert.equal(val(orders, '=SUMIFS(E2:E7, D2:D7, "P-01")'), '20')
  assert.equal(val(orders, '=COUNTIFS(C2:C7, "Acme")'), '3')
  assert.equal(val(orders, '=SUMIFS(E2:E7, C2:C7, "Globex", D2:D7, "P-01")'), '3')
  assert.equal(val(orders, '=COUNTIFS(B2:B7, ">="&DATE(2025,3,15))'), '3')
  assert.equal(val(orders, '=ROUND(AVERAGEIFS(E2:E7, C2:C7, "Acme"), 2)'), '5.33')
  assert.equal(val(orders, '=VLOOKUP("P-02", H2:J4, 3, FALSE)'), '5')
  assert.equal(val(orders, '=VLOOKUP("P-04", H2:J4, 2, FALSE)'), '#N/A')
  assert.equal(val(orders, '=VLOOKUP("P-01", H2:J4, 4, FALSE)'), '#REF!')
  assert.equal(val(orders, '=XLOOKUP("P-03", H2:H4, I2:I4)'), 'Backpack')
  assert.equal(val(orders, '=XLOOKUP("P-09", H2:H4, I2:I4, "Not found")'), 'Not found')
  assert.equal(val(orders, '=INDEX(J2:J4, MATCH("P-01", H2:H4, 0))'), '3')
  assert.equal(val(orders, '=E4*XLOOKUP(D4, $H$2:$H$4, $J$2:$J$4)'), '80')
  assert.equal(val(orders, '=COUNTIFS(I2:I4, "*pack*")'), '2')
  assert.equal(val(orders, '=SUMIF(C2:C7, "Acme", E2:E7)'), '16')
  assert.equal(val(orders, '=COUNTIFS(E2:E7, ">=5", C2:C7, "<>Acme")'), '2')
})

test('approximate lookups for tiers', () => {
  const tiers = sheetFrom(`
Min   | Discount
0     | 0%
1000  | 5%
5000  | 10%
20000 | 15%`)
  assert.equal(val(tiers, '=XLOOKUP(7200, A2:A5, B2:B5, , -1)'), '0.1')
  assert.equal(val(tiers, '=XLOOKUP(4999, A2:A5, B2:B5, , -1)'), '0.05')
  assert.equal(val(tiers, '=VLOOKUP(20000, A2:B5, 2)'), '0.15')
  assert.equal(val(tiers, '=INDEX(B2:B5, MATCH(1500, A2:A5, 1))'), '0.05')
})

// Module 4 test: sales log
const log = sheetFrom(`
Date       | Rep | Region | Product | Units | Revenue
2025-01-05 | Ana | North  | Laptop  | 2     | 2000
2025-01-12 | Raj | South  | Phone   | 5     | 2500
2025-01-20 | Ana | North  | Phone   | 3     | 1500
2025-02-03 | Mia | South  | Laptop  | 1     | 1000
2025-02-14 | Raj | South  | Laptop  | 2     | 2000
2025-02-25 | Ana | North  | Tablet  | 4     | 1200
`)

test('module 4: summaries a pivot would show', () => {
  assert.equal(val(log, '=SUMIFS(F2:F7, C2:C7, "North")'), '4700')
  assert.equal(val(log, '=ROUND(SUMIFS(F2:F7, C2:C7, "South")/SUM(F2:F7)*100, 1)'), '53.9')
  assert.equal(val(log, '=SUMIFS(F2:F7, A2:A7, ">="&DATE(2025,2,1), A2:A7, "<"&DATE(2025,3,1))'), '4200')
  assert.equal(val(log, '=COUNTIFS(B2:B7, "Ana")'), '3')
  assert.equal(val(log, '=SUMIFS(E2:E7, D2:D7, "Phone")'), '8')
  assert.equal(val(log, '=COUNTIFS(F2:F7, ">=2000")'), '3')
  assert.deepEqual(val(log, '=UNIQUE(B2:B7)'), [['Ana'], ['Raj'], ['Mia']])
  assert.equal(val(log, '=INDEX(SORT(A2:F7, 6, -1), 1, 2)'), 'Raj')
})

// Module 5 test: class scores
const scores = sheetFrom(`
Student | Class | Score
Ava     | 10A   | 88
Ben     | 10B   | 72
Cara    | 10A   | 95
Dev     | 10B   | 64
Eli     | 10A   | 72
`)

test('module 5: dynamic arrays, LET, LAMBDA', () => {
  assert.deepEqual(val(scores, '=FILTER(A2:A6, B2:B6="10A")'), [['Ava'], ['Cara'], ['Eli']])
  assert.deepEqual(val(scores, '=SORT(C2:C6, 1, -1)'), [['95'], ['88'], ['72'], ['72'], ['64']])
  assert.deepEqual(val(scores, '=UNIQUE(B2:B6)'), [['10A'], ['10B']])
  assert.equal(val(scores, '=COUNTA(UNIQUE(C2:C6))'), '4')
  assert.equal(val(scores, '=SUM(FILTER(C2:C6, B2:B6="10B"))'), '136')
  assert.equal(val(scores, '=INDEX(SORTBY(A2:A6, C2:C6, -1), 2)'), 'Ava')
  assert.equal(val(scores, '=LET(avg, AVERAGE(C2:C6), COUNTIF(C2:C6, ">"&avg))'), '2')
  assert.equal(val(scores, '=FILTER(A2:A6, C2:C6>100, "None")'), 'None')
  assert.equal(val(scores, '=SUM(SEQUENCE(5))'), '15')
  assert.equal(val(scores, '=LAMBDA(x, IF(x>=70, "Pass", "Fail"))(C5)'), 'Fail')
  assert.deepEqual(val(scores, '=IF(C2:C6>=70, "Pass", "Fail")'), [['Pass'], ['Pass'], ['Pass'], ['Fail'], ['Pass']])
  assert.deepEqual(val(scores, '=FILTER(A2:A6, (B2:B6="10A")*(C2:C6>80))'), [['Ava'], ['Cara']])
  assert.deepEqual(val(scores, '=FILTER(A2:A6, (B2:B6="10B")+(C2:C6>90))'), [['Ben'], ['Cara'], ['Dev']])
  assert.deepEqual(val(scores, '=MAP(C2:C4, LAMBDA(s, s+1))'), [['89'], ['73'], ['96']])
  assert.equal(val(scores, '=LET(x, 5, y, x*2, x+y)'), '15')
  assert.deepEqual(val(scores, '=SEQUENCE(2, 3)'), [['1', '2', '3'], ['4', '5', '6']])
  assert.equal(val(scores, '=SUMPRODUCT((B2:B6="10A")*C2:C6)'), '255')
})

test('module 6: finance and KPIs', () => {
  const s = new Sheet([[]])
  assert.equal(val(s, '=ROUND(PMT(5%/12, 60, -20000), 2)'), '377.42')
  assert.equal(val(s, '=ROUND(PMT(6%/12, 12, -12000), 2)'), '1032.8')
  assert.equal(val(s, '=ROUND(FV(7%/12, 120, -200), 2)'), '34616.96')
  assert.equal(val(s, '=ROUND(-50000 + NPV(10%, 15000, 15000, 15000, 15000, 15000), 1)'), '6861.8')
  assert.equal(val(s, '=ROUND(500/0.024, 0)'), '20833')
})

test('errors and edge cases', () => {
  const s = sheetFrom(`
A | B
1 | 0`)
  assert.equal(val(s, '=A2/B2'), '#DIV/0!')
  assert.equal(val(s, '=SUMM(A2)'), '#NAME?')
  assert.equal(val(s, '=Acme'), '#NAME?')
  assert.equal(val(s, '="abc"*2'), '#VALUE!')
  assert.equal(run('=SUM(A2', s).kind, 'error')
  assert.equal(val(s, '=IFNA(XLOOKUP(9, A2:A2, B2:B2), "none")'), 'none')
  assert.equal(val(s, '=ISERROR(1/0)'), 'TRUE')
  const circ = sheetFrom(`
=B1 | =A1`)
  assert.equal(val(circ, '=A1'), '#REF!')
  assert.doesNotThrow(() => parse('=SUMIFS(E:E, C:C, "Acme", D:D, "P-01")'))
})

test('TEXT formatting', () => {
  assert.equal(formatText(-1234.567, '#,##0.0'), '-1,234.6')
  assert.equal(formatText(0.5, '0%'), '50%')
})

// ------------------------------------------------------------------ GridSheet: spilling (Playground → Spreadsheet)
import { GridSheet, display } from './formula.js'

const grid = (text) => new GridSheet(text.trim().split('\n').map((l) => l.split('|').map((c) => c.trim()))).computeAll()
const at = (g, a1) => {
  const m = a1.match(/^([A-Z]+)(\d+)$/)
  const col = [...m[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1
  return display(g.cell(Number(m[2]) - 1, col))
}

test('grid: dynamic arrays spill into empty cells and can be read by other formulas', () => {
  const g = grid(`
Region | Sales | | Filtered |       | Total
North  | 120   | | =FILTER(A2:B5, B2:B5>100) | | =SUM(E2:E4)
South  | 80    | |          |       |
East   | 150   | |          |       |
West   | 101   | |          |       |
`)
  assert.equal(at(g, 'D2'), 'North')
  assert.equal(at(g, 'E2'), '120')
  assert.equal(at(g, 'D3'), 'East')
  assert.equal(at(g, 'E4'), '101')
  assert.equal(at(g, 'D5'), '')
  assert.equal(at(g, 'F2'), '371')                             // reads the spilled column
  assert.equal(g.spillAnchor(2, 4), '1,3')                      // E3 belongs to D2's spill
  assert.equal(g.extent.get('1,3').rows, 3)
})

test('grid: a blocked spill shows #SPILL! with the blocking cell in the hint', () => {
  const g = grid(`
=SEQUENCE(3)
   
x
`)
  assert.equal(at(g, 'A1'), '#SPILL!')
  assert.match(g.errorHint(0, 0), /A3/)
  assert.equal(at(g, 'A2'), '')
})

test('grid: formula that reads a later formula spill, single values, circular refs, lambdas', () => {
  const g = grid(`
=SUM(B1:B3) | =SEQUENCE(3,1,10,10)
=A1*2       |
=A3         |
`)
  assert.equal(at(g, 'A1'), '60')                               // B2:B3 come from B1's spill
  assert.equal(at(g, 'A2'), '120')
  assert.equal(at(g, 'A3'), '#REF!')
  assert.equal(display(new GridSheet([['=LAMBDA(x, x*2)']]).computeAll().cell(0, 0)), '#CALC!')
  assert.equal(display(new GridSheet([['=LAMBDA(x, x*2)(21)']]).computeAll().cell(0, 0)), '42')
})

test('grid: XLOOKUP, SUMIFS and SORT/UNIQUE work inside cells', () => {
  const g = grid(`
Product | Category | Price | | =XLOOKUP("Lamp", A2:A5, C2:C5, "missing") | =SUMIFS(C2:C5, B2:B5, "Home")
Kettle  | Kitchen  | 59.99 | | =SORT(UNIQUE(B2:B5))
Lamp    | Home     | 35    | |
Rug     | Home     | 120   | |
Toaster | Kitchen  | 34.5  | |
`)
  assert.equal(at(g, 'E1'), '35')
  assert.equal(at(g, 'F1'), '155')
  assert.equal(at(g, 'E2'), 'Home')
  assert.equal(at(g, 'E3'), 'Kitchen')
})

test('new functions: MAXIFS, MINIFS, XMATCH, LARGE, SMALL, HSTACK, DROP, CHOOSEROWS', () => {
  const s = sheetFrom(`
Name | Team | Score
Asha | A    | 90
Ben  | B    | 72
Cara | A    | 85
Dev  | B    | 64
`)
  assert.equal(val(s, '=MAXIFS(C2:C5, B2:B5, "B")'), '72')
  assert.equal(val(s, '=MINIFS(C2:C5, B2:B5, "A")'), '85')
  assert.equal(val(s, '=MAXIFS(C2:C5, B2:B5, "Z")'), '0')
  assert.equal(val(s, '=XMATCH("Cara", A2:A5)'), '3')
  assert.equal(val(s, '=XMATCH(80, C2:C5, -1)'), '2')            // exact match or the next smaller value: 72, in position 2
  assert.equal(val(s, '=LARGE(C2:C5, 2)'), '85')
  assert.equal(val(s, '=SMALL(C2:C5, 1)'), '64')
  assert.equal(val(s, '=LARGE(C2:C5, 9)'), '#NUM!')
  assert.deepEqual(val(s, '=HSTACK(A2:A3, C2:C3)'), [['Asha', '90'], ['Ben', '72']])
  assert.deepEqual(val(s, '=DROP(A1:C5, 3, 2)'), [['85'], ['64']])
  assert.deepEqual(val(s, '=CHOOSEROWS(A2:A5, 1, -1)'), [['Asha'], ['Dev']])
})

import { SHEET_EXAMPLES } from '../playground/sheet-examples.js'

test('every Playground spreadsheet example calculates without errors', () => {
  for (const ex of SHEET_EXAMPLES) {
    const g = new GridSheet(ex.rows).computeAll()
    const errors = []
    ex.rows.forEach((row, r) => row.forEach((raw, c) => {
      if (raw.trim().startsWith('=')) { const v = display(g.cell(r, c)); if (v.startsWith('#')) errors.push(`${String.fromCharCode(65 + c)}${r + 1} ${raw} → ${v} (${g.errorHint(r, c)})`) }
    }))
    assert.deepEqual(errors, [], ex.label)
  }
})

test('example spot checks: the numbers are right', () => {
  const ex = (id) => new GridSheet(SHEET_EXAMPLES.find((e) => e.id === id).rows).computeAll()
  const lookups = ex('lookups')
  assert.equal(at(lookups, 'H3'), 'USB Hub')
  assert.equal(at(lookups, 'H4'), '45')
  assert.equal(at(lookups, 'H5'), '23')
  assert.equal(at(lookups, 'H6'), '4')
  assert.equal(at(lookups, 'H7'), 'not found')
  assert.equal(at(lookups, 'H8'), '35')
  assert.equal(at(lookups, 'H10'), 'USB Hub')
  assert.equal(at(lookups, 'K10'), '23')                         // the row spills across H10:K10
  const sumifs = ex('sumifs')
  assert.equal(at(sumifs, 'I2'), '569.85')                        // North: 179.97 + 180 + 119.98 + 89.9
  assert.equal(at(sumifs, 'J5'), '12')
  assert.equal(at(sumifs, 'I8'), '119.98')
  assert.equal(at(sumifs, 'I11'), '1357.24')                      // Q1 revenue: the nine orders dated Jan–Mar
  const dyn = ex('dynamic')
  assert.equal(at(dyn, 'F2'), 'Chloe')
  assert.equal(at(dyn, 'H2'), '105000')
  assert.equal(at(dyn, 'F10'), 'Design')
  assert.equal(at(dyn, 'G11'), '4')                               // Engineering headcount
  const loan = ex('loan')
  assert.equal(Number(at(loan, 'B5')).toFixed(2), '10379.18')    // 500 000 at 9% over 60 months (Python: 10379.1776)
  const balance = Number(at(loan, 'H13')), repaid = Number(at(loan, 'B10'))
  assert.ok(Math.abs(500000 - repaid - balance) < 0.1, `balance ${balance} should be 500000 − ${repaid}`)
})

const classScores = new Sheet([['Student', 'Class', 'Score'], ['Ava', '10A', '88'], ['Ben', '10B', '72'], ['Cara', '10A', '95'], ['Dev', '10B', '64'], ['Eli', '10A', '72']])
const shown = (f) => { const r = run(f, classScores); return r.kind === 'array' ? r.rows.map((row) => row.map((c) => c.text)) : r.text }

test('whole columns with $ signs', () => {
  assert.equal(shown('=COUNTIF($A:$A, A2)=1'), 'TRUE')
  assert.equal(shown('=SUM($C:C)'), '391')
  assert.equal(shown('=SUM(C:$C)'), '391')
  assert.equal(shown('=SUM($C$2:$C$6)'), '391')
  assert.equal(shown('=$C2+C$2'), '176')
})
test('optional arguments the hints advertise', () => {
  assert.deepEqual(shown('=UNIQUE(C2:C6,FALSE,TRUE)'), [['88'], ['95'], ['64']])
  assert.deepEqual(shown('=UNIQUE({1,1,2},TRUE)'), [['1', '2']])
  assert.equal(shown('=XLOOKUP(72,C2:C6,A2:A6,"none",0,-1)'), 'Eli')
  assert.equal(shown('=XLOOKUP(72,C2:C6,A2:A6)'), 'Ben')
  assert.equal(shown('=XMATCH(72,C2:C6,0,-1)'), '5')
  assert.equal(shown('=XLOOKUP(72,C2:C6,A2:A6,"none",0,3)'), '#VALUE!')
  assert.deepEqual(shown('=MAP(A2:A3,C2:C3,LAMBDA(a,b,a&b))'), [['Ava88'], ['Ben72']])
  assert.equal(shown('=LET(f,LAMBDA(x,x*2),f(3))'), '6')
})
test("SORT with Google Sheets' TRUE/FALSE says so instead of returning unsorted data", () => {
  assert.equal(shown('=SORT(A2:C6,3,FALSE)'), '#VALUE!')
  assert.deepEqual(shown('=SORT(C2:C6,1,-1)'), [['95'], ['88'], ['72'], ['72'], ['64']])
})
test('functions the lessons show', () => {
  assert.deepEqual(shown('=SPLIT("a,b,c", ",")'), [['a', 'b', 'c']])
  assert.deepEqual(shown('=SPLIT("a-b]c^d", "-]^")'), [['a', 'b', 'c', 'd']])
  assert.deepEqual(shown('=SPLIT("a, b", ", ", FALSE)'), [['a', 'b']])
  assert.equal(shown('=SUBSTITUTE("a"&CHAR(160)&"b", CHAR(160), " ")'), 'a b')
  assert.equal(shown('=ROUND(IRR({-50000;15000;15000;15000;15000;15000}), 4)'), '0.1524')
  assert.equal(shown('=IRR({1;2})'), '#NUM!')
  assert.equal(shown('=INT(NOW())=TODAY()'), 'TRUE')
  assert.deepEqual(shown('=ARRAYFORMULA(IF(C2:C3>=80, "Pass", "Fail"))'), [['Pass'], ['Fail']])
  const s = new Sheet([['5', '=A1*2']])
  assert.equal(run('=ISFORMULA(B1)', s).text, 'TRUE')
  assert.equal(run('=ISFORMULA(A1)', s).text, 'FALSE')
  assert.equal(run('=FORMULATEXT(B1)', s).text, '=A1*2')
  assert.equal(run('=FORMULATEXT(A1)', s).text, '#N/A')
})

// Expected values: the examples on Microsoft's help pages for these functions, and small sets worked out by hand.
test('ranking: ties share a rank, order, missing values', () => {
  const s = new Sheet([['Data'], ['7'], ['3.5'], ['3.5'], ['1'], ['2'], ['n/a'], ['']])
  assert.equal(val(s, '=RANK.EQ(A2,A2:A6,1)'), '5')
  assert.equal(val(s, '=RANK.EQ(A6,A2:A6)'), '4')
  assert.equal(val(s, '=RANK.EQ(A3,A2:A6,1)'), '3')
  assert.deepEqual(val(s, '=RANK.EQ(A2:A6,A2:A6)'), [['1'], ['2'], ['2'], ['5'], ['4']])   // no rank 3 after the tie
  assert.equal(val(s, '=RANK(A6,A2:A8)'), '4')                  // text and blanks are ignored
  assert.equal(val(s, '=rank.eq(A4,$A$2:$A$6,0)'), '2')
  assert.equal(val(s, '=RANK.EQ(99,A2:A6)'), '#N/A')
  assert.equal(val(s, '=RANK.EQ(A7,A2:A6)'), '#VALUE!')
  assert.equal(val(new Sheet([['5', '=1/0']]), '=RANK.EQ(A1,A1:B1)'), '#DIV/0!')
})
test('PERCENTILE.INC and QUARTILE.INC', () => {
  assert.equal(val(grocery, '=PERCENTILE.INC({1;3;2;4},0.3)'), '1.9')
  assert.equal(val(grocery, '=PERCENTILE.INC({10;20;30;40;50},0.9)'), '46')     // position 3.6: 40 + 0.6 × 10
  assert.equal(val(grocery, '=PERCENTILE.INC({10;20;30},0)'), '10')
  assert.equal(val(grocery, '=PERCENTILE.INC({10;20;30},1)'), '30')
  assert.equal(val(grocery, '=PERCENTILE.INC({10;20;30},1.1)'), '#NUM!')
  assert.equal(val(grocery, '=PERCENTILE.INC({10;20;30},-0.1)'), '#NUM!')
  assert.equal(val(grocery, '=PERCENTILE.INC({10;20;30},"high")'), '#VALUE!')
  assert.equal(val(grocery, '=PERCENTILE.INC(E1:E5,0.5)'), '#NUM!')            // an empty range
  assert.equal(val(grocery, '=QUARTILE.INC({1;2;4;7;8;9;10;12},1)'), '3.5')
  assert.equal(val(grocery, '=QUARTILE.INC({1;2;4;7;8;9;10;12},2)'), '7.5')
  assert.equal(val(grocery, '=QUARTILE.INC({1;2;4;7;8;9;10;12},3.9)'), '9.25')  // cut to 3: position 5.25
  assert.equal(val(grocery, '=QUARTILE.INC({1;2;4},5)'), '#NUM!')
})
test('STDEV.S and STDEV.P', () => {
  const strength = '{1345;1301;1368;1322;1310;1370;1318;1350;1303;1299}'
  assert.equal(val(grocery, `=ROUND(STDEV.S(${strength}),8)`), '27.46391572')
  assert.equal(val(grocery, `=ROUND(STDEV.P(${strength}),8)`), '26.05455814')
  assert.equal(val(grocery, '=STDEV.P(2,4,4,4,5,5,7,9)'), '2')                   // squared deviations 32 / 8
  assert.equal(val(grocery, '=STDEV.S({10;20;30})'), '10')                       // 200 / 2
  assert.equal(val(grocery, '=STDEV.S(5)'), '#DIV/0!')
  assert.equal(val(grocery, '=STDEV.P(5)'), '0')
  assert.equal(val(grocery, '=STDEV.P(E1:E5)'), '#DIV/0!')
  assert.equal(val(grocery, '=STDEV.P(A1:B3)'), '1')                             // only the numbers 4 and 2 count
})
test('CORREL', () => {
  assert.equal(val(grocery, '=CORREL({1;2;3},{2;4;6})'), '1')
  assert.equal(val(grocery, '=CORREL({1;2;3},{6;4;2})'), '-1')
  assert.equal(val(grocery, '=CORREL({1;2;3;4},{1;3;2;4})'), '0.8')              // 4 / √(5 × 5)
  assert.equal(val(grocery, '=CORREL({1;2;3},{1;2})'), '#N/A')
  assert.equal(val(grocery, '=CORREL({1;2;3},{5;5;5})'), '#DIV/0!')
  const s = new Sheet([['1', '1'], ['2', '3'], ['', '50'], ['3', '2'], ['4', '4'], ['9', 'n/a']])
  assert.equal(val(s, '=CORREL(A1:A6,B1:B6)'), '0.8')                           // rows with a blank or text are skipped
})
test('format codes with a comma at the end, lists for k, columns from the end', () => {
  const text = (n, code) => val(new Sheet([[String(n), code]]), '=TEXT(A1,B1)')
  assert.equal(text(1234567, '0,"k"'), '1235k')
  assert.equal(text(1234567, '#,##0,"k"'), '1,235k')
  assert.equal(text(1234567, '0.0,,"M"'), '1.2M')
  assert.equal(text(-4800, '0,"k"'), '-5k')
  assert.equal(text(1234567, '#,##0'), '1,234,567')
  const s = new Sheet([['5', '1', '9'], ['8', '2', '7'], ['6', '3', '4']])
  assert.equal(val(s, '=SUM(LARGE(A1:C3,{1,2,3}))'), '24')
  assert.deepEqual(val(s, '=SMALL(A1:C3,{1;2})'), [['1'], ['2']])
  assert.equal(val(s, '=LARGE(A1:C3,10)'), '#NUM!')
  assert.deepEqual(val(s, '=CHOOSECOLS(A1:C3,-1)'), [['9'], ['7'], ['4']])
  assert.deepEqual(val(s, '=CHOOSECOLS(A1:C2,3,1)'), [['9', '5'], ['7', '8']])
  assert.equal(val(s, '=CHOOSECOLS(A1:C3,4)'), '#VALUE!')
})
