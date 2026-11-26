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
