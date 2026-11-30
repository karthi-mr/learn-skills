// Editor problems from runs:  node --test src/lib/problems.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Text } from '@codemirror/state'
import { bashRunProblems, countProblems, esbuildProblems, nodeRunProblems, pythonRunProblems, runProblems, sqlErrorProblems, toDiagnostic, tsTypeProblems } from './problems.js'

test('Python tracebacks point at the line and column', () => {
  const tb = 'Traceback (most recent call last):\n  File "/tmp/skillforge-runs/py_q/main.py", line 2, in <module>\n    print(y)\n          ^\nNameError: name \'y\' is not defined\n'
  assert.deepEqual(pythonRunProblems(tb), [{ line: 2, col: 7, endCol: 8, afterIndent: true, severity: 'error', message: "NameError: name 'y' is not defined", source: 'Run' }])
  const syn = '  File "/tmp/x/main.py", line 1\n    def f(:\n          ^\nSyntaxError: invalid syntax\n'
  assert.equal(pythonRunProblems(syn)[0].col, 7)
  const deep = 'Traceback (most recent call last):\n  File "/t/main.py", line 5, in <module>\n    f()\n  File "/t/main.py", line 2, in f\n    return 1 / 0\n           ~~^~~\nZeroDivisionError: division by zero\n'
  const p = pythonRunProblems(deep)[0]
  assert.equal(p.line, 2, 'the innermost frame in main.py')
  assert.equal(p.message, 'ZeroDivisionError: division by zero')
  assert.deepEqual(pythonRunProblems('Traceback …\n  File "/usr/lib/python3.12/json/__init__.py", line 3\nValueError: x\n'), [], 'only frames in main.py')
  assert.deepEqual(pythonRunProblems(''), [])
})

test('Node.js, Bash, TypeScript, esbuild and PostgreSQL errors', () => {
  const js = 'main.mjs:2\nfoo.bar()\n^\n\nReferenceError: foo is not defined\n    at main.mjs:2:1\n    at ModuleJob.run (node:internal/modules/esm/module_job:263:25)\n'
  assert.deepEqual(nodeRunProblems(js), [{ line: 2, col: null, severity: 'error', message: 'ReferenceError: foo is not defined', source: 'Run' }])
  assert.deepEqual(bashRunProblems("/tmp/x/main.sh: line 2: foo_cmd: command not found\nls: cannot access '/nope'\n"),
    [{ line: 2, severity: 'error', message: 'foo_cmd: command not found', source: 'Run' }])
  assert.equal(tsTypeProblems([{ line: 1, col: 7, code: 'TS2322', message: 'x' }])[0].code, 'TS2322')
  assert.deepEqual(esbuildProblems('✘ [ERROR] Unterminated regular expression\n\n    App.jsx:2:22:\n      2 │ x'), [{ line: 2, col: 23, severity: 'error', message: 'Unterminated regular expression', source: 'esbuild' }])
  assert.equal(sqlErrorProblems({ message: 'syntax error at or near "FORM"', line: 3, col: 10 })[0].source, 'PostgreSQL')
  assert.deepEqual(sqlErrorProblems({ message: 'no position' }), [])
  assert.equal(runProblems('typescript', { type_errors: [{ line: 1, col: 1, message: 'm' }] }).length, 1)
  assert.deepEqual(runProblems('python', null), [])
})

test('problems become editor ranges', () => {
  const doc = Text.of(['import os', '', 'def area(r):', '    return pi * r', ''])
  const d = toDiagnostic(doc, { line: 4, col: 12, severity: 'error', message: "undefined name 'pi'", source: 'Pyflakes', code: 'UndefinedName' })
  assert.equal(doc.sliceString(d.from, d.to), 'pi', 'a column → the name that starts there')
  assert.equal(d.source, 'Pyflakes UndefinedName')
  const deep = Text.of(['def ratio(a, b):', '    return a / b'])
  const tb = toDiagnostic(deep, pythonRunProblems('Traceback (most recent call last):\n  File "/t/main.py", line 2, in ratio\n    return a / b\n           ~~^~~\nZeroDivisionError: division by zero\n')[0])
  assert.equal(deep.sliceString(tb.from, tb.to), 'a / b', 'traceback columns count after the indent')
  const imp = toDiagnostic(doc, { line: 1, col: 1, severity: 'info', message: "'os' imported but unused", source: 'Pyflakes' })
  assert.equal(doc.sliceString(imp.from, imp.to), 'os', 'the unused name, not the import keyword')
  const whole = toDiagnostic(doc, { line: 4, severity: 'error', message: 'm' })
  assert.equal(doc.sliceString(whole.from, whole.to), 'return pi * r', 'no column → the line without its indent')
  const empty = toDiagnostic(doc, { line: 2, col: 1, severity: 'warning', message: 'm' })
  assert.ok(empty.to > empty.from, 'an empty line still gets a mark')
  const far = toDiagnostic(doc, { line: 99, col: 1, severity: 'info', message: 'm' })
  assert.ok(far.from >= 0 && far.to <= doc.length, 'lines past the end are clamped')
  assert.deepEqual(countProblems([{ severity: 'error' }, { severity: 'warning' }, { severity: 'error' }, { severity: 'info' }]), { error: 2, warning: 1, info: 1 })
})
