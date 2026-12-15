import { test } from 'node:test'
import assert from 'node:assert/strict'
import { plainCell, setupFrom } from './notebookTrace.js'

test('magics and shell lines become pass, keeping line numbers and indentation', () => {
  assert.equal(plainCell('%matplotlib inline\nx = 1\n  !ls\nprint(x)'), 'pass  # %matplotlib inline\nx = 1\n  pass  # !ls\nprint(x)')
  assert.equal(plainCell('%%time\ny = 2').split('\n').length, 2)
  assert.equal(plainCell('a = b % c'), 'a = b % c')
})

test('setup joins the earlier cells after display()', () => {
  const s = setupFrom(['x = 1', '%time y = 2'])
  assert.match(s, /^def display/)
  assert.match(s, /x = 1\n\npass {2}# %time y = 2$/)
})
