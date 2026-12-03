// Hover docs for SQL, Bash, CSS and HTML (lib/sqlDocs.js, lib/bashDocs.js, lib/webDocs.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sqlFunctionDoc, sqlHover, sqlKeywordDoc } from './sqlDocs.js'
import { bashHover, bashOptionDoc, bashOwnFunctions } from './bashDocs.js'
import { closestCssProperty, cssFunctionDoc, cssPropertyDoc, cssPseudoDoc, htmlAttributeDoc, htmlTagDoc } from './webDocs.js'
import { parseSignature } from './signatureHelp.js'

const at = (code, s, o = 1) => code.indexOf(s) + o

test('SQL: functions, keywords, your tables and columns', () => {
  assert.match(sqlFunctionDoc('ROUND').code, /^round\(value: numeric, digits: integer = 0\)/)
  assert.equal(parseSignature(sqlFunctionDoc('concat_ws').code).params.length, 2, 'signatures parse for parameter hints')
  const schema = { customers: [{ label: 'id', type: 'property', detail: 'integer' }, { label: 'name', type: 'property', detail: 'text' }], orders: ['id', 'customer_id'] }
  const code = 'SELECT upper(c.name), count(*) FROM customers c JOIN orders o ON o.customer_id = c.id GROUP BY 1;'
  assert.match(sqlHover(code, at(code, 'upper'), schema).code, /^upper\(string: text\)/)
  assert.equal(sqlHover(code, at(code, 'SELECT'), schema).code, 'SELECT expressions FROM table')
  assert.match(sqlHover(code, at(code, 'customers c'), schema).doc, /`name text`/)
  assert.equal(sqlHover(code, at(code, 'name)'), schema).code, 'COLUMN customers.name text')
  assert.equal(sqlHover(code, at(code, 'c.id', 3), schema).code, 'COLUMN customers.id integer', 'the alias picks the table')
  assert.equal(sqlHover(code, at(code, 'GROUP'), schema).code, 'GROUP BY expressions')
  assert.ok(sqlKeywordDoc('jsonb'))
  assert.equal(sqlHover("SELECT 'x'", 8), null)
})

test('Bash: commands, options, keywords, your functions and variables', () => {
  const code = '#!/bin/bash\n# Says hello.\ngreet() {\n  local name="$1"\n  echo "Hi $name"\n}\ncount=3\nls -la | grep -in err\ngreet Ann\necho $count $#\nif [ -f x ]; then echo; fi\n'
  assert.equal(bashHover(code, at(code, 'ls')).code, 'ls [option]... [file]...')
  assert.match(bashHover(code, at(code, '-la', 2)).doc, /-l` — long format[\s\S]*-a` — include hidden/)
  assert.match(bashHover(code, at(code, '-in')).doc, /ignore upper\/lower case/)
  const own = bashHover(code, at(code, 'greet Ann', 2))
  assert.equal(own.code, 'greet()  # uses $1')
  assert.match(own.doc, /^Says hello\.[\s\S]*echo "Hi \$name"/)
  assert.equal(bashHover(code, at(code, '$count', 3)).code, 'count=3')
  assert.match(bashHover(code, at(code, '$#')).doc, /How many arguments/)
  assert.match(bashHover(code, at(code, 'if ')).code, /^if commands; then/)
  assert.match(bashHover(code, at(code, '-f x')).doc, /regular file exists/)
  assert.equal(bashOptionDoc('ls', '-lz'), null, 'unknown letters: no guess')
  assert.deepEqual(bashOwnFunctions(code).map((f) => f.name), ['greet'])
})

test('CSS and HTML docs', () => {
  assert.match(cssPropertyDoc('Display').code, /^display: block/)
  assert.equal(parseSignature(cssFunctionDoc('clamp').code).params.length, 3)
  assert.ok(cssFunctionDoc('linear-gradient'))
  assert.equal(cssPseudoDoc(':hover').code, ':hover')
  assert.equal(cssPseudoDoc('before').code, '::before')
  assert.match(htmlTagDoc('img').doc, /alt/)
  assert.match(htmlAttributeDoc('data-id').doc, /dataset/)
  assert.equal(closestCssProperty('colr'), 'color')
  assert.equal(closestCssProperty('justify-contnet'), 'justify-content')
  assert.equal(closestCssProperty('zzzzzz'), null)
})

test('Spreadsheet: every function has a signature and a description; misspelled functions are caught', async () => {
  const { FUNCTIONS } = await import('./formula.js')
  const { SHEET_DOCS, unknownFunction } = await import('../playground/sheetDocs.js')
  assert.deepEqual(FUNCTIONS.filter((f) => !SHEET_DOCS[f]), [], 'no function without docs')
  assert.deepEqual(Object.keys(SHEET_DOCS).filter((f) => !FUNCTIONS.includes(f)), [], 'no docs for a function that does not exist')
  for (const [name, [sig, desc]] of Object.entries(SHEET_DOCS)) assert.ok(sig.startsWith(`${name}(`) && desc, name)
  const known = new Set(FUNCTIONS)
  assert.deepEqual(unknownFunction('=ROUDN(A1, 2)', known), { name: 'ROUDN', near: 'ROUND' })
  assert.equal(unknownFunction('=SUM(A1:A3) * ROUND(B1, 2)', known), null)
  assert.equal(unknownFunction('="FOO(" & A1', known), null, 'text in quotes is not a call')
  assert.equal(unknownFunction('=LET(sq, LAMBDA(x, x * x), sq(4))', known), null, 'names LET defines can be called')
  assert.equal(unknownFunction('=XYZZYQ(1)', known).near, null)
})
